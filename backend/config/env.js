/* ============================================================
   BACKEND/CONFIG/ENV.JS — Variáveis de Ambiente do Servidor
   ------------------------------------------------------------
   Carrega .env local (sem dependências externas) e centraliza
   a leitura de credenciais Supabase, porta e chave da IA.
   ============================================================ */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');

let envLoaded = false;

/** Carrega o arquivo .env da raiz (apenas uma vez, sem sobrescrever env vars reais). */
function loadEnvFile() {
  if (envLoaded) return;
  envLoaded = true;
  try {
    const txt = fs.readFileSync(path.join(ROOT, '.env'), 'utf8');
    for (const line of txt.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !(m[1] in process.env)) {
        process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
      }
    }
  } catch {
    // sem .env = usa variáveis do ambiente (Render / Docker)
  }
}

function extractConfigFallback(raw, key) {
  const m = raw.match(new RegExp(`${key}\\s*:\\s*['"]([^'"]*)['"]`));
  return m ? m[1] : '';
}

/** Retorna as credenciais do Supabase (env vars com fallback em js/config.js). */
function getSupabaseCredentials() {
  loadEnvFile();
  let raw = '';
  try {
    raw = fs.readFileSync(path.join(ROOT, 'js', 'config.js'), 'utf8');
  } catch {
    // arquivo ausente: valores vêm apenas do ambiente
  }
  const url = String(process.env.SUPABASE_URL || extractConfigFallback(raw, 'supabaseUrl') || '')
    .trim()
    .replace(/\/+$/, '');
  const anon = String(process.env.SUPABASE_ANON_KEY || extractConfigFallback(raw, 'supabaseAnonKey') || '').trim();
  const configured = Boolean(
    url && anon && !url.includes('SEU-PROJETO') && !anon.includes('SUA-ANON-KEY')
  );
  return { url, anon, configured };
}

/** Retorna objeto consolidado de ambiente do backend. */
function getEnv() {
  loadEnvFile();
  const sb = getSupabaseCredentials();
  let pkgVersion = '1.0.0';
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    if (pkg && pkg.version) pkgVersion = pkg.version;
  } catch {
    // ignora
  }
  return {
    root: ROOT,
    port: Number(process.env.PORT) || 3000,
    isProd: Boolean(process.env.RENDER) || process.env.NODE_ENV === 'production',
    supabaseUrl: sb.url,
    supabaseAnonKey: sb.anon,
    supabaseConfigured: sb.configured,
    geminiApiKey: String(process.env.GEMINI_API_KEY || '').trim(),
    version: pkgVersion,
  };
}

/** Monta o módulo ES6 /js/config.js entregue ao navegador. */
function buildConfigModule() {
  const { url, anon } = getSupabaseCredentials();
  const safeUrl = url.replace(/'/g, "\\'");
  const safeAnon = anon.replace(/'/g, "\\'");
  return `/* Gerado pelo servidor a partir de variáveis de ambiente. */\nexport const CONFIG = { supabaseUrl: '${safeUrl}', supabaseAnonKey: '${safeAnon}' };\n`;
}

module.exports = {
  ROOT,
  loadEnvFile,
  getSupabaseCredentials,
  getEnv,
  buildConfigModule,
};
