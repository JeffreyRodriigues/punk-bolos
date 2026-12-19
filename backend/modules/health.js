/* ============================================================
   BACKEND/MODULES/HEALTH.JS — Saúde e Metadados do Servidor
   ============================================================ */

function registerHealthRoutes(app, { getEnv }) {
  app.get('/api/v1/health', async () => {
    const env = getEnv();
    return {
      status: 'ok',
      version: env.version,
      supabaseConfigured: env.supabaseConfigured,
      aiConfigured: Boolean(env.geminiApiKey),
      timestamp: new Date().toISOString(),
    };
  });
}

module.exports = { registerHealthRoutes };
