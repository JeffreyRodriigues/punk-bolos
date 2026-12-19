import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildApp, isBlockedStaticPath } = require('../backend/app.js');
const { parseDeviceLabel } = require('../backend/modules/accessLogs.js');

const TOKENS = {
  'tok-super': { id: 'u-1', email: 'super@brand.com', nome: 'Super Admin', role: 'super_admin', roleLabel: 'Super Admin' },
  'tok-brand': { id: 'u-2', email: 'admin@brand.com', nome: 'Gerente', role: 'brand_admin', roleLabel: 'Admin da Brand' },
  'tok-op': { id: 'u-3', email: 'op@brand.com', nome: 'Balcao', role: 'operador', roleLabel: 'Operador' },
  'tok-inativo': { id: 'u-4', email: 'off@brand.com', nome: 'Inativo', role: 'inativo', roleLabel: 'Inativo' },
};

function createMockSupabase(initial = {}) {
  const state = {
    bases: initial.bases ? [...initial.bases] : [],
    financial: initial.financial || null,
    logs: initial.logs ? [...initial.logs] : [],
    brand: initial.brand || null,
    invalidations: 0,
  };

  const svc = {
    state,
    isMissingTableError: () => false,
    async verifyUserToken(token) {
      return TOKENS[token] || null;
    },
    async getCachedPublicBrand() {
      return state.brand;
    },
    async refreshBrandCache() {
      return state.brand;
    },
    invalidateBrandCache() {
      state.invalidations += 1;
    },
    async request(path, opts = {}) {
      const method = (opts.method || 'GET').toUpperCase();
      if (path.startsWith('/rest/v1/bases')) {
        if (method === 'GET') return state.bases;
        if (method === 'POST') {
          const items = Array.isArray(opts.body) ? opts.body : [opts.body];
          for (const item of items) {
            const idx = state.bases.findIndex((b) => b.id === item.id);
            if (idx >= 0) state.bases[idx] = item;
            else state.bases.push(item);
          }
          return items;
        }
        if (method === 'PATCH') {
          const m = path.match(/id=eq\.([^&]+)/);
          if (m) {
            const id = decodeURIComponent(m[1]);
            const idx = state.bases.findIndex((b) => b.id === id);
            if (idx >= 0) {
              state.bases[idx] = { ...state.bases[idx], ...opts.body };
              return [state.bases[idx]];
            }
          }
          return [];
        }
        if (method === 'DELETE') {
          const m = path.match(/id=eq\.([^&]+)/);
          if (m) {
            const id = decodeURIComponent(m[1]);
            state.bases = state.bases.filter((b) => b.id !== id);
          }
          return null;
        }
      }
      if (path.startsWith('/rest/v1/financial_settings')) {
        if (method === 'GET') return state.financial ? [state.financial] : [];
        if (method === 'POST') {
          state.financial = opts.body;
          return [state.financial];
        }
      }
      if (path.startsWith('/rest/v1/access_logs')) {
        if (method === 'POST') {
          const row = { id: state.logs.length + 1, ...opts.body, created_at: '2026-12-19T18:00:00Z' };
          state.logs.unshift(row);
          return [row];
        }
        if (method === 'GET') {
          return state.logs;
        }
      }
      return [];
    },
  };
  return svc;
}

function makeTestApp({ supabaseSvc, geminiApiKey = '', geminiCaller } = {}) {
  return buildApp({
    supabaseSvc: supabaseSvc || createMockSupabase(),
    getEnv: () => ({
      root: process.cwd(),
      port: 3000,
      isProd: false,
      supabaseUrl: 'https://test.supabase.co',
      supabaseAnonKey: 'anon-test',
      supabaseConfigured: true,
      geminiApiKey,
      version: '1.0.0',
    }),
    geminiCaller,
  });
}

test('GET /api/v1/health retorna status ok e flags de configuração', async () => {
  const app = makeTestApp({ geminiApiKey: 'secret-key' });
  const res = await app.inject({ method: 'GET', url: '/api/v1/health' });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.status, 'ok');
  assert.equal(body.aiConfigured, true);
  assert.equal(body.supabaseConfigured, true);
  await app.close();
});

test('GET /api/v1/me exige auth (401), bloqueia inativo (403) e retorna perfil válido (200)', async () => {
  const app = makeTestApp();

  const noAuth = await app.inject({ method: 'GET', url: '/api/v1/me' });
  assert.equal(noAuth.statusCode, 401);

  const inactive = await app.inject({
    method: 'GET',
    url: '/api/v1/me',
    headers: { authorization: 'Bearer tok-inativo' },
  });
  assert.equal(inactive.statusCode, 403);

  const ok = await app.inject({
    method: 'GET',
    url: '/api/v1/me',
    headers: { authorization: 'Bearer tok-brand' },
  });
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.json().email, 'admin@brand.com');
  assert.equal(ok.json().role, 'brand_admin');
  await app.close();
});

test('POST, PATCH, DELETE e PUT seguro em /api/v1/bases protegem dados contra exclusão acidental', async () => {
  const mockSb = createMockSupabase();
  const app = makeTestApp({ supabaseSvc: mockSb });

  // 1. POST cria 1 base com código PBA0001 automático
  const post1 = await app.inject({
    method: 'POST',
    url: '/api/v1/bases',
    headers: { authorization: 'Bearer tok-super' },
    payload: { nome: 'Massa Branca', rendimento: 1, rendimentoUnidade: 'un' },
  });
  assert.equal(post1.statusCode, 201);
  const base1 = post1.json().base;
  assert.equal(base1.codigo, 'PBA0001');
  assert.equal(base1.nome, 'Massa Branca');

  // 2. PUT sem replaceAll faz apenas upsert e NÃO apaga Massa Branca
  const putSafe = await app.inject({
    method: 'PUT',
    url: '/api/v1/bases',
    headers: { authorization: 'Bearer tok-super' },
    payload: {
      bases: [
        { id: 'b2', codigo: 'PBA0002', nome: 'Recheio Chocolate', rendimento: 500, rendimentoUnidade: 'g', componentes: [] },
      ],
    },
  });
  assert.equal(putSafe.statusCode, 200);
  assert.equal(putSafe.json().bases.length, 2);

  // 3. PATCH edita apenas 1 base sem afetar a outra
  const patchOk = await app.inject({
    method: 'PATCH',
    url: `/api/v1/bases/${base1.id}`,
    headers: { authorization: 'Bearer tok-super' },
    payload: { nome: 'Massa Branca Especial' },
  });
  assert.equal(patchOk.statusCode, 200);
  assert.equal(patchOk.json().base.nome, 'Massa Branca Especial');

  const patch404 = await app.inject({
    method: 'PATCH',
    url: '/api/v1/bases/inexistente',
    headers: { authorization: 'Bearer tok-super' },
    payload: { nome: 'X' },
  });
  assert.equal(patch404.statusCode, 404);

  // 4. DELETE remove apenas 1 base específica
  const del = await app.inject({
    method: 'DELETE',
    url: '/api/v1/bases/b2',
    headers: { authorization: 'Bearer tok-super' },
  });
  assert.equal(del.statusCode, 204);

  // 5. PUT com replaceAll: true remove ausentes quando explicitamente solicitado (sync da UI)
  const putReplace = await app.inject({
    method: 'PUT',
    url: '/api/v1/bases',
    headers: { authorization: 'Bearer tok-super' },
    payload: {
      replaceAll: true,
      bases: [
        { id: 'b3', codigo: 'PBA0003', nome: 'Cobertura', rendimento: 300, rendimentoUnidade: 'g', componentes: [] },
      ],
    },
  });
  assert.equal(putReplace.statusCode, 200);
  assert.equal(putReplace.json().bases.length, 1);
  assert.equal(putReplace.json().bases[0].nome, 'Cobertura');

  // 6. Normalização de barras duplicadas (ex.: baseUrl com "/" no final)
  const doubleSlash = await app.inject({ method: 'GET', url: '//api/v1/health' });
  assert.equal(doubleSlash.statusCode, 200);

  await app.close();
});

test('PUT /api/v1/finance/settings bloqueia operador (403) e persiste para brand_admin/super_admin', async () => {
  const mockSb = createMockSupabase();
  const app = makeTestApp({ supabaseSvc: mockSb });

  const denied = await app.inject({
    method: 'PUT',
    url: '/api/v1/finance/settings',
    headers: { authorization: 'Bearer tok-op' },
    payload: { settings: { aluguel: 2500 } },
  });
  assert.equal(denied.statusCode, 403);

  const saved = await app.inject({
    method: 'PUT',
    url: '/api/v1/finance/settings',
    headers: { authorization: 'Bearer tok-brand' },
    payload: { settings: { aluguel: 2500, proLaboreMensal: 4000, tipoContratacao: 'clt', campoMalicioso: 'x' } },
  });
  assert.equal(saved.statusCode, 200);
  assert.equal(saved.json().settings.aluguel, 2500);
  assert.equal(saved.json().settings.campoMalicioso, undefined);
  assert.equal(saved.json().updatedBy, 'admin@brand.com');

  const fetched = await app.inject({
    method: 'GET',
    url: '/api/v1/finance/settings',
    headers: { authorization: 'Bearer tok-brand' },
  });
  assert.equal(fetched.statusCode, 200);
  assert.equal(fetched.json().settings.proLaboreMensal, 4000);
  await app.close();
});

test('POST e GET /api/v1/access-logs gravam e listam histórico com último acesso por e-mail', async () => {
  const mockSb = createMockSupabase();
  const app = makeTestApp({ supabaseSvc: mockSb });

  assert.equal(parseDeviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'), 'iPhone - Safari');
  assert.equal(parseDeviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0 Safari/537.36'), 'Desktop - Chrome');

  const post = await app.inject({
    method: 'POST',
    url: '/api/v1/access-logs',
    headers: {
      authorization: 'Bearer tok-brand',
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/122.0.0.0',
    },
    payload: { evento: 'login' },
  });
  assert.equal(post.statusCode, 201);
  assert.equal(post.json().log.email, 'admin@brand.com');
  assert.equal(post.json().log.dispositivo, 'Desktop - Chrome');

  const get = await app.inject({
    method: 'GET',
    url: '/api/v1/access-logs',
    headers: { authorization: 'Bearer tok-super' },
  });
  assert.equal(get.statusCode, 200);
  assert.equal(get.json().logs.length, 1);
  assert.ok(get.json().lastAccessByEmail['admin@brand.com']);
  await app.close();
});

test('POST /api/v1/ai/parse-receipt usa chave protegida do servidor e rejeita sem chave', async () => {
  const appNoKey = makeTestApp({ geminiApiKey: '' });
  const missing = await appNoKey.inject({
    method: 'POST',
    url: '/api/v1/ai/parse-receipt',
    headers: { authorization: 'Bearer tok-super' },
    payload: { imageBase64: 'data:image/jpeg;base64,AAAAAAAAAAAAAAAAAAAAAAAAAAAA' },
  });
  assert.equal(missing.statusCode, 400);
  await appNoKey.close();

  const appWithKey = makeTestApp({
    geminiApiKey: 'srv-gemini-secret',
    geminiCaller: async ({ apiKey }) => {
      assert.equal(apiKey, 'srv-gemini-secret');
      return { model: 'gemini-2.5-flash', data: { fornecedor: 'Atacadão', valorTotal: 150, itens: [] } };
    },
  });
  const ok = await appWithKey.inject({
    method: 'POST',
    url: '/api/v1/ai/parse-receipt',
    headers: { authorization: 'Bearer tok-super' },
    payload: { imageBase64: 'data:image/jpeg;base64,AAAAAAAAAAAAAAAAAAAAAAAAAAAA' },
  });
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.json().usedServerKey, true);
  assert.equal(ok.json().data.fornecedor, 'Atacadão');
  await appWithKey.close();
});

test('Segurança estática: bloqueia .env, backend/ e package.json, mas serve login.html com SSR', async () => {
  assert.equal(isBlockedStaticPath('/.env'), true);
  assert.equal(isBlockedStaticPath('/backend/app.js'), true);
  assert.equal(isBlockedStaticPath('/package.json'), true);
  assert.equal(isBlockedStaticPath('/js/app.js'), false);

  const mockSb = createMockSupabase({
    brand: {
      identidade: { nome: 'Pomeo Burguer', logoUrl: '' },
      tema: { modoPadrao: 'dark', fonte: 'dm-sans', coresEscuro: { primary: '#f59e0b', bg: '#141210' } },
      categorias: [{ nome: 'Burger', labelPlural: 'Burgers', ativo: true }],
    },
  });
  const app = makeTestApp({ supabaseSvc: mockSb });

  const envRes = await app.inject({ method: 'GET', url: '/.env' });
  assert.equal(envRes.statusCode, 403);

  const backendRes = await app.inject({ method: 'GET', url: '/backend/app.js' });
  assert.equal(backendRes.statusCode, 403);

  const loginRes = await app.inject({ method: 'GET', url: '/login.html' });
  assert.equal(loginRes.statusCode, 200);
  assert.match(loginRes.body, /<title>Pomeo Burguer — Acesso<\/title>/);

  const invRes = await app.inject({ method: 'POST', url: '/api/brand-cache/invalidate' });
  assert.equal(invRes.statusCode, 204);
  assert.equal(mockSb.state.invalidations, 1);

  await app.close();
});
