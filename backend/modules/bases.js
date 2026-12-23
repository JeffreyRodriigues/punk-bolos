/* ============================================================
   BACKEND/MODULES/BASES.JS — Sub-receitas (PBA) no Supabase
   ------------------------------------------------------------
   Rotas REST seguras e individuais (POST, PATCH, DELETE) além
   de GET e PUT (sync). Por padrão, PUT realiza apenas upsert e
   NUNCA exclui registros ausentes sem replaceAll: true explícito.
   ============================================================ */

function fromBaseRow(row) {
  const allComps = Array.isArray(row.componentes) ? row.componentes : [];
  const meta = allComps.find((c) => c && c._meta) || {};
  const rawPeso = meta.pesoPorUnidade != null ? meta.pesoPorUnidade : row.peso_por_unidade;
  const pesoPorUnidade = rawPeso != null && rawPeso !== '' && Number(rawPeso) > 0 ? Number(rawPeso) : null;

  return {
    id: String(row.id || ''),
    codigo: String(row.codigo || '').trim(),
    nome: String(row.nome || '').trim(),
    descricao: String(row.descricao || '').trim(),
    rendimento: Number(row.rendimento) || 0,
    rendimentoUnidade: String(row.rendimento_unidade || 'un').trim(),
    estoqueAtual: Number(row.estoque_atual) || 0,
    estoqueMinimo: row.estoque_minimo != null && row.estoque_minimo !== '' ? Number(row.estoque_minimo) : null,
    pesoPorUnidade,
    componentes: allComps
      .filter((c) => c && !c._meta)
      .map((c) => ({
        insumoId: String(c.insumoId || ''),
        quantidade: Number(c.quantidade) || 0,
      })),
  };
}

function toBaseRow(base) {
  const cleanComps = Array.isArray(base.componentes)
    ? base.componentes
        .filter((c) => c && !c._meta)
        .map((c) => ({
          insumoId: String(c.insumoId || ''),
          quantidade: Number(c.quantidade) || 0,
        }))
    : [];
  const pesoPorUnidade = base.pesoPorUnidade != null && base.pesoPorUnidade !== '' && Number(base.pesoPorUnidade) > 0
    ? Number(base.pesoPorUnidade)
    : null;
  if (pesoPorUnidade != null) {
    cleanComps.push({ _meta: true, pesoPorUnidade });
  }

  return {
    id: String(base.id || '').trim(),
    codigo: String(base.codigo || '').trim(),
    nome: String(base.nome || '').trim(),
    descricao: String(base.descricao || '').trim(),
    rendimento: Number(base.rendimento) || 0,
    rendimento_unidade: String(base.rendimentoUnidade || 'un').trim(),
    estoque_atual: Number(base.estoqueAtual) || 0,
    estoque_minimo: base.estoqueMinimo != null && base.estoqueMinimo !== '' ? Number(base.estoqueMinimo) : null,
    componentes: cleanComps,
    updated_at: new Date().toISOString(),
  };
}

function generateBaseId() {
  return `b${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function nextBaseCodigo(existingRows = []) {
  let maxNum = 0;
  for (const row of existingRows || []) {
    const m = String((row && row.codigo) || '').match(/^PBA(\d+)$/i);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `PBA${String(maxNum + 1).padStart(4, '0')}`;
}

function registerBasesRoutes(app, { requireAuth, supabaseSvc }) {
  // GET /api/v1/bases — lista todas as bases
  app.get('/api/v1/bases', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const rows = await supabaseSvc.request('/rest/v1/bases?select=*&order=created_at.asc', {
        method: 'GET',
        token: request.auth.token,
      });
      const list = Array.isArray(rows) ? rows.map(fromBaseRow) : [];
      return { bases: list, synced: true };
    } catch (err) {
      if (supabaseSvc.isMissingTableError(err)) {
        return { bases: [], synced: false, migrationRequired: true };
      }
      return reply.code(err.statusCode || 502).send({
        error: 'bases_fetch_failed',
        message: err.message || 'Falha ao carregar bases da nuvem.',
      });
    }
  });

  // POST /api/v1/bases — cria 1 base sem afetar as demais
  app.post(
    '/api/v1/bases',
    {
      preHandler: [requireAuth],
      schema: {
        body: {
          type: 'object',
          required: ['nome'],
          properties: {
            id: { type: 'string' },
            codigo: { type: 'string' },
            nome: { type: 'string', minLength: 1 },
            descricao: { type: 'string' },
            rendimento: { type: 'number' },
            rendimentoUnidade: { type: 'string' },
            estoqueAtual: { type: 'number' },
            estoqueMinimo: { type: ['number', 'null'] },
            pesoPorUnidade: { type: ['number', 'null'] },
            componentes: { type: 'array' },
          },
        },
      },
    },
    async (request, reply) => {
      const token = request.auth.token;
      try {
        let codigo = String(request.body.codigo || '').trim();
        if (!codigo) {
          const existing = await supabaseSvc.request('/rest/v1/bases?select=codigo', {
            method: 'GET',
            token,
          });
          codigo = nextBaseCodigo(Array.isArray(existing) ? existing : []);
        }

        const row = toBaseRow({
          ...request.body,
          id: String(request.body.id || '').trim() || generateBaseId(),
          codigo,
        });

        const res = await supabaseSvc.request('/rest/v1/bases', {
          method: 'POST',
          token,
          headers: { Prefer: 'return=representation' },
          body: row,
        });
        const created = Array.isArray(res) && res[0] ? res[0] : row;
        return reply.code(201).send({ base: fromBaseRow(created), synced: true });
      } catch (err) {
        if (supabaseSvc.isMissingTableError(err)) {
          return reply.code(200).send({ base: null, synced: false, migrationRequired: true });
        }
        return reply.code(err.statusCode || 502).send({
          error: 'base_create_failed',
          message: err.message || 'Falha ao criar base.',
        });
      }
    }
  );

  // PATCH /api/v1/bases/:id — atualiza parcialmente apenas 1 base
  app.patch(
    '/api/v1/bases/:id',
    {
      preHandler: [requireAuth],
      schema: {
        body: {
          type: 'object',
          properties: {
            codigo: { type: 'string' },
            nome: { type: 'string', minLength: 1 },
            descricao: { type: 'string' },
            rendimento: { type: 'number' },
            rendimentoUnidade: { type: 'string' },
            estoqueAtual: { type: 'number' },
            estoqueMinimo: { type: ['number', 'null'] },
            pesoPorUnidade: { type: ['number', 'null'] },
            componentes: { type: 'array' },
          },
        },
      },
    },
    async (request, reply) => {
      const id = String(request.params.id || '').trim();
      const token = request.auth.token;
      const body = request.body || {};

      const patch = { updated_at: new Date().toISOString() };
      if (body.codigo !== undefined) patch.codigo = String(body.codigo).trim();
      if (body.nome !== undefined) patch.nome = String(body.nome).trim();
      if (body.descricao !== undefined) patch.descricao = String(body.descricao).trim();
      if (body.rendimento !== undefined) patch.rendimento = Number(body.rendimento) || 0;
      if (body.rendimentoUnidade !== undefined) patch.rendimento_unidade = String(body.rendimentoUnidade).trim();
      if (body.estoqueAtual !== undefined) patch.estoque_atual = Number(body.estoqueAtual) || 0;
      if (body.estoqueMinimo !== undefined) patch.estoque_minimo = body.estoqueMinimo === null ? null : Number(body.estoqueMinimo);
      if (body.componentes !== undefined) {
        const cleanComps = Array.isArray(body.componentes)
          ? body.componentes
              .filter((c) => c && !c._meta)
              .map((c) => ({
                insumoId: String(c.insumoId || ''),
                quantidade: Number(c.quantidade) || 0,
              }))
          : [];
        if (body.pesoPorUnidade != null && Number(body.pesoPorUnidade) > 0) {
          cleanComps.push({ _meta: true, pesoPorUnidade: Number(body.pesoPorUnidade) });
        }
        patch.componentes = cleanComps;
      }

      try {
        const res = await supabaseSvc.request(`/rest/v1/bases?id=eq.${encodeURIComponent(id)}`, {
          method: 'PATCH',
          token,
          headers: { Prefer: 'return=representation' },
          body: patch,
        });
        if (!Array.isArray(res) || res.length === 0) {
          return reply.code(404).send({
            error: 'base_not_found',
            message: `Base não encontrada: ${id}`,
          });
        }
        return { base: fromBaseRow(res[0]), synced: true };
      } catch (err) {
        if (supabaseSvc.isMissingTableError(err)) {
          return reply.code(200).send({ base: null, synced: false, migrationRequired: true });
        }
        return reply.code(err.statusCode || 502).send({
          error: 'base_update_failed',
          message: err.message || 'Falha ao atualizar base.',
        });
      }
    }
  );

  // DELETE /api/v1/bases/:id — remove apenas 1 base pelo id
  app.delete('/api/v1/bases/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    const id = String(request.params.id || '').trim();
    try {
      await supabaseSvc.request(`/rest/v1/bases?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        token: request.auth.token,
      });
      return reply.code(204).send();
    } catch (err) {
      if (supabaseSvc.isMissingTableError(err)) {
        return reply.code(200).send({ synced: false, migrationRequired: true });
      }
      return reply.code(err.statusCode || 502).send({
        error: 'base_delete_failed',
        message: err.message || 'Falha ao excluir base.',
      });
    }
  });

  // PUT /api/v1/bases — sincronização em lote (por segurança, só exclui ausentes com replaceAll: true)
  app.put(
    '/api/v1/bases',
    {
      preHandler: [requireAuth],
      schema: {
        body: {
          type: 'object',
          required: ['bases'],
          properties: {
            bases: { type: 'array' },
            replaceAll: { type: 'boolean' },
          },
        },
      },
    },
    async (request, reply) => {
      const token = request.auth.token;
      const replaceAll = request.body.replaceAll === true;
      const incoming = (request.body.bases || [])
        .filter((b) => b && typeof b === 'object' && b.id && b.nome)
        .map(toBaseRow);

      try {
        if (incoming.length > 0) {
          await supabaseSvc.request('/rest/v1/bases?on_conflict=id', {
            method: 'POST',
            token,
            headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
            body: incoming,
          });
        }

        if (replaceAll) {
          const existingRows = await supabaseSvc.request('/rest/v1/bases?select=id', {
            method: 'GET',
            token,
          });
          const existingIds = new Set(Array.isArray(existingRows) ? existingRows.map((r) => r.id) : []);
          const nextIds = new Set(incoming.map((b) => b.id));
          const removedIds = [...existingIds].filter((id) => !nextIds.has(id));
          for (const id of removedIds) {
            await supabaseSvc.request(`/rest/v1/bases?id=eq.${encodeURIComponent(id)}`, {
              method: 'DELETE',
              token,
            });
          }
        }

        const latestRows = await supabaseSvc.request('/rest/v1/bases?select=*&order=created_at.asc', {
          method: 'GET',
          token,
        });
        return {
          bases: Array.isArray(latestRows) ? latestRows.map(fromBaseRow) : incoming.map(fromBaseRow),
          synced: true,
        };
      } catch (err) {
        if (supabaseSvc.isMissingTableError(err)) {
          return reply.code(200).send({
            bases: incoming.map(fromBaseRow),
            synced: false,
            migrationRequired: true,
          });
        }
        return reply.code(err.statusCode || 502).send({
          error: 'bases_sync_failed',
          message: err.message || 'Falha ao sincronizar bases na nuvem.',
        });
      }
    }
  );
}

module.exports = {
  fromBaseRow,
  toBaseRow,
  nextBaseCodigo,
  registerBasesRoutes,
};
