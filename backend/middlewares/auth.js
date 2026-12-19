/* ============================================================
   BACKEND/MIDDLEWARES/AUTH.JS — Autenticação JWT e RBAC
   ------------------------------------------------------------
   Valida o Bearer JWT do Supabase Auth em cada rota protegida
   e fornece guardas de perfil (super_admin, brand_admin, operador).
   ============================================================ */

/**
 * Cria o hook preHandler que exige sessão autenticada e ativa.
 * Popula request.auth = { token, user: { id, email, nome, role, roleLabel } }.
 */
function createAuthMiddleware(supabaseSvc) {
  return async function requireAuth(request, reply) {
    const authHeader = String(request.headers.authorization || '');
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match || !match[1]) {
      return reply.code(401).send({
        error: 'unauthorized',
        message: 'Token de autenticação ausente.',
      });
    }

    const token = match[1].trim();
    const user = await supabaseSvc.verifyUserToken(token);
    if (!user) {
      return reply.code(401).send({
        error: 'invalid_token',
        message: 'Sessão inválida ou expirada. Faça login novamente.',
      });
    }

    if (user.role === 'inativo') {
      return reply.code(403).send({
        error: 'user_inactive',
        message: 'Seu acesso está inativo. Contate o administrador.',
      });
    }

    request.auth = { token, user };
  };
}

/**
 * Cria um hook preHandler que restringe a rota aos perfis informados.
 * @param {Array<string>} allowedRoles - Ex.: ['super_admin', 'brand_admin']
 */
function requireRoles(allowedRoles) {
  const allowed = new Set(allowedRoles);
  return async function checkRole(request, reply) {
    const role = request.auth && request.auth.user && request.auth.user.role;
    if (!role || !allowed.has(role)) {
      return reply.code(403).send({
        error: 'forbidden',
        message: 'Seu perfil não possui permissão para realizar esta operação.',
      });
    }
  };
}

module.exports = {
  createAuthMiddleware,
  requireRoles,
};
