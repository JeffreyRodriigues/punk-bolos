/* ============================================================
   BACKEND/MODULES/ACCESSLOGS.JS — Auditoria de Acessos
   ------------------------------------------------------------
   Registra login, acesso de sessão e logout com horário oficial
   do servidor PostgreSQL e identificação limpa do dispositivo.
   ============================================================ */

/** Converte User-Agent em rótulo legível sem dados sensíveis (ex.: "Desktop - Chrome"). */
function parseDeviceLabel(userAgent) {
  const ua = String(userAgent || '');
  if (!ua) return 'Navegador';

  let device = 'Desktop';
  if (/iPhone/i.test(ua)) device = 'iPhone';
  else if (/iPad/i.test(ua)) device = 'iPad';
  else if (/Android/i.test(ua) && /Mobile/i.test(ua)) device = 'Android';
  else if (/Android/i.test(ua)) device = 'Tablet Android';
  else if (/Mobile/i.test(ua)) device = 'Celular';

  let browser = 'Navegador';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  return `${device} - ${browser}`;
}

function registerAccessLogRoutes(app, { requireAuth, supabaseSvc }) {
  app.post(
    '/api/v1/access-logs',
    {
      preHandler: [requireAuth],
      schema: {
        body: {
          type: 'object',
          required: ['evento'],
          properties: {
            evento: { type: 'string', enum: ['login', 'acesso', 'logout'] },
          },
        },
      },
    },
    async (request, reply) => {
      const { user, token } = request.auth;
      const evento = request.body.evento;
      const dispositivo = parseDeviceLabel(request.headers['user-agent']);

      try {
        const rows = await supabaseSvc.request('/rest/v1/access_logs', {
          method: 'POST',
          token,
          headers: { Prefer: 'return=representation' },
          body: {
            user_id: user.id,
            email: user.email,
            nome: user.nome,
            role: user.role,
            evento,
            dispositivo,
          },
        });
        const created = Array.isArray(rows) ? rows[0] : rows;
        return reply.code(201).send({
          log: created || {
            user_id: user.id,
            email: user.email,
            nome: user.nome,
            role: user.role,
            evento,
            dispositivo,
            created_at: new Date().toISOString(),
          },
          synced: true,
        });
      } catch (err) {
        if (supabaseSvc.isMissingTableError(err)) {
          return reply.code(200).send({
            log: null,
            synced: false,
            migrationRequired: true,
          });
        }
        return reply.code(err.statusCode || 502).send({
          error: 'access_log_insert_failed',
          message: err.message || 'Falha ao registrar acesso.',
        });
      }
    }
  );

  app.get('/api/v1/access-logs', { preHandler: [requireAuth] }, async (request, reply) => {
    const query = request.query || {};
    const limitNum = Math.max(1, Math.min(200, Number(query.limit) || 80));
    const emailFilter = String(query.email || '').trim().toLowerCase();
    const eventoFilter = String(query.evento || '').trim().toLowerCase();

    const params = [`select=*`, `order=created_at.desc`, `limit=${limitNum}`];
    if (eventoFilter && ['login', 'acesso', 'logout'].includes(eventoFilter)) {
      params.push(`evento=eq.${encodeURIComponent(eventoFilter)}`);
    }
    if (emailFilter) {
      params.push(`email=ilike.*${encodeURIComponent(emailFilter)}*`);
    }

    try {
      const rows = await supabaseSvc.request(`/rest/v1/access_logs?${params.join('&')}`, {
        method: 'GET',
        token: request.auth.token,
      });
      const logs = Array.isArray(rows) ? rows : [];

      // Mapa rápido com o último acesso de cada e-mail (para exibir na tabela de usuários)
      const lastAccessByEmail = {};
      for (const item of logs) {
        const key = String(item.email || '').toLowerCase();
        if (key && !lastAccessByEmail[key]) {
          lastAccessByEmail[key] = {
            created_at: item.created_at,
            evento: item.evento,
            dispositivo: item.dispositivo,
          };
        }
      }

      return { logs, lastAccessByEmail, synced: true };
    } catch (err) {
      if (supabaseSvc.isMissingTableError(err)) {
        return { logs: [], lastAccessByEmail: {}, synced: false, migrationRequired: true };
      }
      return reply.code(err.statusCode || 502).send({
        error: 'access_log_fetch_failed',
        message: err.message || 'Falha ao consultar histórico de acessos.',
      });
    }
  });
}

module.exports = {
  parseDeviceLabel,
  registerAccessLogRoutes,
};
