/* ============================================================
   SERVER.JS — Servidor estático local (Node puro, sem dependências)
   ------------------------------------------------------------
   Alternativa robusta ao "npx serve" (evita Internal Server
   Error/travas e problemas de cache). Para rodar:

     node server.js

   Acesse: http://localhost:3000
   ============================================================ */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { injectBrandIntoHtml } = require('./lib/brandHtmlInjector.js');

const ROOT = __dirname;
const PORT = process.env.PORT || 3000;

/* ============================================================
   Variáveis de ambiente (segurança)
   ------------------------------------------------------------
   O arquivo js/config.js fica SEM chave (placeholder). Os valores
   reais vêm de variáveis de ambiente:
   - Local: arquivo .env (na raiz, ignorado pelo git) ou o próprio
     terminal.
   - Produção (Render): painel → seu serviço → Environment → New
     variable (SUPABASE_URL e SUPABASE_ANON_KEY).

   O server.js injeta esses valores ao servir /js/config.js para o
   navegador. A anon key do Supabase é "pública" por design (proteção
   feita pelo RLS do banco), mas não fica mais no código versionado.
   ============================================================ */

/** Carrega o arquivo .env da raiz (sem depender de bibliotecas). */
function loadEnv() {
  try {
    const txt = fs.readFileSync(path.join(ROOT, '.env'), 'utf8');
    for (const line of txt.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !(m[1] in process.env)) {
        process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
      }
    }
  } catch {
    // sem .env = usa apenas variáveis do ambiente (ex.: Render)
  }
}
loadEnv();

/**
 * Lê um valor do arquivo js/config.js (fallback quando não há env var).
 * @param {string} raw - Conteúdo do arquivo.
 * @param {string} key - Nome do campo (ex.: "supabaseUrl").
 * @returns {string} Valor encontrado (ou "").
 */
function extractConfig(raw, key) {
  const m = raw.match(new RegExp(`${key}\\s*:\\s*['"]([^'"]*)['"]`));
  return m ? m[1] : '';
}

/**
 * Lê as credenciais do Supabase (env vars com fallback em js/config.js).
 * @returns {{ url: string, anon: string }}
 */
function getSupabaseCredentials() {
  let raw = '';
  try {
    raw = fs.readFileSync(path.join(ROOT, 'js', 'config.js'), 'utf8');
  } catch {
    // arquivo ausente: valores vêm só de env
  }
  const url = String(process.env.SUPABASE_URL || extractConfig(raw, 'supabaseUrl') || '').trim().replace(/\/+$/, '');
  const anon = String(process.env.SUPABASE_ANON_KEY || extractConfig(raw, 'supabaseAnonKey') || '').trim();
  return { url, anon };
}

/**
 * Monta o módulo CONFIG que será entregue ao navegador.
 * Usa variáveis de ambiente; sem elas, cai no valor do config.js.
 * @returns {string} Código do módulo config.js.
 */
function buildConfigModule() {
  const { url, anon } = getSupabaseCredentials();
  const safeUrl = url.replace(/'/g, "\\'");
  const safeAnon = anon.replace(/'/g, "\\'");
  return `/* Gerado pelo servidor a partir de variáveis de ambiente. */\nexport const CONFIG = { supabaseUrl: '${safeUrl}', supabaseAnonKey: '${safeAnon}' };\n`;
}

/* ---------- Cache SSR de White Label (vw_brand_public) ---------- */

const BRAND_CACHE_TTL_MS = 60 * 1000;
const BRAND_FETCH_TIMEOUT_MS = 2000;
const brandCache = {
  data: null,
  fetchedAt: 0,
  inflight: null,
};

/** Consulta vw_brand_public no Supabase da instância com timeout curto. */
function fetchPublicBrandFromSupabase() {
  const { url, anon } = getSupabaseCredentials();
  if (!url || !anon || url.includes('SEU-PROJETO') || anon.includes('SUA-ANON-KEY')) {
    return Promise.resolve(null);
  }

  let parsed;
  try {
    parsed = new URL(`${url}/rest/v1/vw_brand_public?id=eq.default&select=*`);
  } catch {
    return Promise.resolve(null);
  }

  const client = parsed.protocol === 'http:' ? http : https;
  return new Promise((resolve) => {
    const req = client.request(
      parsed,
      {
        method: 'GET',
        headers: {
          apikey: anon,
          Authorization: `Bearer ${anon}`,
          Accept: 'application/json',
        },
        timeout: BRAND_FETCH_TIMEOUT_MS,
      },
      (res) => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          return resolve(null);
        }
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { raw += chunk; });
        res.on('end', () => {
          try {
            const json = JSON.parse(raw);
            const row = Array.isArray(json) ? json[0] : json;
            resolve(row && typeof row === 'object' ? row : null);
          } catch {
            resolve(null);
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
    req.on('error', () => resolve(null));
    req.end();
  });
}

/** Dispara atualização deduplicada do cache em memória. */
function refreshBrandCache() {
  if (brandCache.inflight) return brandCache.inflight;
  brandCache.inflight = fetchPublicBrandFromSupabase()
    .then((row) => {
      if (row) {
        brandCache.data = row;
      }
      brandCache.fetchedAt = Date.now();
      return brandCache.data;
    })
    .finally(() => {
      brandCache.inflight = null;
    });
  return brandCache.inflight;
}

/**
 * Obtém a configuração pública da brand com stale-while-revalidate:
 * - Cache quente: retorna em 0ms.
 * - Cache expirado com dado prévio: retorna em 0ms e revalida em segundo plano.
 * - Primeiro acesso (cold start): aguarda a busca (máx. 2s) para evitar flash.
 */
async function getCachedPublicBrand() {
  const now = Date.now();
  const isFresh = brandCache.fetchedAt > 0 && (now - brandCache.fetchedAt) < BRAND_CACHE_TTL_MS;
  if (isFresh) return brandCache.data;
  if (brandCache.data) {
    refreshBrandCache().catch(() => {});
    return brandCache.data;
  }
  return refreshBrandCache();
}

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

/**
 * Cache inteligente para performance:
 * - HTML: sem cache (sempre a versão mais recente).
 * - Arquivos com ?v=NN (script/link no HTML): cache imutável por
 *   1 ano em PRODUÇÃO — o cache-busting garante que mudanças reais
 *   sejam baixadas. Em AMBIENTE LOCAL, não usa cache (toda edição
 *   aparece ao recarregar, sem depender de número de versão).
 * - Arquivos SEM ?v=NN (módulos ES6 importados por outro .js): sempre
 *   revalidam via ETag (304 quando não mudaram) — assim o navegador
 *   nunca fica preso a uma versão antiga após uma atualização.
 * O cache imutável é essencial no plano Free do Render, que "dorme"
 * após 15 min sem acesso.
 */

// Produção = Render (define a variável de ambiente RENDER) ou NODE_ENV.
const IS_PROD = Boolean(process.env.RENDER) || process.env.NODE_ENV === 'production';

const CACHE_HTML = 'no-store';
const CACHE_VERSIONED = IS_PROD ? 'public, max-age=31536000, immutable' : 'no-cache';
const CACHE_MODULE = 'no-cache';

/** Extensões de texto (candidatas a compressão). */
const TEXT_TYPES = new Set([
  '.html', '.css', '.js', '.mjs', '.json', '.svg', '.txt', '.md',
]);

/** Escolhe a codificação de compressão aceita pelo cliente (ou null). */
function pickEncoding(req) {
  const accept = (req.headers['accept-encoding'] || '').toLowerCase();
  if (accept.includes('br')) return 'br';
  if (accept.includes('gzip')) return 'gzip';
  return null;
}

const server = http.createServer((req, res) => {
  const rawUrl = req.url || '';
  const hasVersionQuery = /[?&]v=/.test(rawUrl);

  let urlPath;
  try {
    urlPath = decodeURIComponent(rawUrl.split('?')[0]);
  } catch {
    urlPath = rawUrl;
  }
  if (urlPath === '/') {
    urlPath = '/index.html';
  }

  // Invalida o cache SSR da brand imediatamente após salvar Configurações
  if (urlPath === '/api/brand-cache/invalidate' && req.method === 'POST') {
    brandCache.fetchedAt = 0;
    refreshBrandCache().catch(() => {});
    res.writeHead(204, { 'Cache-Control': 'no-store' });
    return res.end();
  }

  // /js/config.js é gerado dinamicamente a partir das variáveis de ambiente
  if (urlPath === '/js/config.js') {
    const body = buildConfigModule();
    const headers = {
      'Content-Type': 'text/javascript; charset=utf-8',
      // Sempre revalida: reflete mudanças de variável sem depender de ?v=
      'Cache-Control': 'no-cache',
    };
    if (req.headers['if-none-match'] === undefined && body.length > 0) {
      // (sem ETag fixo; o navegador sempre baixa — arquivo minúsculo)
    }
    const etag = `"${Buffer.byteLength(body).toString(16)}"`;
    headers['ETag'] = etag;
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers);
      return res.end();
    }
    res.writeHead(200, headers);
    return res.end(body);
  }

  // Evita sair da pasta do projeto (path traversal)
  const filePath = path.join(ROOT, path.normalize(urlPath).replace(/^(\.\.[/\\])+/, ''));
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Acesso negado');
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found: ' + urlPath);
    }

    const ext = path.extname(filePath).toLowerCase();
    const isHtml = ext === '.html';
    let cacheControl = isHtml ? CACHE_HTML : (hasVersionQuery ? CACHE_VERSIONED : CACHE_MODULE);
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': cacheControl,
    };

    // ETag permite revalidar módulos sem ?v (retorno 304, sem rebaixar)
    if (!isHtml && !hasVersionQuery) {
      const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
      headers['ETag'] = etag;
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, headers);
        return res.end();
      }
    }

    // HTML recebe injeção SSR da brand (identidade, tema e bootstrap) antes da primeira pintura
    if (isHtml) {
      fs.readFile(filePath, 'utf8', async (readErr, rawHtml) => {
        if (readErr) {
          res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
          return res.end('Erro interno ao ler pagina.');
        }
        let finalHtml = rawHtml;
        try {
          const brandRow = await getCachedPublicBrand();
          finalHtml = injectBrandIntoHtml(rawHtml, brandRow, path.basename(filePath));
        } catch {
          finalHtml = rawHtml;
        }
        const buf = Buffer.from(finalHtml, 'utf8');
        const encoding = pickEncoding(req);
        if (encoding) {
          headers['Content-Encoding'] = encoding;
          headers['Vary'] = 'Accept-Encoding';
          const compressFn = encoding === 'br' ? zlib.brotliCompress : zlib.gzip;
          return compressFn(buf, (zErr, zipped) => {
            if (zErr) {
              delete headers['Content-Encoding'];
              res.writeHead(200, headers);
              return res.end(buf);
            }
            res.writeHead(200, headers);
            return res.end(zipped);
          });
        }
        res.writeHead(200, headers);
        return res.end(buf);
      });
      return;
    }

    // Compressão gzip/brotli para arquivos de texto
    const encoding = TEXT_TYPES.has(ext) ? pickEncoding(req) : null;
    if (encoding) {
      headers['Content-Encoding'] = encoding;
      headers['Vary'] = 'Accept-Encoding';
      res.writeHead(200, headers);
      const compress = encoding === 'br' ? zlib.createBrotliCompress() : zlib.createGzip();
      return fs.createReadStream(filePath).pipe(compress).pipe(res);
    }

    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}`);
  refreshBrandCache().catch(() => {});
});
