/* ============================================================
   BACKEND/MODULES/ME.JS — Identidade da Sessão Autenticada
   ============================================================ */

function registerMeRoutes(app, { requireAuth, getEnv }) {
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
}

module.exports = { registerMeRoutes };
