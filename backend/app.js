/* ============================================================
   BACKEND/APP.JS — Instância Fastify (API REST + Estático SSR)
   ------------------------------------------------------------
   Constrói o servidor Fastify com injeção de dependências para
   testes integrados ultrarrápidos (app.inject) e produção no
   Render / Docker.
   ============================================================ */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const Fastify = require('fastify');

const envConfig = require('./config/env.js');
const { createSupabaseService } = require('./services/supabaseClient.js');
const { createAuthMiddleware } = require('./middlewares/auth.js');
const { injectBrandIntoHtml } = require('../lib/brandHtmlInjector.js');

const { registerHealthRoutes } = require('./modules/health.js');
const { registerMeRoutes } = require('./modules/me.js');
const { registerBasesRoutes } = require('./modules/bases.js');
const { registerFinanceRoutes } = require('./modules/finance.js');
const { registerAccessLogRoutes } = require('./modules/accessLogs.js');
const { registerAiRoutes } = require('./modules/ai.js');
const { registerOrderRoutes } = require('./modules/orders.js');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

const TEXT_TYPES = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.txt', '.md']);

/** Segmentos internos que nunca podem ser expostos como arquivos estáticos. */
const BLOCKED_PREFIXES = [
  '/backend/',
  '/lib/',
  '/node_modules/',
  '/supabase/',
  '/test/',
  '/tools/',
  '/.git/',
];

const BLOCKED_FILES = new Set([
  '/.env',
  '/.env.local',
  '/.env.example',
  '/package.json',
  '/package-lock.json',
  '/server.js',
  '/dockerfile',
  '/docker-compose.yml',
  '/agents.md',
  '/start-local.bat',
]);

function isBlockedStaticPath(urlPath) {
  const lower = String(urlPath || '').toLowerCase();
  if (lower.includes('/.') && !lower.startsWith('/.well-known/')) return true;
  if (BLOCKED_FILES.has(lower)) return true;
  return BLOCKED_PREFIXES.some((prefix) => lower.startsWith(prefix) || lower === prefix.slice(0, -1));
}

function pickEncoding(req) {
  const accept = String(req.headers['accept-encoding'] || '').toLowerCase();
  if (accept.includes('br')) return 'br';
  if (accept.includes('gzip')) return 'gzip';
  return null;
}

function compressBuffer(buf, encoding) {
  return new Promise((resolve, reject) => {
    if (encoding === 'br') {
      zlib.brotliCompress(
        buf,
        { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } },
        (err, out) => (err ? reject(err) : resolve(out))
      );
      return;
    }
    zlib.gzip(buf, { level: 6 }, (err, out) => (err ? reject(err) : resolve(out)));
  });
}

/**
 * Constrói e configura a aplicação Fastify.
 * @param {Object} [options] - Dependências opcionais para testes.
 */
function buildApp(options = {}) {
  const getEnv = options.getEnv || envConfig.getEnv;
  const buildConfigModule = options.buildConfigModule || envConfig.buildConfigModule;
  const supabaseSvc = options.supabaseSvc || createSupabaseService();
  const rootDir = options.rootDir || envConfig.ROOT;
  const requireAuth = createAuthMiddleware(supabaseSvc);

  const app = Fastify({
    logger: Boolean(options.logger),
    bodyLimit: 12 * 1024 * 1024, // 12MB para fotos de cupons fiscais
    routerOptions: { ignoreTrailingSlash: true },
    rewriteUrl: (req) => String(req.url || '/').replace(/^\/{2,}/, '/'),
  });

  // Cache em memória de buffers estáticos e HTML SSR já comprimidos (evita re-comprimir a cada hit)
  const MAX_RESPONSE_CACHE = 80;
  const responseCache = new Map();
  let htmlCacheEpoch = 0;

  function cacheSet(key, val) {
    if (responseCache.size >= MAX_RESPONSE_CACHE) {
      const oldestKey = responseCache.keys().next().value;
      responseCache.delete(oldestKey);
    }
    responseCache.set(key, val);
  }

  // 1. Rotas da API REST v1
  registerHealthRoutes(app, { getEnv });
  registerMeRoutes(app, { requireAuth, getEnv, supabaseSvc });
  registerBasesRoutes(app, { requireAuth, supabaseSvc });
  registerFinanceRoutes(app, { requireAuth, supabaseSvc });
  registerAccessLogRoutes(app, { requireAuth, supabaseSvc });
  registerAiRoutes(app, {
    requireAuth,
    getEnv,
    geminiCaller: options.geminiCaller,
  });
  registerOrderRoutes(app, { requireAuth, supabaseSvc });

  // 2. Invalidação imediata do cache SSR da brand após salvar Configurações
  app.post('/api/brand-cache/invalidate', async (_request, reply) => {
    htmlCacheEpoch += 1;
    responseCache.clear();
    supabaseSvc.invalidateBrandCache();
    return reply.code(204).header('Cache-Control', 'no-store').send();
  });

  // 3. Módulo dinâmico /js/config.js (injeta SUPABASE_URL e SUPABASE_ANON_KEY do ambiente)
  app.get('/js/config.js', async (request, reply) => {
    const body = buildConfigModule();
    const etag = `"${Buffer.byteLength(body).toString(16)}"`;
    reply
      .header('Content-Type', 'text/javascript; charset=utf-8')
      .header('Cache-Control', 'no-cache')
      .header('ETag', etag);
    if (request.headers['if-none-match'] === etag) {
      return reply.code(304).send();
    }
    return reply.code(200).send(body);
  });

  // 4. Fallback para arquivos estáticos + Injeção SSR de White Label no HTML
  app.setNotFoundHandler(async (request, reply) => {
    const rawUrl = request.raw.url || '/';
    let urlPath;
    try {
      urlPath = decodeURIComponent(rawUrl.split('?')[0]);
    } catch {
      urlPath = rawUrl.split('?')[0];
    }

    // Rotas /api/* inexistentes retornam JSON 404 padronizado
    if (urlPath.startsWith('/api/')) {
      return reply.code(404).send({
        error: 'not_found',
        message: `Endpoint não encontrado: ${request.method} ${urlPath}`,
      });
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return reply.code(405).type('text/plain; charset=utf-8').send('Method Not Allowed');
    }

    if (urlPath === '/') {
      urlPath = '/index.html';
    }

    if (isBlockedStaticPath(urlPath)) {
      return reply.code(403).type('text/plain; charset=utf-8').send('Acesso negado');
    }

    const safeRel = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
    const filePath = path.join(rootDir, safeRel);
    if (!filePath.startsWith(rootDir)) {
      return reply.code(403).type('text/plain; charset=utf-8').send('Acesso negado');
    }

    let stat;
    try {
      stat = await fs.promises.stat(filePath);
    } catch {
      return reply.code(404).type('text/plain; charset=utf-8').send(`Not Found: ${urlPath}`);
    }
    if (!stat.isFile()) {
      return reply.code(404).type('text/plain; charset=utf-8').send(`Not Found: ${urlPath}`);
    }

    const env = getEnv();
    const ext = path.extname(filePath).toLowerCase();
    const isHtml = ext === '.html';
    const isJs = ext === '.js' || ext === '.mjs';
    const hasVersionQuery = /[?&]v=/.test(rawUrl);
    const cacheControl = isHtml
      ? 'no-store'
      : (hasVersionQuery && env.isProd
          ? 'public, max-age=31536000, immutable'
          : (isJs
              ? 'no-cache'
              : (env.isProd ? 'public, max-age=300, stale-while-revalidate=86400' : 'no-cache')));

    reply
      .header('Content-Type', MIME[ext] || 'application/octet-stream')
      .header('Cache-Control', cacheControl);

    // ETag para módulos e assets sem ?v=
    if (!isHtml && !hasVersionQuery) {
      const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
      reply.header('ETag', etag);
      if (request.headers['if-none-match'] === etag) {
        return reply.code(304).send();
      }
    }

    // HTML recebe injeção SSR da brand com cache em memória já comprimido
    if (isHtml) {
      const encoding = pickEncoding(request);
      let brandRow = null;
      try {
        brandRow = await supabaseSvc.getCachedPublicBrand();
      } catch {
        brandRow = null;
      }
      const brandStamp = brandRow
        ? `${brandRow.updated_at || ''}:${(brandRow.identidade && brandRow.identidade.nome) || ''}:${Boolean(brandRow.identidade && brandRow.identidade.lojaPausada)}`
        : 'none';
      const cacheKey = `html:${filePath}:${stat.mtimeMs}:${htmlCacheEpoch}:${brandStamp}:${encoding || 'raw'}`;
      let payload = responseCache.get(cacheKey);

      if (!payload) {
        const rawHtml = await fs.promises.readFile(filePath, 'utf8');
        let finalHtml = rawHtml;
        try {
          finalHtml = injectBrandIntoHtml(rawHtml, brandRow, path.basename(filePath));
        } catch {
          finalHtml = rawHtml;
        }
        const buf = Buffer.from(finalHtml, 'utf8');
        payload = encoding ? await compressBuffer(buf, encoding) : buf;
        cacheSet(cacheKey, payload);
      }

      if (encoding) {
        reply.header('Content-Encoding', encoding).header('Vary', 'Accept-Encoding');
      }
      return reply.code(200).send(payload);
    }

    // Demais arquivos estáticos de texto (com cache em memória já comprimido)
    if (TEXT_TYPES.has(ext)) {
      const encoding = pickEncoding(request);
      const cacheKey = `txt:${filePath}:${stat.mtimeMs}:${encoding || 'raw'}`;
      let payload = responseCache.get(cacheKey);
      if (!payload) {
        const buf = await fs.promises.readFile(filePath);
        payload = encoding ? await compressBuffer(buf, encoding) : buf;
        cacheSet(cacheKey, payload);
      }
      if (encoding) {
        reply.header('Content-Encoding', encoding).header('Vary', 'Accept-Encoding');
      }
      return reply.code(200).send(payload);
    }

    return reply.code(200).send(fs.createReadStream(filePath));
  });

  // Expor supabaseSvc na instância para aquecimento no startup
  app.decorate('supabaseSvc', supabaseSvc);
  return app;
}

module.exports = {
  buildApp,
  isBlockedStaticPath,
};
