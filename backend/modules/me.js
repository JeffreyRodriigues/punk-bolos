/* ============================================================
   BACKEND/MODULES/ME.JS — Identidade e Bootstrap Consolidado
   ------------------------------------------------------------
   - GET /api/v1/me: dados do usuário autenticado
   - GET /api/v1/bootstrap: consolida me + bases + financial_settings
     em 1 única requisição HTTP (corta roundtrips na inicialização)
   ============================================================ */

const { fromBaseRow } = require('./bases.js');

function registerMeRoutes(app, { requireAuth, getEnv, supabaseSvc }) {
  app.get('/api/v1/me', { preHandler: [requireAuth] }, async (request) => {
    const env = getEnv();
    const { user } = request.auth;
    return {
      id: user.id,
      email: user.email,
      nome: user.nome,
      role: user.role,
      roleLabel: user.roleLabel,
      aiConfigured: Boolean(env.geminiApiKey),
      serverTime: new Date().toISOString(),
    };
  });

  app.get('/api/v1/bootstrap', { preHandler: [requireAuth] }, async (request) => {
    const env = getEnv();
    const { user, token } = request.auth;

    const me = {
      id: user.id,
      email: user.email,
      nome: user.nome,
      role: user.role,
      roleLabel: user.roleLabel,
      aiConfigured: Boolean(env.geminiApiKey),
      serverTime: new Date().toISOString(),
    };

    const [basesResult, finResult] = await Promise.all([
      supabaseSvc
        .request('/rest/v1/bases?select=*&order=created_at.asc', { method: 'GET', token })
        .then((rows) => ({ bases: Array.isArray(rows) ? rows.map(fromBaseRow) : [], synced: true }))
        .catch((err) => ({ bases: [], synced: false, migrationRequired: supabaseSvc.isMissingTableError(err) })),
      supabaseSvc
        .request('/rest/v1/financial_settings?id=eq.default&select=*', { method: 'GET', token })
        .then((rows) => {
          const row = Array.isArray(rows) && rows[0] ? rows[0] : null;
          return {
            settings: row && row.settings && Object.keys(row.settings).length > 0 ? row.settings : null,
            synced: true,
          };
        })
        .catch((err) => ({ settings: null, synced: false, migrationRequired: supabaseSvc.isMissingTableError(err) })),
    ]);

    return {
      me,
      bases: basesResult.bases,
      basesSynced: basesResult.synced,
      financial: finResult.settings,
      financialSynced: finResult.synced,
    };
  });
}

module.exports = { registerMeRoutes };
