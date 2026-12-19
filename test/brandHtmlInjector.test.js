import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  isBakeryBrand,
  buildDynamicThemeCss,
  injectBrandIntoHtml,
} = require('../lib/brandHtmlInjector.js');

const POMEO_BRAND = {
  identidade: {
    nome: 'Pomeo Burguer',
    slogan: 'Hamburgueria Artesanal na Brasa',
    logoUrl: '',
    faviconUrl: '',
    textoBoasVindasCardapio: 'Burgers artesanais preparados na hora.',
  },
  tema: {
    presetId: 'braseiro_artesanal',
    fonte: 'dm-sans',
    raioBorda: 8,
    estiloCard: 'flat',
    modoPadrao: 'dark',
    coresClaro: {
      primary: '#c2410c',
      primaryHover: '#9a3412',
      primarySoft: '#ffedd5',
      onPrimary: '#ffffff',
      bg: '#faf8f5',
      surface: '#ffffff',
      surfaceAlt: '#f2ede6',
      text: '#1c1917',
      textMuted: '#78716c',
      border: '#e5dfd5',
    },
    coresEscuro: {
      primary: '#f59e0b',
      primaryHover: '#fbbf24',
      primarySoft: '#3b2609',
      onPrimary: '#1c1917',
      bg: '#141210',
      surface: '#1f1c19',
      surfaceAlt: '#292521',
      text: '#f5f2ed',
      textMuted: '#a8a29e',
      border: '#3a342e',
    },
  },
  categorias: [
    { id: 'cat_burger', nome: 'Burger', labelPlural: 'Burgers', ativo: true },
    { id: 'cat_combo', nome: 'Combo', labelPlural: 'Combos', ativo: true },
    { id: 'cat_porcao', nome: 'Porção', labelPlural: 'Porções', ativo: true },
  ],
  servicos_publicos: { cardapio: true, fidelidade: true },
  updated_at: '2026-12-19T12:00:00Z',
};

const SAMPLE_LOGIN_HTML = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta name="theme-color" content="#1a1a2e">
  <title>Punk Bolos — Acesso</title>
</head>
<body>
  <div class="login-brand">
    <picture>
      <source type="image/webp" srcset="logo.webp?v=2">
      <img class="login-logo" src="logo.png?v=2" alt="Logo Punk Bolos" width="180" height="160">
    </picture>
    <span class="login-brand-name">Punk Bolos</span>
  </div>
</body>
</html>`;

const SAMPLE_CARDAPIO_HTML = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta name="theme-color" content="#e91e63">
  <title>Punk Bolos — Cardápio Digital & Encomendas</title>
  <link rel="icon" type="image/png" href="logo.png">
  <meta name="description" content="Bolos artesanais na Punk Bolos!">
  <meta property="og:title" content="Punk Bolos — Cardápio Digital & Encomendas">
  <meta property="og:description" content="Bolos artesanais na Punk Bolos!">
  <meta property="og:image" content="logo.png">
  <meta name="twitter:title" content="Punk Bolos — Cardápio Digital & Encomendas">
  <meta name="twitter:description" content="Bolos artesanais na Punk Bolos!">
  <meta name="twitter:image" content="logo.png">
</head>
<body>
  <div class="menu-brand">
    <span class="menu-logo-icon">🧁</span>
    <h1 class="menu-title">Punk Bolos</h1>
  </div>
  <p class="menu-subtitle">Bolos artesanais sob encomenda e delícias de pronta entrega</p>
  <div class="menu-notice-banner"><span>Bolos Inteiros e Fatias</span></div>
  <input id="menuSearch" placeholder="🔍 Buscar bolo, fatia ou sabor...">
  <div class="menu-categories" role="group" aria-label="Categorias de produtos">
    <button type="button" class="menu-cat-btn active" data-category="todos">Todos</button>
    <button type="button" class="menu-cat-btn" data-category="Bolo Inteiro">Bolos Inteiros</button>
  </div>
  <p>Carregando delícias...</p>
  <button type="button" id="btnOptRetirada" class="delivery-opt active" data-type="Retirada">Retirar no Ateliê</button>
</body>
</html>`;

test('brandHtmlInjector: injeta identidade, cores e oculta logo da Punk Bolos na Pomeo sem logo própria', () => {
  assert.equal(isBakeryBrand(POMEO_BRAND), false);
  const out = injectBrandIntoHtml(SAMPLE_LOGIN_HTML, POMEO_BRAND, 'login.html');

  assert.match(out, /<title>Pomeo Burguer — Acesso<\/title>/);
  assert.match(out, /<meta name="theme-color" content="#141210">/);
  assert.match(out, /<span class="login-brand-name">Pomeo Burguer<\/span>/);
  assert.match(out, /data-brand-hidden-default="true"/);
  assert.match(out, /id="brandDynamicTheme"/);
  assert.match(out, /--color-primary: #c2410c;/);
  assert.match(out, /--color-primary: #f59e0b;/);
  assert.match(out, /family=DM\+Sans/);
  assert.match(out, /media="print" onload="this\.media='all'"/);
  assert.match(out, /window\.__BRAND_BOOTSTRAP__/);
});

test('brandHtmlInjector: aplica logo customizada sem ocultar picture quando logoUrl existe', () => {
  const withLogo = {
    ...POMEO_BRAND,
    identidade: {
      ...POMEO_BRAND.identidade,
      logoUrl: 'https://cdn.pomeo.com/logo.png',
    },
  };
  const out = injectBrandIntoHtml(SAMPLE_LOGIN_HTML, withLogo, 'login.html');

  assert.doesNotMatch(out, /data-brand-hidden-default="true"/);
  assert.match(out, /srcset="https:\/\/cdn\.pomeo\.com\/logo\.png"/);
  assert.match(out, /src="https:\/\/cdn\.pomeo\.com\/logo\.png"/);
  assert.match(out, /alt="Logo Pomeo Burguer"/);
});

test('brandHtmlInjector: adapta cardapio.html (OG tags, categorias, textos e icone) para hamburgueria', () => {
  const out = injectBrandIntoHtml(SAMPLE_CARDAPIO_HTML, POMEO_BRAND, 'cardapio.html');

  assert.match(out, /<title>Pomeo Burguer — Cardápio Digital &amp; Encomendas<\/title>/);
  assert.match(out, /og:title" content="Pomeo Burguer — Cardápio Digital"/);
  assert.match(out, /og:description" content="Burgers artesanais preparados na hora\."/);
  assert.match(out, /<h1 class="menu-title">Pomeo Burguer<\/h1>/);
  assert.doesNotMatch(out, /menu-logo-icon/);
  assert.match(out, /Hamburgueria Artesanal na Brasa/);
  assert.match(out, /data-category="Burger">Burgers<\/button>/);
  assert.match(out, /data-category="Combo">Combos<\/button>/);
  assert.doesNotMatch(out, /Bolo Inteiro/);
  assert.match(out, /Carregando cardápio\.\.\./);
  assert.match(out, /id="btnOptRetirada"[^>]*>Retirar no Balcão<\/button>/);

  const pausedBrand = {
    ...POMEO_BRAND,
    identidade: { ...POMEO_BRAND.identidade, lojaPausada: true },
  };
  const pausedHtml = injectBrandIntoHtml(
    SAMPLE_CARDAPIO_HTML.replace('</body>', '<div class="menu-badge-status"><span class="menu-badge-dot"></span><span>Aberto para Pedidos</span></div></body>'),
    pausedBrand,
    'cardapio.html'
  );
  assert.match(pausedHtml, /menu-badge-status--paused/);
  assert.match(pausedHtml, /Fechado \/ Pausado no momento/);
});

test('brandHtmlInjector: preserva Punk Bolos intacta quando brand é Punk Bolos', () => {
  const punk = {
    identidade: { nome: 'Punk Bolos', logoUrl: '' },
    tema: { fonte: 'quicksand', modoPadrao: 'light', coresClaro: { primary: '#e91e63' }, coresEscuro: {} },
    categorias: [{ nome: 'Bolo Inteiro', ativo: true }],
  };
  assert.equal(isBakeryBrand(punk), true);
  const out = injectBrandIntoHtml(SAMPLE_LOGIN_HTML, punk, 'login.html');

  assert.match(out, /<title>Punk Bolos — Acesso<\/title>/);
  assert.match(out, /<span class="login-brand-name">Punk Bolos<\/span>/);
  assert.doesNotMatch(out, /data-brand-hidden-default="true"/);
});

test('brandHtmlInjector: fallback seguro com brand nula e escape contra XSS em JSON/HTML', () => {
  assert.equal(injectBrandIntoHtml(SAMPLE_LOGIN_HTML, null, 'login.html'), SAMPLE_LOGIN_HTML);

  const evil = {
    identidade: { nome: '<b>Evil</b></script><script>alert(1)</script>' },
    tema: { coresClaro: { primary: 'red; background:url(x)' } },
    categorias: [],
  };
  const out = injectBrandIntoHtml(SAMPLE_LOGIN_HTML, evil, 'login.html');
  assert.doesNotMatch(out, /<script>alert\(1\)<\/script>/);
  assert.match(out, /--color-primary: #e91e63;/);
  assert.match(buildDynamicThemeCss(evil), /--color-primary: #e91e63;/);
});
