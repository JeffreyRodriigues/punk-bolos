/* ============================================================
   SUPABASE.JS — Cliente REST do Supabase (via fetch)
   ------------------------------------------------------------
   Conecta o app ao Supabase sem dependências externas:
   - Auth REST: /auth/v1/token (login por e-mail/senha)
   - Data REST: /rest/v1/{products|orders}
   - Sessão guardada no LocalStorage ("punkbolos.session").
   - Em caso de 401 (token expirado), limpa a sessão e volta ao login.

   Toda chamada de dados usa o token do usuário logado; as regras
   de segurança (Row Level Security) do banco garantem que só
   usuários autenticados leem/escrevem.
   ============================================================ */

import { CONFIG } from '../config.js';

/** Chave da sessão no LocalStorage. */
const SESSION_KEY = 'punkbolos.session';

/**
 * URL base do projeto (sem barra final).
 * @returns {string} URL do Supabase.
 */
function baseUrl() {
  return (CONFIG.supabaseUrl || '').replace(/\/+$/, '');
}

/**
 * Indica se a configuração do Supabase foi preenchida.
 * @returns {boolean} true quando URL e anon key existem.
 */
export function isConfigured() {
  return Boolean(CONFIG.supabaseUrl && CONFIG.supabaseAnonKey);
}

/* ---------- Sessão ---------- */

/**
 * Lê a sessão salva (token de acesso).
 * @returns {Object|null} Sessão ({ access_token, ... }) ou null.
 */
export function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Persiste a sessão no LocalStorage.
 * @param {Object} session - { access_token, refresh_token, expires_at, email }.
 */
function saveSession(session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

/**
 * Remove a sessão (logout ou sessão expirada).
 */
export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem('punkbolos.user_role');
}

/** Token de acesso atual (ou null). */
function accessToken() {
  const session = loadSession();
  return session && session.access_token ? session.access_token : null;
}

/* ---------- Requisições ---------- */

/**
 * Tenta renovar a sessão usando o refresh_token salvo.
 * Chama o endpoint de refresh diretamente (sem passar por request, para evitar loop).
 * @returns {Promise<boolean>} true se o token foi renovado com sucesso.
 */
async function tryRefreshSession() {
  const session = loadSession();
  if (!session || !session.refresh_token) {
    return false;
  }
  try {
    const res = await fetch(`${baseUrl()}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: {
        apikey: CONFIG.supabaseAnonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refresh_token: session.refresh_token }),
    });
    if (!res.ok) {
      return false;
    }
    const data = await res.json();
    saveSession({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: data.expires_at,
      email: (data.user && data.user.email) || session.email,
      userId: (data.user && data.user.id) || session.userId || '',
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Executa uma requisição para a API REST do Supabase.
 * Em caso de 401, tenta renovar o token automaticamente (uma vez) antes de
 * redirecionar ao login. Lança erro com a mensagem da API em caso de falha.
 * @param {string} path - Caminho (ex.: "/rest/v1/orders?select=*").
 * @param {Object} [opts] - { method, body, auth, headers }.
 * @returns {Promise<Object|null>} JSON da resposta (ou null se 204).
 */
async function request(path, { method = 'GET', body, auth = false, headers: extraHeaders = {}, _isRetry = false } = {}) {
  const token = accessToken();
  const bearerToken = token || CONFIG.supabaseAnonKey;
  const headers = { apikey: CONFIG.supabaseAnonKey };
  if (bearerToken) {
    headers['Authorization'] = `Bearer ${bearerToken}`;
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  Object.assign(headers, extraHeaders);

  const res = await fetch(`${baseUrl()}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401) {
    // Se já é uma retentativa ou chamada de login/refresh: não tenta renovar de novo
    if (_isRetry || path.startsWith('/auth/')) {
      clearSession();
      if (typeof window !== 'undefined' && window.location) {
        const pathname = window.location.pathname || '';
        if (!pathname.includes('cardapio') && !pathname.includes('reset-password') && !pathname.includes('login')) {
          window.location.replace('login.html');
        }
      }
      throw new Error('Sessão expirada');
    }
    // Primeira vez: tenta renovar o token e repetir a requisição
    const renewed = await tryRefreshSession();
    if (renewed) {
      return request(path, { method, body, auth, headers: extraHeaders, _isRetry: true });
    }
    // Renovação falhou (refresh expirado): encerra e volta ao login
    clearSession();
    if (typeof window !== 'undefined' && window.location) {
      const pathname = window.location.pathname || '';
      if (!pathname.includes('cardapio') && !pathname.includes('reset-password') && !pathname.includes('login')) {
        window.location.replace('login.html');
      }
    }
    throw new Error('Sessão expirada');
  }

  if (!res.ok) {
    let message = `Erro na requisição (${res.status})`;
    try {
      const data = await res.json();
      message = data.msg || data.message || data.error_description || message;
    } catch {
      // resposta sem JSON: mantém a mensagem padrão
    }
    const error = new Error(message);
    error.status = res.status;
    throw error;
  }

  if (res.status === 204) {
    return null;
  }
  return res.json();
}

/* ---------- Autenticação ---------- */

/**
 * Entra com e-mail e senha (Supabase Auth).
 * @param {string} email - E-mail do admin.
 * @param {string} password - Senha.
 * @returns {Promise<Object>} Usuário autenticado.
 */
export async function signIn(email, password) {
  const data = await request('/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: { email, password },
  });
  saveSession({
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: data.expires_at,
    email: (data.user && data.user.email) || email,
    userId: (data.user && data.user.id) || '',
  });
  return (data.user || { email });
}

/**
 * Encerra a sessão no Supabase e limpa o LocalStorage.
 */
export async function signOut() {
  const token = accessToken();
  clearSession();
  if (!token || !isConfigured()) {
    return;
  }
  try {
    await fetch(`${baseUrl()}/auth/v1/logout`, {
      method: 'POST',
      headers: {
        apikey: CONFIG.supabaseAnonKey,
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    // falha no logout remoto não impede o logout local
  }
}

/* ---------- Recuperação de senha (esqueci minha senha) ---------- */

/** Chave do code_verifier do fluxo PKCE no LocalStorage. */
const RECOVERY_VERIFIER_KEY = 'punkbolos.recovery.verifier';

/** Codifica bytes em Base64URL (seguro para PKCE). */
function base64url(bytes) {
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Gera um code_verifier aleatório (padrão PKCE). */
function createCodeVerifier() {
  const bytes = new Uint8Array(64);
  crypto.getRandomValues(bytes);
  return base64url(bytes);
}

/** Gera o code_challenge (S256) a partir do code_verifier. */
async function createCodeChallenge(verifier) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

/**
 * Envia o e-mail de recuperação de senha (Supabase Auth).
 * O link do e-mail leva a reset-password.html com um token/código.
 * @param {string} email - E-mail do administrador.
 * @param {string} redirectTo - URL da página de troca de senha.
 */
export async function sendRecoveryEmail(email, redirectTo) {
  let challenge;
  let verifier = null;
  try {
    verifier = createCodeVerifier();
    challenge = await createCodeChallenge(verifier);
  } catch {
    challenge = null; // contexto sem WebCrypto: cai no fluxo implícito
  }

  if (challenge) {
    localStorage.setItem(RECOVERY_VERIFIER_KEY, verifier);
  } else {
    localStorage.removeItem(RECOVERY_VERIFIER_KEY);
  }

  const body = {
    email,
    options: { redirect_to: redirectTo },
  };
  if (challenge) {
    body.code_challenge = challenge;
    body.code_challenge_method = 's256';
  }

  return request('/auth/v1/recover', { method: 'POST', body });
}

/**
 * Troca o código de recuperação (fluxo PKCE) por uma sessão válida.
 * @param {string} code - Código que veio na URL do e-mail.
 * @returns {Promise<Object>} Sessão ({ access_token, ... }).
 */
export async function exchangeRecoveryCode(code) {
  const verifier = localStorage.getItem(RECOVERY_VERIFIER_KEY);
  const data = await request('/auth/v1/token?grant_type=pkce', {
    method: 'POST',
    body: { auth_code: code, code_verifier: verifier || '' },
  });
  localStorage.removeItem(RECOVERY_VERIFIER_KEY);
  return data;
}

/**
 * Define uma nova senha usando um token de recuperação válido.
 * @param {string} accessToken - Token de acesso (da URL do e-mail).
 * @param {string} newPassword - Nova senha.
 */
export async function updatePassword(accessToken, newPassword) {
  return request('/auth/v1/user', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: { password: newPassword },
  });
}

/* ---------- Pedidos (orders) ---------- */

/** Lista todos os pedidos (linhas cruas do banco). */
export async function listOrders() {
  return request('/rest/v1/orders?select=*&order=numero.desc', { auth: true });
}

/**
 * Lista pedidos recentes (últimos N dias) + quaisquer pedidos ativos/sem data.
 * Acelera o Estágio 1 do carregamento inicial sem perder pedidos em aberto.
 * @param {string} sinceDate - Data ISO YYYY-MM-DD de corte.
 */
export async function listOrdersRecent(sinceDate) {
  if (!sinceDate) return listOrders();
  const filter = encodeURIComponent(`(data.gte.${sinceDate},data.is.null,status.not.in.(Entregue,Cancelado))`);
  return request(`/rest/v1/orders?select=*&or=${filter}&order=numero.desc&limit=1000`, { auth: true });
}

/**
 * Carrega todos os pedidos com paginação via cabeçalho Range (evita o corte de 1.000 linhas do PostgREST).
 * @param {{ pageSize?: number, maxPages?: number }} [opts]
 */
export async function listOrdersPaginated({ pageSize = 1000, maxPages = 10 } = {}) {
  const all = [];
  for (let page = 0; page < maxPages; page++) {
    const start = page * pageSize;
    const end = start + pageSize - 1;
    const batch = await request('/rest/v1/orders?select=*&order=numero.desc', {
      auth: true,
      headers: { Range: `${start}-${end}` },
    });
    if (!Array.isArray(batch) || batch.length === 0) break;
    all.push(...batch);
    if (batch.length < pageSize) break;
  }
  return all;
}

/** Insere um pedido. @param {Object} row - Linha com colunas snake_case. */
export async function insertOrder(row) {
  return request('/rest/v1/orders', {
    method: 'POST',
    auth: true,
    headers: { Prefer: 'return=representation' },
    body: row,
  });
}

/** Atualiza um pedido pelo id. */
export async function updateOrder(id, row) {
  return request(`/rest/v1/orders?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    auth: true,
    body: row,
  });
}

/** Exclui um pedido pelo id. */
export async function deleteOrder(id) {
  return request(`/rest/v1/orders?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
    auth: true,
  });
}

/* ---------- Produtos (products) ---------- */

/** Lista todos os produtos (linhas cruas do banco). */
export async function listProducts() {
  return request('/rest/v1/products?select=*', { auth: true });
}

/** Insere um produto. */
export async function insertProduct(row) {
  return request('/rest/v1/products', {
    method: 'POST',
    auth: true,
    headers: { Prefer: 'return=representation' },
    body: row,
  });
}

/** Atualiza um produto pelo id. */
export async function updateProduct(id, row) {
  return request(`/rest/v1/products?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    auth: true,
    body: row,
  });
}

/** Exclui um produto pelo id. */
export async function deleteProduct(id) {
  return request(`/rest/v1/products?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
    auth: true,
  });
}

/* ---------- Produções (productions) ---------- */

/** Lista todas as produções (linhas cruas do banco). */
export async function listProductions() {
  return request('/rest/v1/productions?select=*', { auth: true });
}

/** Insere uma produção. @param {Object} row - Linha com colunas snake_case. */
export async function insertProduction(row) {
  return request('/rest/v1/productions', {
    method: 'POST',
    auth: true,
    headers: { Prefer: 'return=representation' },
    body: row,
  });
}

/** Atualiza uma produção pelo id. */
export async function updateProduction(id, row) {
  return request(`/rest/v1/productions?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    auth: true,
    body: row,
  });
}

/** Exclui uma produção pelo id. */
export async function deleteProduction(id) {
  return request(`/rest/v1/productions?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
    auth: true,
  });
}

/* ---------- Insumos (inventário) ---------- */

/** Lista todos os insumos (linhas cruas do banco). */
export async function listInsumos() {
  return request('/rest/v1/insumos?select=*', { auth: true });
}

/** Insere um insumo. @param {Object} row - Linha com colunas snake_case. */
export async function insertInsumo(row) {
  return request('/rest/v1/insumos', {
    method: 'POST',
    auth: true,
    headers: { Prefer: 'return=representation' },
    body: row,
  });
}

/** Atualiza um insumo pelo id. */
export async function updateInsumo(id, row) {
  return request(`/rest/v1/insumos?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    auth: true,
    body: row,
  });
}

/** Exclui um insumo pelo id. */
export async function deleteInsumo(id) {
  return request(`/rest/v1/insumos?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
    auth: true,
  });
}

/* ---------- Precificações (receitas por produto) ---------- */

/** Lista todas as precificações (linhas cruas do banco). */
export async function listPrecificacoes() {
  return request('/rest/v1/precificacoes?select=*', { auth: true });
}

/** Insere uma precificação. @param {Object} row - Linha com colunas snake_case. */
export async function insertPrecificacao(row) {
  return request('/rest/v1/precificacoes', {
    method: 'POST',
    auth: true,
    headers: { Prefer: 'return=representation' },
    body: row,
  });
}

/** Atualiza uma precificação pelo id. */
export async function updatePrecificacao(id, row) {
  return request(`/rest/v1/precificacoes?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    auth: true,
    body: row,
  });
}

/** Exclui uma precificação pelo id. */
export async function deletePrecificacao(id) {
  return request(`/rest/v1/precificacoes?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
    auth: true,
  });
}

/* ---------- Clientes (CRM) ---------- */

/** Lista todos os clientes (linhas cruas do banco). */
export async function listCustomers() {
  return request('/rest/v1/customers?select=*', { auth: true });
}

/** Insere um cliente. @param {Object} row - Linha com colunas snake_case. */
export async function insertCustomer(row) {
  return request('/rest/v1/customers', {
    method: 'POST',
    auth: true,
    headers: { Prefer: 'return=representation' },
    body: row,
  });
}

/** Atualiza um cliente pelo id. */
export async function updateCustomer(id, row) {
  return request(`/rest/v1/customers?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    auth: true,
    body: row,
  });
}

/** Exclui um cliente pelo id. */
export async function deleteCustomer(id) {
  return request(`/rest/v1/customers?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
    auth: true,
  });
}

/* ---------- Cardápio Digital Público (View Segura & RPCs do Cliente) ---------- */

/** Lista os produtos com o estoque em tempo real para o cardápio público. */
export async function listPublicMenu() {
  return request('/rest/v1/vw_cardapio_produtos?select=*');
}

/** Busca os pedidos do próprio cliente por telefone no Cardápio Digital. */
export async function getCustomerOrdersPublic(phone) {
  return request('/rest/v1/rpc/get_customer_orders', {
    method: 'POST',
    body: { p_contato: phone },
  });
}

/** Busca o cadastro do cliente pelo número de telefone. */
export async function getCustomerByPhonePublic(phone) {
  const list = await request('/rest/v1/rpc/get_customer_by_phone', {
    method: 'POST',
    body: { p_contato: phone },
  });
  return Array.isArray(list) && list.length > 0 ? list[0] : null;
}

/** Cria ou atualiza o perfil do cliente a partir do Cardápio Digital. */
export async function upsertCustomerProfilePublic(customerData = {}) {
  const end = customerData.endereco;
  let endStr = '';
  if (typeof end === 'object' && end !== null) {
    if (end.logradouro) {
      endStr = `${end.logradouro}, ${end.numero || 'S/N'}${end.complemento ? ' - ' + end.complemento : ''} - ${end.bairro || ''}, ${end.cidade || ''} - ${end.uf || ''} (CEP: ${end.cep || ''})${end.referencia ? ' | Ref: ' + end.referencia : ''}`;
    } else {
      endStr = JSON.stringify(end);
    }
  } else {
    endStr = String(end || '').trim();
  }

  return request('/rest/v1/rpc/upsert_customer_profile', {
    method: 'POST',
    body: {
      p_id: customerData.id || '',
      p_nome: customerData.nome || '',
      p_contato: customerData.contato || customerData.whatsapp || '',
      p_endereco: endStr,
      p_data_nascimento: customerData.dataNascimento || customerData.data_nascimento || null,
      p_observacoes: customerData.observacoes || '',
    },
  });
}

/** Grava um pedido vindo do Cardápio Digital (calcula número sequencial atomicamente no Supabase). */
export async function createPublicOrder(orderData = {}) {
  try {
    return await request('/rest/v1/rpc/create_public_order', {
      method: 'POST',
      body: {
        p_id: orderData.id || '',
        p_data: orderData.data || null,
        p_cliente: orderData.cliente || '',
        p_contato: orderData.contato || '',
        p_itens: Array.isArray(orderData.itens) ? orderData.itens : [],
        p_quantidade: Number(orderData.quantidadeTotal) || Number(orderData.quantidade) || 1,
        p_valor_total: Number(orderData.valorTotal) || 0,
        p_pagamento: orderData.pagamento || 'PIX',
        p_entrega: orderData.entrega || 'Retirada',
        p_observacoes: orderData.observacoes || '',
      },
    });
  } catch (err) {
    console.warn('[supabase] RPC create_public_order falhou, tentando fallback via REST direto:', err);
    const row = {
      id: orderData.id,
      numero: Number(orderData.numero) || 1001,
      data: orderData.data || null,
      cliente: orderData.cliente || '',
      contato: orderData.contato || '',
      itens: Array.isArray(orderData.itens) ? orderData.itens : [],
      quantidade: Number(orderData.quantidadeTotal) || Number(orderData.quantidade) || 1,
      valor_total: Number(orderData.valorTotal) || 0,
      status: 'Pendente',
      pagamento: orderData.pagamento || 'PIX',
      entrega: orderData.entrega || 'Retirada',
      observacoes: orderData.observacoes || '',
      consome_estoque: true,
    };

    return request('/rest/v1/orders', {
      method: 'POST',
      auth: false,
      headers: { Prefer: 'return=minimal' },
      body: row,
    });
  }
}

/* ---------- Compras em Lote (purchases) ---------- */

/** Lista todas as compras cadastradas. */
export async function listPurchases() {
  return request('/rest/v1/purchases?select=*', { auth: true });
}

/** Insere uma compra no banco. */
export async function insertPurchase(row) {
  return request('/rest/v1/purchases', {
    method: 'POST',
    body: row,
    auth: true,
  });
}

/** Atualiza uma compra existente. */
export async function updatePurchase(id, row) {
  return request(`/rest/v1/purchases?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: row,
    auth: true,
  });
}

/** Remove uma compra pelo id. */
export async function deletePurchase(id) {
  return request(`/rest/v1/purchases?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
    auth: true,
  });
}

/* ---------- Configurações da Brand & Perfis (White Label) ---------- */

/** Lê as configurações completas da brand (requer autenticação). */
export async function getBrandSettings() {
  const rows = await request('/rest/v1/brand_settings?id=eq.default&select=*', { auth: true });
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

/** Cria ou atualiza o registro de configurações da brand (id = 'default'). */
export async function upsertBrandSettings(row) {
  return request('/rest/v1/brand_settings?on_conflict=id', {
    method: 'POST',
    body: { ...row, id: 'default' },
    auth: true,
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
  });
}

/** Lê a view pública segura da brand (usada em login.html e cardapio.html). */
export async function getPublicBrandSettings() {
  const rows = await request('/rest/v1/vw_brand_public?select=*&limit=1', { auth: false });
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

/** Retorna o papel do usuário autenticado via RPC current_user_role(). */
export async function getCurrentUserRole() {
  return request('/rest/v1/rpc/current_user_role', {
    method: 'POST',
    body: {},
    auth: true,
  });
}

/** Lista todos os usuários e seus perfis (acessível a super_admin e brand_admin). */
export async function listUserRoles() {
  return request('/rest/v1/user_roles?select=*&order=role.asc,email.asc', { auth: true });
}

/** Vincula ou atualiza o perfil de um usuário do Supabase Auth pelo e-mail. */
export async function upsertUserRoleByEmail({ email, nome = '', role = 'operador', ativo = true }) {
  return request('/rest/v1/rpc/upsert_user_role_by_email', {
    method: 'POST',
    body: {
      p_email: String(email || '').trim(),
      p_nome: String(nome || '').trim(),
      p_role: role,
      p_ativo: Boolean(ativo),
    },
    auth: true,
  });
}

/** Remove o registro de perfil de um usuário pelo user_id. */
export async function deleteUserRole(userId) {
  return request(`/rest/v1/user_roles?user_id=eq.${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    auth: true,
  });
}


