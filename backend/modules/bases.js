/* ============================================================
   BACKEND/MODULES/BASES.JS — Sub-receitas (PBA) no Supabase
   ------------------------------------------------------------
   Sincroniza a lista de bases na nuvem via PostgreSQL/Supabase,
   eliminando a dependência exclusiva de LocalStorage.
   ============================================================ */

function fromBaseRow(row) {
  return {
    id: String(row.id || ''),
    codigo: String(row.codigo || '').trim(),
    nome: String(row.nome || '').trim(),
    descricao: String(row.descricao || '').trim(),
    rendimento: Number(row.rendimento) || 0,
    rendimentoUnidade: String(row.rendimento_unidade || 'un').trim(),
    estoqueAtual: Number(row.estoque_atual) || 0,
    estoqueMinimo: row.estoque_minimo != null && row.estoque_minimo !== '' ? Number(row.estoque_minimo) : null,
    componentes: Array.isArray(row.componentes)
      ? row.componentes.map((c) => ({
          insumoId: String((c && c.insumoId) || ''),
          quantidade: Number(c && c.quantidade) || 0,
        }))
      : [],
  };
}

function toBaseRow(base) {
  return {
    id: String(base.id || '').trim(),
    codigo: String(base.codigo || '').trim(),
    nome: String(base.nome || '').trim(),
    descricao: String(base.descricao || '').trim(),
    rendimento: Number(base.rendimento) || 0,
    rendimento_unidade: String(base.rendimentoUnidade || 'un').trim(),
    estoque_atual: Number(base.estoqueAtual) || 0,
    estoque_minimo: base.estoqueMinimo != null && base.estoqueMinimo !== '' ? Number(base.estoqueMinimo) : null,
    componentes: Array.isArray(base.componentes)
      ? base.componentes.map((c) => ({
          insumoId: String((c && c.insumoId) || ''),
          quantidade: Number(c && c.quantidade) || 0,
        }))
      : [],
    updated_at: new Date().toISOString(),
  };
}

function registerBasesRoutes(app, { requireAuth, supabaseSvc }) {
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
          },
        },
      },
    },
    async (request, reply) => {
      const token = request.auth.token;
      const incoming = (request.body.bases || [])
        .filter((b) => b && typeof b === 'object' && b.id && b.nome)
        .map(toBaseRow);

      try {
        const existingRows = await supabaseSvc.request('/rest/v1/bases?select=id', {
          method: 'GET',
          token,
        });
        const existingIds = new Set(Array.isArray(existingRows) ? existingRows.map((r) => r.id) : []);
        const nextIds = new Set(incoming.map((b) => b.id));

        if (incoming.length > 0) {
          await supabaseSvc.request('/rest/v1/bases?on_conflict=id', {
            method: 'POST',
            token,
            headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
            body: incoming,
          });
        }

        const removedIds = [...existingIds].filter((id) => !nextIds.has(id));
        for (const id of removedIds) {
          await supabaseSvc.request(`/rest/v1/bases?id=eq.${encodeURIComponent(id)}`, {
            method: 'DELETE',
            token,
          });
        }

        return {
          bases: incoming.map(fromBaseRow),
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
  registerBasesRoutes,
};
