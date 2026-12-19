/* ============================================================
   SERVER.JS — Ponto de Entrada do Servidor (Node.js + Fastify)
   ------------------------------------------------------------
   Sobe a API REST (/api/v1/*), o módulo dinâmico /js/config.js
   e o servidor estático com injeção SSR de White Label.

   Para rodar localmente:
     node server.js
   Acesse: http://localhost:3000
   ============================================================ */

const { getEnv } = require('./backend/config/env.js');
const { buildApp } = require('./backend/app.js');

async function start() {
  const env = getEnv();
  const app = buildApp({ logger: false });

  try {
    await app.listen({ port: env.port, host: '0.0.0.0' });
    console.log(`Servidor Fastify rodando em http://localhost:${env.port}`);
    // Pré-aquece o cache SSR da brand em segundo plano
    app.supabaseSvc.refreshBrandCache().catch(() => {});
  } catch (err) {
    console.error('Falha ao iniciar servidor:', err);
    process.exit(1);
  }
}

start();
