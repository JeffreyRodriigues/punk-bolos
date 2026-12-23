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
    orders: initial.orders ? [...initial.orders] : [],
    products: initial.products ? [...initial.products] : [],
    productions: initial.productions ? [...initial.productions] : [],
    publicMenu: initial.publicMenu ? [...initial.publicMenu] : [],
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
      if (path.startsWith('/rest/v1/products')) {
        return state.products;
      }
      if (path.startsWith('/rest/v1/productions')) {
        return state.productions;
      }
      if (path.startsWith('/rest/v1/vw_cardapio_produtos')) {
        return state.publicMenu;
      }
      if (path.startsWith('/rest/v1/rpc/create_public_order')) {
        const b = opts.body || {};
        const maxNum = state.orders.reduce((m, o) => Math.max(m, Number(o.numero) || 1000), 1000);
        const row = {
          id: b.p_id || `ped_${state.orders.length + 1}`,
          numero: maxNum + 1,
          data: b.p_data,
          cliente: b.p_cliente,
          contato: b.p_contato,
          itens: b.p_itens,
          quantidade: b.p_quantidade,
          desconto: 0,
          valor_total: b.p_valor_total,
          status: 'Pendente',
          pagamento: b.p_pagamento,
          entrega: b.p_entrega,
          observacoes: b.p_observacoes,
          consome_estoque: true,
        };
        state.orders.unshift(row);
        return row;
      }
      if (path.startsWith('/rest/v1/orders')) {
        const idMatch = path.match(/id=eq\.([^&]+)/);
        const targetId = idMatch ? decodeURIComponent(idMatch[1]) : null;
        if (method === 'GET') {
          if (targetId) return state.orders.filter((o) => o.id === targetId);
          return state.orders;
        }
        if (method === 'POST') {
          state.orders.unshift(opts.body);
          return [opts.body];
        }
        if (method === 'PATCH' && targetId) {
          const idx = state.orders.findIndex((o) => o.id === targetId);
          if (idx >= 0) {
            state.orders[idx] = { ...state.orders[idx], ...opts.body };
            return [state.orders[idx]];
          }
          return [];
        }
        if (method === 'DELETE' && targetId) {
          state.orders = state.orders.filter((o) => o.id !== targetId);
          return null;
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

  const boot = await app.inject({
    method: 'GET',
    url: '/api/v1/bootstrap',
    headers: { authorization: 'Bearer tok-brand' },
  });
  assert.equal(boot.statusCode, 200);
  assert.equal(boot.json().me.email, 'admin@brand.com');
  assert.equal(boot.json().basesSynced, true);
  assert.equal(boot.json().financialSynced, true);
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

test('/api/v1/orders: calcula total com modificadores/desconto, valida estoque no servidor e protege DELETE por RBAC', async () => {
  const mockSb = createMockSupabase({
    products: [
      { id: 'p_fatia', titulo: 'Fatia Chocolate', tipo_produto: 'Fatia', controla_estoque: true },
      { id: 'p_burger', titulo: 'Pomeo Clássico', tipo_produto: 'Burger', controla_estoque: false },
    ],
    productions: [
      { produto_id: 'p_fatia', quantidade: 2 },
    ],
  });
  const app = makeTestApp({ supabaseSvc: mockSb });

  // 1. Bloqueia venda acima do estoque disponível (409)
  const overStock = await app.inject({
    method: 'POST',
    url: '/api/v1/orders',
    headers: { authorization: 'Bearer tok-super' },
    payload: {
      cliente: 'Maria',
      consomeEstoque: true,
      itens: [{ produtoId: 'p_fatia', tipoProduto: 'Fatia', sabor: 'Fatia Chocolate', quantidade: 5, valorUnitario: 12 }],
    },
  });
  assert.equal(overStock.statusCode, 409);
  assert.equal(overStock.json().error, 'insufficient_stock');

  // 2. Cria pedido com modificadores + desconto e recalcula total no servidor
  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/orders',
    headers: { authorization: 'Bearer tok-op' },
    payload: {
      cliente: 'João',
      desconto: 4,
      itens: [
        {
          produtoId: 'p_burger',
          tipoProduto: 'Burger',
          sabor: 'Pomeo Clássico',
          quantidade: 2,
          valorUnitario: 30,
          pontoCarne: 'Ao ponto',
          adicionais: [{ produtoId: 'add1', titulo: 'Extra Bacon', valor: 5 }],
        },
      ],
    },
  });
  assert.equal(created.statusCode, 201);
  const ord = created.json().order;
  // (30 + 5) * 2 = 70 - 4 desconto = 66
  assert.equal(ord.valorTotal, 66);
  assert.equal(ord.desconto, 4);
  assert.equal(ord.numero, 1001);

  // 3. PATCH para Cortesia zera valorTotal automaticamente
  const patched = await app.inject({
    method: 'PATCH',
    url: `/api/v1/orders/${ord.id}`,
    headers: { authorization: 'Bearer tok-brand' },
    payload: { pagamento: 'Cortesia', status: 'Concluído' },
  });
  assert.equal(patched.statusCode, 200);
  assert.equal(patched.json().order.valorTotal, 0);
  assert.equal(patched.json().order.status, 'Concluído');

  // 4. DELETE bloqueado para operador (403) e permitido para brand_admin (204)
  const delDenied = await app.inject({
    method: 'DELETE',
    url: `/api/v1/orders/${ord.id}`,
    headers: { authorization: 'Bearer tok-op' },
  });
  assert.equal(delDenied.statusCode, 403);

  const delOk = await app.inject({
    method: 'DELETE',
    url: `/api/v1/orders/${ord.id}`,
    headers: { authorization: 'Bearer tok-brand' },
  });
  assert.equal(delOk.statusCode, 204);

  await app.close();
});

test('POST /api/v1/public/orders: bloqueia loja pausada (423) e re-precifica pelo catálogo (anti-fraude)', async () => {
  const pausedSb = createMockSupabase({
    brand: {
      identidade: { nome: 'Pomeo Burguer', lojaPausada: true, mensagemPausa: 'Voltamos às 18h!' },
      servicos_publicos: { cardapio: true },
    },
  });
  const pausedApp = makeTestApp({ supabaseSvc: pausedSb });
  const pausedRes = await pausedApp.inject({
    method: 'POST',
    url: '/api/v1/public/orders',
    payload: {
      cliente: 'Lucas',
      itens: [{ produtoId: 'b1', tipoProduto: 'Burger', sabor: 'Tradicional', quantidade: 1, valorUnitario: 30 }],
    },
  });
  assert.equal(pausedRes.statusCode, 423);
  assert.match(pausedRes.json().message, /Voltamos às 18h/);
  await pausedApp.close();

  // Loja aberta: cliente tenta adulterar valorUnitario para R$ 0,01 -> servidor cobra preço real do catálogo
  const openSb = createMockSupabase({
    brand: {
      identidade: { nome: 'Pomeo Burguer', lojaPausada: false },
      servicos_publicos: { cardapio: true },
      categorias: [{ nome: 'Burger', sobEncomenda: true, ativo: true }],
    },
    publicMenu: [
      { id: 'b1', titulo: 'Pomeo Duplo', tipo_produto: 'Burger', valor: 32, controla_estoque: false, estoque_disponivel: 99 },
      { id: 'a1', titulo: 'Extra Bacon', tipo_produto: 'Adicional', valor: 5, controla_estoque: false, estoque_disponivel: 99 },
    ],
  });
  const openApp = makeTestApp({ supabaseSvc: openSb });
  const okRes = await openApp.inject({
    method: 'POST',
    url: '/api/v1/public/orders',
    payload: {
      cliente: 'Lucas',
      contato: '11999990000',
      itens: [
        {
          produtoId: 'b1',
          tipoProduto: 'Burger',
          sabor: 'Pomeo Duplo',
          quantidade: 1,
          valorUnitario: 0.01, // tentativa de fraude!
          adicionais: [{ produtoId: 'a1', titulo: 'Extra Bacon', valor: 0.01 }],
        },
      ],
    },
  });
  assert.equal(okRes.statusCode, 201);
  // Preço real: 32 + 5 = 37 (ignora 0.01 enviado pelo cliente!)
  assert.equal(okRes.json().valorTotal, 37);
  assert.equal(okRes.json().numero, 1001);
  await openApp.close();
});

test('Cache de compressão SSR (Brotli/Gzip) e invalidação via /api/brand-cache/invalidate', async () => {
  const zlib = await import('node:zlib');
  let brandName = 'Marca Alpha';
  const mockSb = createMockSupabase();
  mockSb.getCachedPublicBrand = async () => ({
    identidade: { nome: brandName },
    cores: { primaria: '#E03E6D' },
    servicos_publicos: { cardapio: true },
  });

  const app = makeTestApp({ supabaseSvc: mockSb });

  const br1 = await app.inject({
    method: 'GET',
    url: '/login.html',
    headers: { 'accept-encoding': 'br, gzip' },
  });
  assert.equal(br1.statusCode, 200);
  assert.equal(br1.headers['content-encoding'], 'br');
  const html1 = zlib.brotliDecompressSync(br1.rawPayload).toString('utf8');
  assert.match(html1, /Marca Alpha/);

  // Segunda chamada acerta cache em memória (mesmo conteúdo comprimido)
  const br2 = await app.inject({
    method: 'GET',
    url: '/login.html',
    headers: { 'accept-encoding': 'br' },
  });
  assert.equal(br2.statusCode, 200);
  assert.equal(br2.headers['content-encoding'], 'br');
  assert.deepEqual(br2.rawPayload, br1.rawPayload);

  // Altera a marca e invalida o cache -> novo HTML SSR comprimido
  brandName = 'Marca Beta';
  const inv = await app.inject({ method: 'POST', url: '/api/brand-cache/invalidate' });
  assert.equal(inv.statusCode, 204);

  const gz = await app.inject({
    method: 'GET',
    url: '/login.html',
    headers: { 'accept-encoding': 'gzip' },
  });
  assert.equal(gz.statusCode, 200);
  assert.equal(gz.headers['content-encoding'], 'gzip');
  const html2 = zlib.gunzipSync(gz.rawPayload).toString('utf8');
  assert.match(html2, /Marca Beta/);

  // Módulos JS sem ?v= devem responder com no-cache + ETag (revalidação 304 imediata)
  const jsRes1 = await app.inject({ method: 'GET', url: '/js/modules/inventoryFlow.js' });
  assert.equal(jsRes1.statusCode, 200);
  assert.equal(jsRes1.headers['cache-control'], 'no-cache');
  assert.ok(jsRes1.headers.etag);

  const jsRes2 = await app.inject({
    method: 'GET',
    url: '/js/modules/inventoryFlow.js',
    headers: { 'if-none-match': jsRes1.headers.etag },
  });
  assert.equal(jsRes2.statusCode, 304);

  await app.close();
});
