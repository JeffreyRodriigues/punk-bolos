/* ============================================================
   BACKEND/MODULES/FINANCE.JS — Parâmetros Financeiros na Nuvem
   ------------------------------------------------------------
   Persiste custos fixos, mão de obra, taxas de venda e meta
   mensal na tabela public.financial_settings (id = 'default').
   Escrita restrita a super_admin e brand_admin.
   ============================================================ */

const { requireRoles } = require('../middlewares/auth.js');

const ALLOWED_NUMERIC_FIELDS = [
  'aluguel',
  'energia',
  'gas',
  'agua',
  'internetSistemas',
  'manutencaoDepreciacao',
  'contadorOuMei',
  'produtosLimpeza',
  'outrosCustosFixos',
  'proLaboreMensal',
  'salarioAjudantes',
  'encargosCltPct',
  'beneficiosMensais',
  'diasTrabalhadosMes',
  'horasPorDia',
  'faturamentoAlvoMensal',
  'impostoVendaPct',
  'taxaCartaoMediaPct',
  'outrasDeducoesPct',
  'quebraInsumosPct',
  'lucroLiquidoPadraoPct',
];

function sanitizeFinancialPayload(raw = {}) {
  const clean = {};
  for (const key of ALLOWED_NUMERIC_FIELDS) {
    if (raw[key] !== undefined && raw[key] !== null && raw[key] !== '') {
      const n = Number(raw[key]);
      if (Number.isFinite(n) && n >= 0) {
        clean[key] = n;
      }
    }
  }
  if (raw.tipoContratacao === 'clt' || raw.tipoContratacao === 'fixo') {
    clean.tipoContratacao = raw.tipoContratacao;
  }
  return clean;
}

function registerFinanceRoutes(app, { requireAuth, supabaseSvc }) {
  app.get('/api/v1/finance/settings', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const rows = await supabaseSvc.request('/rest/v1/financial_settings?id=eq.default&select=*', {
        method: 'GET',
        token: request.auth.token,
      });
      const row = Array.isArray(rows) && rows[0] ? rows[0] : null;
      return {
        settings: row && row.settings && Object.keys(row.settings).length > 0 ? row.settings : null,
        updatedBy: row ? row.updated_by || '' : '',
        updatedAt: row ? row.updated_at || '' : '',
        synced: true,
      };
    } catch (err) {
      if (supabaseSvc.isMissingTableError(err)) {
        return { settings: null, synced: false, migrationRequired: true };
      }
      return reply.code(err.statusCode || 502).send({
        error: 'finance_fetch_failed',
        message: err.message || 'Falha ao carregar parâmetros financeiros.',
      });
    }
  });

  app.put(
    '/api/v1/finance/settings',
    {
      preHandler: [requireAuth, requireRoles(['super_admin', 'brand_admin'])],
      schema: {
        body: {
          type: 'object',
          required: ['settings'],
          properties: {
            settings: { type: 'object' },
          },
        },
      },
    },
    async (request, reply) => {
      const clean = sanitizeFinancialPayload(request.body.settings);
      const updatedBy = request.auth.user.email || '';
      const updatedAt = new Date().toISOString();

      try {
        const res = await supabaseSvc.request('/rest/v1/financial_settings?on_conflict=id', {
          method: 'POST',
          token: request.auth.token,
          headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
          body: {
            id: 'default',
            settings: clean,
            updated_by: updatedBy,
            updated_at: updatedAt,
          },
        });
        const saved = Array.isArray(res) && res[0] ? res[0] : null;
        return {
          settings: saved ? saved.settings : clean,
          updatedBy: saved ? saved.updated_by : updatedBy,
          updatedAt: saved ? saved.updated_at : updatedAt,
          synced: true,
        };
      } catch (err) {
        if (supabaseSvc.isMissingTableError(err)) {
          return reply.code(200).send({
            settings: clean,
            updatedBy,
            updatedAt,
            synced: false,
            migrationRequired: true,
          });
        }
        return reply.code(err.statusCode || 502).send({
          error: 'finance_save_failed',
          message: err.message || 'Falha ao salvar parâmetros financeiros.',
        });
      }
    }
  );
}

module.exports = {
  sanitizeFinancialPayload,
  registerFinanceRoutes,
};
