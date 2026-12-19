/* ============================================================
   BACKEND/SERVICES/SUPABASECLIENT.JS — Cliente Supabase (Node)
   ------------------------------------------------------------
   Comunicação do servidor Fastify com Supabase Auth e PostgREST
   repassando o Bearer JWT do usuário autenticado para preservar
   100% do isolamento RLS diretamente no PostgreSQL.
   Inclui cache em memória para:
   - vw_brand_public (injeção SSR no HTML)
   - verificação de JWT (TTL curto de 45s por hash do token)
   ============================================================ */

const crypto = require('crypto');
const { getSupabaseCredentials } = require('../config/env.js');

const BRAND_CACHE_TTL_MS = 60 * 1000;
const BRAND_FETCH_TIMEOUT_MS = 1200;
const TOKEN_CACHE_TTL_MS = 45 * 1000;
const DEFAULT_TIMEOUT_MS = 8000;

const ROLE_LABELS = {
  super_admin: 'Super Admin',
  brand_admin: 'Admin da Brand',
  operador: 'Operador',
  inativo: 'Inativo',
};

function createSupabaseService() {
  const brandCache = { data: null, fetchedAt: 0, inflight: null };
  const tokenCache = new Map();
  const tokenInflight = new Map();

  function hashToken(token) {
    return crypto.createHash('sha256').update(String(token || '')).digest('hex');
  }

  /** Requisição genérica para o Supabase com timeout via AbortController. */
  async function request(path, options = {}) {
    const { url, anon, configured } = getSupabaseCredentials();
    if (!configured) {
      const err = new Error('Supabase não configurado no servidor.');
      err.statusCode = 503;
      throw err;
    }

    const controller = new AbortController();
    const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const headers = {
      apikey: anon,
      Accept: 'application/json',
      ...(options.headers || {}),
    };
    if (options.token) {
      headers.Authorization = `Bearer ${options.token}`;
    } else if (!headers.Authorization) {
      headers.Authorization = `Bearer ${anon}`;
    }
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    try {
      const res = await fetch(`${url}${path}`, {
        method: options.method || 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });

      const rawText = res.status === 204 ? '' : await res.text();
      let parsed = null;
      if (rawText) {
        try {
          parsed = JSON.parse(rawText);
        } catch {
          parsed = rawText;
        }
      }

      if (!res.ok) {
        const msg =
          (parsed && typeof parsed === 'object' && (parsed.message || parsed.msg || parsed.error_description || parsed.hint)) ||
          `Supabase HTTP ${res.status}`;
        const err = new Error(msg);
        err.statusCode = res.status;
        err.code = parsed && typeof parsed === 'object' ? parsed.code : '';
        throw err;
      }

      return parsed;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Verifica se o erro do PostgREST indica tabela ainda não migrada (42P01 / PGRST205). */
  function isMissingTableError(err) {
    if (!err) return false;
    const code = String(err.code || '');
    const msg = String(err.message || '').toLowerCase();
    return (
      code === '42P01' ||
      code === 'PGRST205' ||
      msg.includes('does not exist') ||
      msg.includes('could not find the table')
    );
  }

  /** Valida o JWT do usuário no Supabase Auth com deduplicação de chamadas simultâneas (inflight). */
  async function verifyUserToken(token) {
    if (!token || typeof token !== 'string') return null;

    const key = hashToken(token);
    const cached = tokenCache.get(key);
    if (cached && (Date.now() - cached.cachedAt) < TOKEN_CACHE_TTL_MS) {
      return cached.user;
    }

    if (tokenInflight.has(key)) {
      return tokenInflight.get(key);
    }

    const promise = (async () => {
      try {
        const authUser = await request('/auth/v1/user', {
          method: 'GET',
          token,
          timeoutMs: 5000,
        });
        if (!authUser || !authUser.id) return null;

        let role = 'super_admin';
        let nome = (authUser.user_metadata && (authUser.user_metadata.nome || authUser.user_metadata.name)) || '';

        // Busca papel real e nome em paralelo (corta latência de auth pela metade)
        const [rpcRole, roleRows] = await Promise.all([
          request('/rest/v1/rpc/current_user_role', {
            method: 'POST',
            token,
            body: {},
            timeoutMs: 4000,
          }).catch(() => null),
          request(
            `/rest/v1/user_roles?user_id=eq.${encodeURIComponent(authUser.id)}&select=nome,role,ativo&limit=1`,
            { method: 'GET', token, timeoutMs: 4000 }
          ).catch(() => null),
        ]);

        if (typeof rpcRole === 'string' && rpcRole) {
          role = rpcRole;
        }
        if (Array.isArray(roleRows) && roleRows[0]) {
          if (roleRows[0].nome) nome = roleRows[0].nome;
          if (roleRows[0].ativo === false) role = 'inativo';
        }

        const email = String(authUser.email || '').trim();
        const displayName = String(nome || '').trim() || (email.includes('@') ? email.split('@')[0] : 'Usuário');
        const user = {
          id: authUser.id,
          email,
          nome: displayName,
          role,
          roleLabel: ROLE_LABELS[role] || role,
        };

        if (tokenCache.size > 200) {
          tokenCache.clear();
        }
        tokenCache.set(key, { user, cachedAt: Date.now() });
        return user;
      } catch {
        return null;
      } finally {
        tokenInflight.delete(key);
      }
    })();

    tokenInflight.set(key, promise);
    return promise;
  }

  /** Consulta vw_brand_public para SSR sem travar o startup. */
  async function fetchPublicBrand() {
    const { configured } = getSupabaseCredentials();
    if (!configured) return null;
    try {
      const data = await request('/rest/v1/vw_brand_public?id=eq.default&select=*', {
        method: 'GET',
        timeoutMs: BRAND_FETCH_TIMEOUT_MS,
      });
      const row = Array.isArray(data) ? data[0] : data;
      return row && typeof row === 'object' ? row : null;
    } catch {
      return null;
    }
  }

  function refreshBrandCache() {
    if (brandCache.inflight) return brandCache.inflight;
    brandCache.inflight = fetchPublicBrand()
      .then((row) => {
        if (row) brandCache.data = row;
        brandCache.fetchedAt = Date.now();
        return brandCache.data;
      })
      .finally(() => {
        brandCache.inflight = null;
      });
    return brandCache.inflight;
  }

  async function getCachedPublicBrand() {
    const now = Date.now();
    const isFresh = brandCache.fetchedAt > 0 && (now - brandCache.fetchedAt) < BRAND_CACHE_TTL_MS;
    if (isFresh) return brandCache.data;
    if (brandCache.data) {
      refreshBrandCache().catch(() => {});
      return brandCache.data;
    }
    return refreshBrandCache();
  }

  function invalidateBrandCache() {
    brandCache.fetchedAt = 0;
    refreshBrandCache().catch(() => {});
  }

  function clearTokenCache() {
    tokenCache.clear();
  }

  return {
    request,
    isMissingTableError,
    verifyUserToken,
    getCachedPublicBrand,
    refreshBrandCache,
    invalidateBrandCache,
    clearTokenCache,
  };
}

module.exports = {
  ROLE_LABELS,
  createSupabaseService,
};
