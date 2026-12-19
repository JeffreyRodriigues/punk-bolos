/* ============================================================
   BRANDHTMLINJECTOR.JS — Injeção SSR de White Label no HTML
   ------------------------------------------------------------
   Módulo puro CommonJS (sem dependências externas), usado pelo
   server.js para entregar index.html, login.html, cardapio.html
   e reset-password.html já com a identidade visual, cores,
   título, metatags e bootstrap JSON da brand configurada no
   Supabase da instância — eliminando o "flash" da marca padrão
   mesmo no primeiro acesso em navegador/celular virgem.
   ============================================================ */

const FONT_MAP = {
  quicksand: {
    id: 'quicksand',
    cssFamily: '"Quicksand", "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif',
    googleHref: '',
  },
  'plus-jakarta-sans': {
    id: 'plus-jakarta-sans',
    cssFamily: '"Plus Jakarta Sans", "Segoe UI", system-ui, -apple-system, sans-serif',
    googleHref: 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap',
  },
  inter: {
    id: 'inter',
    cssFamily: '"Inter", "Segoe UI", system-ui, -apple-system, sans-serif',
    googleHref: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap',
  },
  'dm-sans': {
    id: 'dm-sans',
    cssFamily: '"DM Sans", "Segoe UI", system-ui, -apple-system, sans-serif',
    googleHref: 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&display=swap',
  },
  'playfair-inter': {
    id: 'playfair-inter',
    cssFamily: '"Inter", "Segoe UI", system-ui, sans-serif',
    headingFamily: '"Playfair Display", Georgia, serif',
    googleHref: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Playfair+Display:wght@600;700&display=swap',
  },
  'lora-dm': {
    id: 'lora-dm',
    cssFamily: '"DM Sans", "Segoe UI", system-ui, sans-serif',
    headingFamily: '"Lora", Georgia, serif',
    googleHref: 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&family=Lora:wght@600;700&display=swap',
  },
  poppins: {
    id: 'poppins',
    cssFamily: '"Poppins", "Segoe UI", system-ui, sans-serif',
    googleHref: 'https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap',
  },
};

function escHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeCssColor(val, fallback) {
  const s = String(val || '').trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(s) || /^rgba?\([0-9.,\s%]+\)$/.test(s)) {
    return s;
  }
  return fallback;
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** Verifica se a brand possui categorias de bolo (confeitaria). */
function isBakeryBrand(brand) {
  const cats = Array.isArray(brand && brand.categorias) ? brand.categorias : [];
  if (cats.length === 0) {
    const name = String((brand && brand.identidade && brand.identidade.nome) || '').trim().toLowerCase();
    return !name || name === 'punk bolos';
  }
  return cats.some((c) => c && c.ativo !== false && /bolo/i.test(String(c.nome || '')));
}

/** Normaliza payload vindo da view vw_brand_public para estrutura compatível com brandConfig. */
function normalizePublicBrandRow(row) {
  if (!row || typeof row !== 'object') return null;
  const identidade = row.identidade && typeof row.identidade === 'object' ? row.identidade : {};
  const tema = row.tema && typeof row.tema === 'object' ? row.tema : {};
  const categorias = Array.isArray(row.categorias) ? row.categorias : [];
  const servicos = (row.servicos_publicos && typeof row.servicos_publicos === 'object')
    ? row.servicos_publicos
    : (row.servicos && typeof row.servicos === 'object' ? row.servicos : {});

  return {
    identidade,
    tema,
    categorias,
    servicos,
    updatedAt: row.updated_at || row.updatedAt || '',
  };
}

/** Gera bloco CSS idêntico ao themeEngine.js para ser aplicado antes da primeira pintura. */
function buildDynamicThemeCss(brand) {
  const tema = (brand && brand.tema) || {};
  const cLight = tema.coresClaro || {};
  const cDark = tema.coresEscuro || {};
  const fontOpt = FONT_MAP[tema.fonte] || FONT_MAP.quicksand;

  const radiusRaw = Number(tema.raioBorda);
  const radius = Number.isFinite(radiusRaw) ? Math.max(0, Math.min(32, radiusRaw)) : 16;
  const radiusSm = Math.max(0, Math.round(radius * 0.625));
  const isFlat = tema.estiloCard === 'flat';

  const headingRule = fontOpt.headingFamily
    ? `h1, h2, h3, .brand, .page-title h1, .menu-brand-name, .menu-title { font-family: ${fontOpt.headingFamily}; }`
    : '';
  const flatRule = isFlat
    ? `.card, .stat-card, .order-card, .product-card, .settings-card, .dash-today-card, .type-summary-card, .menu-product-card { box-shadow: none !important; border: 1px solid var(--color-border) !important; }`
    : '';

  return [
    ':root {',
    `  --color-primary: ${safeCssColor(cLight.primary, '#e91e63')};`,
    `  --color-primary-hover: ${safeCssColor(cLight.primaryHover, '#c2185b')};`,
    `  --color-primary-soft: ${safeCssColor(cLight.primarySoft, '#fde3ec')};`,
    `  --color-on-primary: ${safeCssColor(cLight.onPrimary, '#ffffff')};`,
    `  --color-bg: ${safeCssColor(cLight.bg, '#f4f5f9')};`,
    `  --color-surface: ${safeCssColor(cLight.surface, '#ffffff')};`,
    `  --color-surface-alt: ${safeCssColor(cLight.surfaceAlt, '#eef0f6')};`,
    `  --color-text: ${safeCssColor(cLight.text, '#1c2030')};`,
    `  --color-text-muted: ${safeCssColor(cLight.textMuted, '#6b7280')};`,
    `  --color-border: ${safeCssColor(cLight.border, '#e3e6ee')};`,
    `  --radius: ${radius}px;`,
    `  --radius-sm: ${radiusSm}px;`,
    `  --font-family: ${fontOpt.cssFamily};`,
    isFlat ? '  --shadow-card: none;' : '',
    '}',
    'html.dark {',
    `  --color-primary: ${safeCssColor(cDark.primary, '#ff2d78')};`,
    `  --color-primary-hover: ${safeCssColor(cDark.primaryHover, '#ff5c95')};`,
    `  --color-primary-soft: ${safeCssColor(cDark.primarySoft, '#3a1526')};`,
    `  --color-on-primary: ${safeCssColor(cDark.onPrimary, '#1c2030')};`,
    `  --color-bg: ${safeCssColor(cDark.bg, '#14151d')};`,
    `  --color-surface: ${safeCssColor(cDark.surface, '#1e2030')};`,
    `  --color-surface-alt: ${safeCssColor(cDark.surfaceAlt, '#252838')};`,
    `  --color-text: ${safeCssColor(cDark.text, '#e8eaf2')};`,
    `  --color-text-muted: ${safeCssColor(cDark.textMuted, '#9aa0b4')};`,
    `  --color-border: ${safeCssColor(cDark.border, '#32364a')};`,
    isFlat ? '  --shadow-card: none;' : '',
    '}',
    headingRule,
    flatRule,
  ].filter(Boolean).join('\n');
}

/** Constrói as tags (<link>, <style>, <script>) que vão imediatamente antes de </head>. */
function buildHeadInjection(brand) {
  const norm = normalizePublicBrandRow(brand);
  if (!norm) return '';

  const tema = norm.tema || {};
  const fontOpt = FONT_MAP[tema.fonte] || FONT_MAP.quicksand;
  const fontTag = fontOpt.googleHref
    ? [
        '<link rel="preconnect" href="https://fonts.googleapis.com" crossorigin>',
        '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
        `<link id="brandDynamicFont" rel="stylesheet" media="print" onload="this.media='all'" href="${escHtml(fontOpt.googleHref)}">`,
      ].join('\n')
    : '';
  const styleTag = `<style id="brandDynamicTheme">\n${buildDynamicThemeCss(norm)}\n</style>`;
  const presetAttr = tema.presetId ? String(tema.presetId) : '';
  const cardAttr = tema.estiloCard ? String(tema.estiloCard) : '';

  const bootScript = `<script id="brandBootstrapScript">
(function(){
  try {
    var b = ${safeJsonForScript(norm)};
    window.__BRAND_BOOTSTRAP__ = b;
    var root = document.documentElement;
    if (${safeJsonForScript(presetAttr)}) root.dataset.brandPreset = ${safeJsonForScript(presetAttr)};
    if (${safeJsonForScript(cardAttr)}) root.dataset.cardStyle = ${safeJsonForScript(cardAttr)};
    var cfg = {};
    try { cfg = JSON.parse(localStorage.getItem('punkbolos.config') || '{}') || {}; } catch (e) {}
    var mode = cfg.theme;
    if (mode !== 'dark' && mode !== 'light') {
      var defMode = b && b.tema && b.tema.modoPadrao;
      if (defMode === 'dark' || defMode === 'light') {
        mode = defMode;
      } else {
        mode = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
      }
    }
    root.classList.toggle('dark', mode === 'dark');
    try {
      var prevRaw = localStorage.getItem('punkbolos.brand_settings');
      var prev = prevRaw ? JSON.parse(prevRaw) : null;
      var prevUpd = (prev && prev.updatedAt) || '';
      var nextUpd = (b && b.updatedAt) || '';
      if (!prev || (nextUpd && nextUpd >= prevUpd)) {
        var merged = Object.assign({}, prev || {}, b, {
          servicos: Object.assign({}, (prev && prev.servicos) || {}, (b && b.servicos) || {})
        });
        localStorage.setItem('punkbolos.brand_settings', JSON.stringify(merged));
      }
    } catch (e) {}
  } catch (e) {}
})();
</script>`;

  return [fontTag, styleTag, bootScript].filter(Boolean).join('\n');
}

/**
 * Reescreve o HTML estático com a identidade e tema da brand antes de enviar ao navegador.
 * @param {string} html - Conteúdo HTML original do arquivo.
 * @param {Object|null} brandRow - Registro vindo de vw_brand_public (ou null).
 * @param {string} [pageName=''] - Nome do arquivo (ex.: 'index.html', 'login.html', 'cardapio.html').
 * @returns {string} HTML pronto para entrega sem flash de marca.
 */
function injectBrandIntoHtml(html, brandRow, pageName = '') {
  const brand = normalizePublicBrandRow(brandRow);
  if (!brand || typeof html !== 'string') return html;

  const identidade = brand.identidade || {};
  const tema = brand.tema || {};
  const brandName = String(identidade.nome || '').trim() || 'Punk Bolos';
  const isDefaultBrand = brandName.toLowerCase() === 'punk bolos';
  const logoUrl = String(identidade.logoUrl || '').trim();
  const faviconUrl = String(identidade.faviconUrl || '').trim() || logoUrl;
  const slogan = String(identidade.slogan || '').trim();
  const welcome = String(identidade.textoBoasVindasCardapio || '').trim();
  const bakery = isBakeryBrand(brand);

  let out = html;

  // 1. Título da aba (<title>)
  out = out.replace(/<title>([^<]*)<\/title>/i, (_, inner) => {
    const replaced = inner.replace(/Punk Bolos/gi, brandName);
    return `<title>${escHtml(replaced)}</title>`;
  });

  // 2. Meta theme-color
  const themeColor = tema.modoPadrao === 'dark'
    ? safeCssColor(tema.coresEscuro && tema.coresEscuro.bg, '#14151d')
    : safeCssColor(tema.coresClaro && tema.coresClaro.primary, '#e91e63');
  out = out.replace(
    /<meta\s+name="theme-color"\s+content="[^"]*">/i,
    `<meta name="theme-color" content="${escHtml(themeColor)}">`
  );

  // 3. Metatags SEO / Open Graph / Twitter (Cardápio compartilhado no WhatsApp/Instagram)
  if (!isDefaultBrand) {
    const descText = welcome || slogan || `${brandName} — Cardápio Digital e Pedidos Online`;
    out = out.replace(
      /<meta\s+name="description"\s+content="[^"]*">/i,
      `<meta name="description" content="${escHtml(descText)}">`
    );
    out = out.replace(
      /<meta\s+property="og:title"\s+content="[^"]*">/i,
      `<meta property="og:title" content="${escHtml(brandName)} — Cardápio Digital">`
    );
    out = out.replace(
      /<meta\s+property="og:description"\s+content="[^"]*">/i,
      `<meta property="og:description" content="${escHtml(descText)}">`
    );
    out = out.replace(
      /<meta\s+name="twitter:title"\s+content="[^"]*">/i,
      `<meta name="twitter:title" content="${escHtml(brandName)} — Cardápio Digital">`
    );
    out = out.replace(
      /<meta\s+name="twitter:description"\s+content="[^"]*">/i,
      `<meta name="twitter:description" content="${escHtml(descText)}">`
    );
    if (logoUrl && /^https?:\/\//i.test(logoUrl)) {
      out = out.replace(
        /<meta\s+property="og:image"\s+content="[^"]*">/i,
        `<meta property="og:image" content="${escHtml(logoUrl)}">`
      );
      out = out.replace(
        /<meta\s+name="twitter:image"\s+content="[^"]*">/i,
        `<meta name="twitter:image" content="${escHtml(logoUrl)}">`
      );
    }
  }

  // 4. Favicon
  if (faviconUrl) {
    if (/<link\s+rel="icon"[^>]*>/i.test(out)) {
      out = out.replace(
        /<link\s+rel="icon"[^>]*>/i,
        `<link rel="icon" href="${escHtml(faviconUrl)}">`
      );
    }
  } else if (!isDefaultBrand) {
    // Evita exibir o favicon da Punk Bolos em outra marca sem favicon próprio
    out = out.replace(/<link\s+rel="icon"[^>]*href="logo\.png"[^>]*>\s*/i, '');
  }

  // 5. Nome da marca nos elementos visíveis do HTML
  out = out.replace(
    /(<(?:span|h1)\s+class="(?:brand|login-brand-name|menu-title)"[^>]*>)Punk Bolos(<\/(?:span|h1)>)/gi,
    `$1${escHtml(brandName)}$2`
  );

  // 6. Logo padrão da Punk Bolos (<picture> em index.html/login.html e <img> em reset-password.html)
  if (logoUrl) {
    out = out.replace(
      /<source\s+type="image\/webp"\s+srcset="logo\.webp\?v=2">/gi,
      `<source type="image/webp" srcset="${escHtml(logoUrl)}">`
    );
    out = out.replace(
      /(<img\s+class="(?:logo|login-logo)"[^>]*?)src="logo\.png\?v=2"([^>]*?)alt="Logo Punk Bolos"([^>]*>)/gi,
      `$1src="${escHtml(logoUrl)}"$2alt="Logo ${escHtml(brandName)}"$3`
    );
  } else if (!isDefaultBrand) {
    // Outra marca sem logoUrl configurada: oculta o bolo da Punk Bolos até a marca enviar sua logo
    out = out.replace(
      /<picture>(\s*<source\s+type="image\/webp"\s+srcset="logo\.webp\?v=2">\s*<img\s+class="(?:logo|login-logo)"[^>]*>[\s\S]*?)<\/picture>/gi,
      '<picture style="display:none" data-brand-hidden-default="true">$1</picture>'
    );
    out = out.replace(
      /<img\s+class="login-logo"\s+src="logo\.png\?v=2"\s+alt="Logo Punk Bolos">/gi,
      `<img class="login-logo" src="logo.png?v=2" alt="Logo ${escHtml(brandName)}" style="display:none" data-brand-hidden-default="true">`
    );
  }

  // 7. Ajustes específicos do Cardápio Digital Público para marcas não-confeitaria
  if (pageName === 'cardapio.html' && !bakery) {
    if (logoUrl) {
      out = out.replace(
        /<span class="menu-logo-icon">[^<]*<\/span>/i,
        `<img class="menu-logo" src="${escHtml(logoUrl)}" alt="Logo ${escHtml(brandName)}" style="height:40px;width:auto;border-radius:8px;">`
      );
    } else {
      out = out.replace(/<span class="menu-logo-icon">[^<]*<\/span>\s*/i, '');
    }

    const subtitleText = slogan || 'Cardápio digital com pedidos rápidos pelo WhatsApp';
    out = out.replace(
      /<p class="menu-subtitle">[^<]*<\/p>/i,
      `<p class="menu-subtitle">${escHtml(subtitleText)}</p>`
    );

    const noticeText = welcome || 'Escolha seus itens favoritos, monte sua sacola e envie seu pedido pelo WhatsApp.';
    out = out.replace(
      /<div class="menu-notice-banner">[\s\S]*?<\/div>/i,
      `<div class="menu-notice-banner"><span>${escHtml(noticeText)}</span></div>`
    );

    out = out.replace(
      /placeholder="[^"]*Buscar bolo, fatia ou sabor[^"]*"/i,
      'placeholder="Buscar no cardápio..."'
    );

    out = out.replace(
      /<p>Carregando delícias\.\.\.<\/p>/i,
      '<p>Carregando cardápio...</p>'
    );

    out = out.replace(
      /(<button[^>]*id="btnOptRetirada"[^>]*>)[^<]*(<\/button>)/i,
      '$1Retirar no Balcão$2'
    );

    const activeCats = (brand.categorias || []).filter((c) => c && c.ativo !== false);
    if (activeCats.length > 0) {
      const catButtons = [
        '        <button type="button" class="menu-cat-btn active" data-category="todos">Todos</button>',
        ...activeCats.map((c) => {
          const val = escHtml(c.nome);
          const lbl = escHtml(c.labelPlural || c.nome);
          return `        <button type="button" class="menu-cat-btn" data-category="${val}">${lbl}</button>`;
        }),
      ].join('\n');
      out = out.replace(
        /<div class="menu-categories"[^>]*>[\s\S]*?<\/div>/i,
        `<div class="menu-categories" role="group" aria-label="Categorias de produtos">\n${catButtons}\n      </div>`
      );
    }
  }

  // 7b. Status real de Loja Pausada no Cardápio Digital (SSR)
  if (pageName === 'cardapio.html' && Boolean(identidade.lojaPausada)) {
    out = out.replace(
      /<div class="menu-badge-status">[\s\S]*?<\/div>/i,
      '<div class="menu-badge-status menu-badge-status--paused"><span class="menu-badge-dot"></span><span>Fechado / Pausado no momento</span></div>'
    );
  }

  // 8. Injeta CSS + fonte + script bootstrap síncrono no marcador SSR ou antes de </head>
  const injection = buildHeadInjection(brand);
  if (injection) {
    if (out.includes('<!-- BRAND_SSR_INJECT -->')) {
      out = out.replace('<!-- BRAND_SSR_INJECT -->', injection);
    } else if (/<\/head>/i.test(out)) {
      out = out.replace(/<\/head>/i, `${injection}\n</head>`);
    }
  }

  return out;
}

module.exports = {
  FONT_MAP,
  isBakeryBrand,
  normalizePublicBrandRow,
  buildDynamicThemeCss,
  buildHeadInjection,
  injectBrandIntoHtml,
};
