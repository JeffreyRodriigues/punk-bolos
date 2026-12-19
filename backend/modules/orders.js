/* ============================================================
   BACKEND/MODULES/ORDERS.JS — Pedidos & Validação Server-Side
   ------------------------------------------------------------
   Centraliza regras críticas de pedidos no servidor Fastify:
   - Recálculo server-side de subtotal, adicionais, desconto e total
   - Validação de estoque derivado no servidor (evita venda sem saldo)
   - Endpoint público /api/v1/public/orders com verificação de
     loja aberta/pausada e preços autoritativos do catálogo
   - Suporte à coluna real orders.desconto com fallback automático
     para _meta caso a migração SQL 2C ainda não tenha sido aplicada
   ============================================================ */

const { requireRoles } = require('../middlewares/auth.js');

const VALID_STATUSES = ['Pendente', 'Em Produção', 'Embalado', 'Concluído', 'Cancelado'];

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function generateOrderId() {
  return `t${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function itemAddonsUnitTotal(item) {
  const addons = Array.isArray(item && item.adicionais) ? item.adicionais : [];
  return round2(addons.reduce((sum, a) => sum + Math.max(0, Number(a && a.valor) || 0), 0));
}

function itemEffectiveUnitPrice(item) {
  return round2((Number(item && item.valorUnitario) || 0) + itemAddonsUnitTotal(item));
}

function normalizeOrderItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  return rawItems
    .filter((i) => i && typeof i === 'object' && !i._meta)
    .map((item) => {
      const norm = {
        produtoId: item.produtoId ? String(item.produtoId) : '',
        tipoProduto: String(item.tipoProduto || '').trim(),
        tamanho: String(item.tamanho || '').trim(),
        sabor: String(item.sabor || item.titulo || '').trim(),
        quantidade: Math.max(0, Number(item.quantidade) || 0),
        valorUnitario: Math.max(0, round2(item.valorUnitario)),
        cortesia: Boolean(item.cortesia),
      };
      const ponto = String(item.pontoCarne || '').trim();
      if (ponto) norm.pontoCarne = ponto;

      const remocoes = Array.isArray(item.remocoes)
        ? [...new Set(item.remocoes.map((r) => String(r || '').trim()).filter(Boolean))]
        : [];
      if (remocoes.length > 0) norm.remocoes = remocoes;

      const adicionais = Array.isArray(item.adicionais)
        ? item.adicionais
            .filter((a) => a && typeof a === 'object' && String(a.titulo || '').trim())
            .map((a) => ({
              produtoId: a.produtoId ? String(a.produtoId) : '',
              titulo: String(a.titulo).trim(),
              valor: Math.max(0, round2(a.valor)),
            }))
        : [];
      if (adicionais.length > 0) norm.adicionais = adicionais;

      const obsItem = String(item.observacaoItem || '').trim();
      if (obsItem) norm.observacaoItem = obsItem;

      return norm;
    })
    .filter((item) => item.tipoProduto !== '' || item.sabor !== '');
}

function computeOrderAggregates(items, pagamento = 'PIX', descontoRaw = 0) {
  const quantidade = (items || []).reduce((sum, it) => sum + (Number(it.quantidade) || 0), 0);
  const subtotal = round2(
    (items || []).reduce(
      (sum, it) => sum + (it.cortesia ? 0 : round2((Number(it.quantidade) || 0) * itemEffectiveUnitPrice(it))),
      0
    )
  );
  const desconto = Math.max(0, round2(descontoRaw));
  const isCortesia = String(pagamento || '').trim() === 'Cortesia';
  const valorTotal = isCortesia ? 0 : Math.max(0, round2(subtotal - desconto));
  return { quantidade, subtotal, desconto, valorTotal };
}

function fromOrderRow(row) {
  const allItens = Array.isArray(row.itens) ? row.itens : [];
  const meta = allItens.find((i) => i && i._meta) || {};
  const itens = allItens.filter((i) => !i || !i._meta);
  const desconto =
    row.desconto != null
      ? Number(row.desconto) || 0
      : (meta.desconto != null ? Number(meta.desconto) || 0 : 0);

  return {
    id: row.id,
    numero: Number(row.numero) || 0,
    data: row.data || '',
    cliente: row.cliente || '',
    contato: row.contato || '',
    itens,
    quantidade: Number(row.quantidade) || 0,
    desconto,
    valorTotal: Number(row.valor_total) || 0,
    status: row.status || 'Pendente',
    pagamento: row.pagamento || 'PIX',
    entrega: row.entrega || 'Retirada',
    observacoes: row.observacoes || '',
    consomeEstoque: Boolean(row.consome_estoque),
  };
}

function toOrderRow(order, useLegacyMeta = false) {
  const cleanItens = normalizeOrderItems(order.itens);
  const agg = computeOrderAggregates(cleanItens, order.pagamento, order.desconto);
  const base = {
    id: order.id,
    numero: Number(order.numero) || 1001,
    data: order.data || null,
    cliente: String(order.cliente || '').trim(),
    contato: String(order.contato || '').trim(),
    itens: useLegacyMeta && agg.desconto > 0
      ? [...cleanItens, { _meta: true, desconto: agg.desconto }]
      : cleanItens,
    quantidade: agg.quantidade,
    valor_total: agg.valorTotal,
    status: VALID_STATUSES.includes(order.status) ? order.status : 'Pendente',
    pagamento: String(order.pagamento || 'PIX').trim(),
    entrega: String(order.entrega || 'Retirada').trim(),
    observacoes: String(order.observacoes || '').trim(),
    consome_estoque: Boolean(order.consomeEstoque),
    updated_at: new Date().toISOString(),
  };
  if (!useLegacyMeta) {
    base.desconto = agg.desconto;
  }
  return base;
}

function isMissingDescontoColumnError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return (code === 'PGRST204' || code === '42703' || msg.includes('desconto')) &&
    (msg.includes('column') || msg.includes('schema cache') || msg.includes('could not find'));
}

function isCategorySobEncomenda(catName, brandCategories = []) {
  const lower = String(catName || '').trim().toLowerCase();
  if (!lower) return true;
  if (lower === 'bolo inteiro' || lower === 'bolo naked' || lower === 'adicional' || lower === 'decoração' || lower === 'decoracao') {
    return true;
  }
  const found = (brandCategories || []).find((c) => c && String(c.nome || '').trim().toLowerCase() === lower);
  if (found) return Boolean(found.sobEncomenda);
  return false;
}

/**
 * Valida saldo derivado no servidor para itens que controlam estoque.
 * Disponível = produzido - comprometido (pedidos ativos com consome_estoque = true).
 */
function validateServerStock(items, { products = [], productions = [], existingOrders = [], brandCategories = [], excludeOrderId = '' }) {
  const prodById = new Map((products || []).map((p) => [p.id, p]));
  const requestedByProd = new Map();

  for (const it of items || []) {
    if (!it.produtoId) continue;
    const prod = prodById.get(it.produtoId);
    if (!prod) continue;
    if (!prod.controla_estoque && !prod.controlaEstoque) continue;
    if (isCategorySobEncomenda(prod.tipo_produto || prod.tipoProduto, brandCategories)) continue;
    requestedByProd.set(prod.id, (requestedByProd.get(prod.id) || 0) + (Number(it.quantidade) || 0));
  }

  if (requestedByProd.size === 0) return { valid: true, errors: [] };

  const errors = [];
  for (const [prodId, qtyRequested] of requestedByProd.entries()) {
    const prod = prodById.get(prodId);
    const produced = (productions || [])
      .filter((pr) => pr.produto_id === prodId || pr.produtoId === prodId)
      .reduce((sum, pr) => sum + (Number(pr.quantidade) || 0), 0);

    let committed = 0;
    for (const o of existingOrders || []) {
      if (!o || o.id === excludeOrderId) continue;
      if (!o.consome_estoque && !o.consomeEstoque) continue;
      if (o.status === 'Cancelado') continue;
      const oItens = Array.isArray(o.itens) ? o.itens : [];
      for (const oi of oItens) {
        if (oi && !oi._meta && oi.produtoId === prodId) {
          committed += Number(oi.quantidade) || 0;
        }
      }
    }

    const available = Math.max(0, produced - committed);
    if (qtyRequested > available) {
      errors.push({
        produtoId: prodId,
        titulo: prod ? prod.titulo : prodId,
        solicitado: qtyRequested,
        disponivel: available,
      });
    }
  }

  return { valid: errors.length === 0, errors };
}

async function fetchStockContext(supabaseSvc, token) {
  const [products, productions, existingOrders, brandRow] = await Promise.all([
    supabaseSvc.request('/rest/v1/products?select=id,titulo,tipo_produto,controla_estoque', { method: 'GET', token }).catch(() => []),
    supabaseSvc.request('/rest/v1/productions?select=produto_id,quantidade', { method: 'GET', token }).catch(() => []),
    supabaseSvc.request('/rest/v1/orders?select=id,status,consome_estoque,itens&consome_estoque=eq.true', { method: 'GET', token }).catch(() => []),
    supabaseSvc.getCachedPublicBrand().catch(() => null),
  ]);
  const brandCategories = (brandRow && Array.isArray(brandRow.categorias)) ? brandRow.categorias : [];
  return { products, productions, existingOrders, brandCategories };
}

function registerOrderRoutes(app, { requireAuth, supabaseSvc }) {
  // GET /api/v1/orders — lista pedidos normalizados
  app.get('/api/v1/orders', { preHandler: [requireAuth] }, async (request, reply) => {
    const query = request.query || {};
    const limitNum = Math.max(1, Math.min(500, Number(query.limit) || 200));
    const params = ['select=*', 'order=numero.desc', `limit=${limitNum}`];
    if (query.status && VALID_STATUSES.includes(String(query.status))) {
      params.push(`status=eq.${encodeURIComponent(String(query.status))}`);
    }
    if (query.from) {
      params.push(`data=gte.${encodeURIComponent(String(query.from))}`);
    }
    if (query.to) {
      params.push(`data=lte.${encodeURIComponent(String(query.to))}`);
    }

    try {
      const rows = await supabaseSvc.request(`/rest/v1/orders?${params.join('&')}`, {
        method: 'GET',
        token: request.auth.token,
      });
      return { orders: Array.isArray(rows) ? rows.map(fromOrderRow) : [] };
    } catch (err) {
      return reply.code(err.statusCode || 502).send({
        error: 'orders_fetch_failed',
        message: err.message || 'Falha ao carregar pedidos.',
      });
    }
  });

  // POST /api/v1/orders — cria pedido com cálculo e validação de estoque no servidor
  app.post(
    '/api/v1/orders',
    {
      preHandler: [requireAuth],
      schema: {
        body: {
          type: 'object',
          required: ['cliente', 'itens'],
          properties: {
            id: { type: 'string' },
            numero: { type: 'number' },
            data: { type: 'string' },
            cliente: { type: 'string', minLength: 1 },
            contato: { type: 'string' },
            itens: { type: 'array', minItems: 1 },
            desconto: { type: 'number', minimum: 0 },
            status: { type: 'string' },
            pagamento: { type: 'string' },
            entrega: { type: 'string' },
            observacoes: { type: 'string' },
            consomeEstoque: { type: 'boolean' },
          },
        },
      },
    },
    async (request, reply) => {
      const token = request.auth.token;
      const body = request.body;
      const items = normalizeOrderItems(body.itens);
      if (items.length === 0) {
        return reply.code(400).send({ error: 'invalid_items', message: 'Informe ao menos um item válido no pedido.' });
      }

      const status = VALID_STATUSES.includes(body.status) ? body.status : 'Pendente';
      const consomeEstoque = body.consomeEstoque !== false;

      if (consomeEstoque && status !== 'Cancelado') {
        const ctx = await fetchStockContext(supabaseSvc, token);
        const stockCheck = validateServerStock(items, ctx);
        if (!stockCheck.valid) {
          const detail = stockCheck.errors
            .map((e) => `${e.titulo} (solicitado ${e.solicitado}, disponível ${e.disponivel})`)
            .join('; ');
          return reply.code(409).send({
            error: 'insufficient_stock',
            message: `Estoque insuficiente: ${detail}`,
            details: stockCheck.errors,
          });
        }
      }

      // Resolve número sequencial caso não informado
      let numero = Number(body.numero) || 0;
      if (!numero) {
        try {
          const last = await supabaseSvc.request('/rest/v1/orders?select=numero&order=numero.desc&limit=1', {
            method: 'GET',
            token,
          });
          const maxNum = Array.isArray(last) && last[0] ? Number(last[0].numero) || 1000 : 1000;
          numero = maxNum + 1;
        } catch {
          numero = 1001;
        }
      }

      const orderObj = {
        id: String(body.id || '').trim() || generateOrderId(),
        numero,
        data: body.data || new Date().toISOString().slice(0, 10),
        cliente: body.cliente,
        contato: body.contato || '',
        itens: items,
        desconto: Number(body.desconto) || 0,
        status,
        pagamento: body.pagamento || 'PIX',
        entrega: body.entrega || 'Retirada',
        observacoes: body.observacoes || '',
        consomeEstoque,
      };

      try {
        let rows;
        try {
          rows = await supabaseSvc.request('/rest/v1/orders', {
            method: 'POST',
            token,
            headers: { Prefer: 'return=representation' },
            body: toOrderRow(orderObj, false),
          });
        } catch (err) {
          if (!isMissingDescontoColumnError(err)) throw err;
          rows = await supabaseSvc.request('/rest/v1/orders', {
            method: 'POST',
            token,
            headers: { Prefer: 'return=representation' },
            body: toOrderRow(orderObj, true),
          });
        }
        const saved = Array.isArray(rows) && rows[0] ? fromOrderRow(rows[0]) : fromOrderRow(toOrderRow(orderObj, false));
        return reply.code(201).send({ order: saved });
      } catch (err) {
        return reply.code(err.statusCode || 502).send({
          error: 'order_create_failed',
          message: err.message || 'Falha ao criar pedido.',
        });
      }
    }
  );

  // PATCH /api/v1/orders/:id — atualiza pedido/status com recálculo e trava de estoque no servidor
  app.patch('/api/v1/orders/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    const id = String(request.params.id || '').trim();
    const token = request.auth.token;
    const patch = request.body && typeof request.body === 'object' ? request.body : {};

    let existingRow = null;
    try {
      const found = await supabaseSvc.request(`/rest/v1/orders?id=eq.${encodeURIComponent(id)}&select=*&limit=1`, {
        method: 'GET',
        token,
      });
      existingRow = Array.isArray(found) && found[0] ? found[0] : null;
    } catch (err) {
      return reply.code(err.statusCode || 502).send({
        error: 'order_lookup_failed',
        message: err.message || 'Falha ao localizar pedido.',
      });
    }

    if (!existingRow) {
      return reply.code(404).send({ error: 'order_not_found', message: `Pedido não encontrado: ${id}` });
    }

    const current = fromOrderRow(existingRow);
    const merged = {
      ...current,
      ...(patch.data !== undefined ? { data: patch.data } : {}),
      ...(patch.cliente !== undefined ? { cliente: patch.cliente } : {}),
      ...(patch.contato !== undefined ? { contato: patch.contato } : {}),
      ...(patch.itens !== undefined ? { itens: normalizeOrderItems(patch.itens) } : {}),
      ...(patch.desconto !== undefined ? { desconto: Math.max(0, Number(patch.desconto) || 0) } : {}),
      ...(patch.status !== undefined ? { status: VALID_STATUSES.includes(patch.status) ? patch.status : current.status } : {}),
      ...(patch.pagamento !== undefined ? { pagamento: patch.pagamento } : {}),
      ...(patch.entrega !== undefined ? { entrega: patch.entrega } : {}),
      ...(patch.observacoes !== undefined ? { observacoes: patch.observacoes } : {}),
      ...(patch.consomeEstoque !== undefined ? { consomeEstoque: Boolean(patch.consomeEstoque) } : {}),
    };

    if (merged.consomeEstoque && merged.status !== 'Cancelado') {
      const ctx = await fetchStockContext(supabaseSvc, token);
      const stockCheck = validateServerStock(merged.itens, { ...ctx, excludeOrderId: id });
      if (!stockCheck.valid) {
        const detail = stockCheck.errors
          .map((e) => `${e.titulo} (solicitado ${e.solicitado}, disponível ${e.disponivel})`)
          .join('; ');
        return reply.code(409).send({
          error: 'insufficient_stock',
          message: `Estoque insuficiente: ${detail}`,
          details: stockCheck.errors,
        });
      }
    }

    try {
      let rows;
      try {
        rows = await supabaseSvc.request(`/rest/v1/orders?id=eq.${encodeURIComponent(id)}`, {
          method: 'PATCH',
          token,
          headers: { Prefer: 'return=representation' },
          body: toOrderRow(merged, false),
        });
      } catch (err) {
        if (!isMissingDescontoColumnError(err)) throw err;
        rows = await supabaseSvc.request(`/rest/v1/orders?id=eq.${encodeURIComponent(id)}`, {
          method: 'PATCH',
          token,
          headers: { Prefer: 'return=representation' },
          body: toOrderRow(merged, true),
        });
      }
      const saved = Array.isArray(rows) && rows[0] ? fromOrderRow(rows[0]) : merged;
      return { order: saved };
    } catch (err) {
      return reply.code(err.statusCode || 502).send({
        error: 'order_update_failed',
        message: err.message || 'Falha ao atualizar pedido.',
      });
    }
  });

  // DELETE /api/v1/orders/:id — exclui pedido (restrito a super_admin e brand_admin)
  app.delete(
    '/api/v1/orders/:id',
    { preHandler: [requireAuth, requireRoles(['super_admin', 'brand_admin'])] },
    async (request, reply) => {
      const id = String(request.params.id || '').trim();
      try {
        await supabaseSvc.request(`/rest/v1/orders?id=eq.${encodeURIComponent(id)}`, {
          method: 'DELETE',
          token: request.auth.token,
        });
        return reply.code(204).send();
      } catch (err) {
        return reply.code(err.statusCode || 502).send({
          error: 'order_delete_failed',
          message: err.message || 'Falha ao excluir pedido.',
        });
      }
    }
  );

  // POST /api/v1/public/orders — pedido público do Cardápio Digital com preço e pausa validados no servidor
  app.post(
    '/api/v1/public/orders',
    {
      schema: {
        body: {
          type: 'object',
          required: ['cliente', 'itens'],
          properties: {
            id: { type: 'string' },
            data: { type: 'string' },
            cliente: { type: 'string', minLength: 1 },
            contato: { type: 'string' },
            itens: { type: 'array', minItems: 1 },
            pagamento: { type: 'string' },
            entrega: { type: 'string' },
            observacoes: { type: 'string' },
          },
        },
      },
    },
    async (request, reply) => {
      const body = request.body;
      const brand = await supabaseSvc.getCachedPublicBrand().catch(() => null);
      const servicos = (brand && (brand.servicos_publicos || brand.servicos)) || {};
      const identidade = (brand && brand.identidade) || {};
      const brandCategories = (brand && Array.isArray(brand.categorias)) ? brand.categorias : [];

      if (servicos.cardapio === false) {
        return reply.code(403).send({
          error: 'menu_disabled',
          message: 'O Cardápio Digital está desativado para esta marca.',
        });
      }

      if (identidade.lojaPausada === true) {
        return reply.code(423).send({
          error: 'store_paused',
          message: identidade.mensagemPausa || 'No momento estamos pausados para novos pedidos.',
        });
      }

      const rawItems = normalizeOrderItems(body.itens);
      if (rawItems.length === 0) {
        return reply.code(400).send({ error: 'invalid_items', message: 'Sacola vazia ou sem itens válidos.' });
      }

      // Consulta o catálogo público para aplicar preços autoritativos e checar estoque
      let catalog = [];
      try {
        const res = await supabaseSvc.request('/rest/v1/vw_cardapio_produtos?select=*', { method: 'GET' });
        catalog = Array.isArray(res) ? res : [];
      } catch {
        catalog = [];
      }

      const catalogById = new Map(catalog.map((p) => [p.id, p]));
      const stockErrors = [];

      const pricedItems = rawItems.map((it) => {
        const catProd = it.produtoId ? catalogById.get(it.produtoId) : null;
        const nextItem = { ...it };
        if (catProd) {
          // Preço autoritativo do catálogo (impede adulteração pelo navegador)
          nextItem.valorUnitario = Math.max(0, round2(catProd.valor));
          nextItem.tipoProduto = catProd.tipo_produto || nextItem.tipoProduto;
          nextItem.sabor = catProd.titulo || nextItem.sabor;
          if (catProd.controla_estoque && !isCategorySobEncomenda(catProd.tipo_produto, brandCategories)) {
            const avail = Math.max(0, Number(catProd.estoque_disponivel) || 0);
            if (nextItem.quantidade > avail) {
              stockErrors.push({
                produtoId: catProd.id,
                titulo: catProd.titulo,
                solicitado: nextItem.quantidade,
                disponivel: avail,
              });
            }
          }
        }
        // Re-precifica adicionais vinculados pelo catálogo quando encontrados
        if (Array.isArray(nextItem.adicionais) && nextItem.adicionais.length > 0) {
          nextItem.adicionais = nextItem.adicionais.map((ad) => {
            const catAdd = ad.produtoId ? catalogById.get(ad.produtoId) : null;
            return catAdd
              ? { produtoId: catAdd.id, titulo: catAdd.titulo, valor: Math.max(0, round2(catAdd.valor)) }
              : ad;
          });
        }
        return nextItem;
      });

      if (stockErrors.length > 0) {
        const detail = stockErrors
          .map((e) => `${e.titulo} (disponível: ${e.disponivel})`)
          .join('; ');
        return reply.code(409).send({
          error: 'insufficient_stock',
          message: `Alguns itens ficaram sem estoque: ${detail}`,
          details: stockErrors,
        });
      }

      const agg = computeOrderAggregates(pricedItems, body.pagamento || 'PIX', 0);

      try {
        const rpcRes = await supabaseSvc.request('/rest/v1/rpc/create_public_order', {
          method: 'POST',
          body: {
            p_id: String(body.id || '').trim() || `ped_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            p_data: body.data || new Date().toISOString().slice(0, 10),
            p_cliente: String(body.cliente || '').trim(),
            p_contato: String(body.contato || '').trim(),
            p_itens: pricedItems,
            p_quantidade: agg.quantidade,
            p_valor_total: agg.valorTotal,
            p_pagamento: String(body.pagamento || 'PIX').trim(),
            p_entrega: String(body.entrega || 'Retirada').trim(),
            p_observacoes: String(body.observacoes || '').trim(),
          },
        });
        const order = rpcRes && typeof rpcRes === 'object' ? fromOrderRow(rpcRes) : null;
        return reply.code(201).send({
          order,
          numero: order ? order.numero : null,
          valorTotal: agg.valorTotal,
        });
      } catch (err) {
        return reply.code(err.statusCode || 502).send({
          error: 'public_order_failed',
          message: err.message || 'Falha ao registrar pedido online.',
        });
      }
    }
  );
}

module.exports = {
  itemAddonsUnitTotal,
  itemEffectiveUnitPrice,
  normalizeOrderItems,
  computeOrderAggregates,
  validateServerStock,
  fromOrderRow,
  toOrderRow,
  registerOrderRoutes,
};
