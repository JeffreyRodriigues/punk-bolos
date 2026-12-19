/* ============================================================
   THEMEENGINE.JS — Motor dinâmico de Design, Marca e Permissões
   ------------------------------------------------------------
   Aplica em tempo real no DOM (sem precisar recompilar CSS):
   - Tokens de cores (claro e escuro), tipografia, bordas e cards
   - Identidade visual (nome da marca, logo, favicon, textos)
   - Visibilidade de abas e add-ons por feature flags + RBAC
   ============================================================ */

import * as brandConfig from '../modules/brandConfig.js';

const STYLE_TAG_ID = 'brandDynamicTheme';
const FONT_LINK_ID = 'brandDynamicFont';

/** Carrega sob demanda o stylesheet do Google Fonts selecionado. */
function ensureGoogleFont(fontOpt) {
  if (!fontOpt || !fontOpt.googleHref || fontOpt.id === 'quicksand') {
    const existing = document.getElementById(FONT_LINK_ID);
    if (existing) existing.remove();
    return;
  }
  let link = document.getElementById(FONT_LINK_ID);
  if (!link) {
    link = document.createElement('link');
    link.id = FONT_LINK_ID;
    link.rel = 'stylesheet';
    document.head.appendChild(link);
  }
  if (link.href !== fontOpt.googleHref) {
    link.href = fontOpt.googleHref;
  }
}

/**
 * Aplica os tokens visuais (cores, fonte, raio de borda e estilo de cards) ao DOM.
 * @param {Object} settings - Configurações da brand.
 */
export function applyBrandTheme(settings) {
  if (typeof document === 'undefined') return;
  const norm = brandConfig.normalizeBrandSettings(settings);
  const { tema } = norm;
  const cLight = tema.coresClaro;
  const cDark = tema.coresEscuro;
  const fontOpt = brandConfig.getFontOption(tema.fonte);

  ensureGoogleFont(fontOpt);

  const radius = Number(tema.raioBorda);
  const radiusSm = Math.max(0, Math.round(radius * 0.625));
  const isFlat = tema.estiloCard === 'flat';
  const headingRule = fontOpt.headingFamily
    ? `h1, h2, h3, .brand, .page-title h1, .menu-brand-name { font-family: ${fontOpt.headingFamily}; }`
    : '';
  const flatRule = isFlat
    ? `
  .card, .stat-card, .order-card, .product-card, .settings-card, .dash-today-card, .type-summary-card, .menu-product-card {
    box-shadow: none !important;
    border: 1px solid var(--color-border) !important;
  }`
    : '';

  const css = `
:root {
  --color-primary: ${cLight.primary};
  --color-primary-hover: ${cLight.primaryHover};
  --color-primary-soft: ${cLight.primarySoft};
  --color-on-primary: ${cLight.onPrimary};
  --color-bg: ${cLight.bg};
  --color-surface: ${cLight.surface};
  --color-surface-alt: ${cLight.surfaceAlt};
  --color-text: ${cLight.text};
  --color-text-muted: ${cLight.textMuted};
  --color-border: ${cLight.border};
  --radius: ${radius}px;
  --radius-sm: ${radiusSm}px;
  --font-family: ${fontOpt.cssFamily};
  ${isFlat ? '--shadow-card: none;' : ''}
}

html.dark {
  --color-primary: ${cDark.primary};
  --color-primary-hover: ${cDark.primaryHover};
  --color-primary-soft: ${cDark.primarySoft};
  --color-on-primary: ${cDark.onPrimary};
  --color-bg: ${cDark.bg};
  --color-surface: ${cDark.surface};
  --color-surface-alt: ${cDark.surfaceAlt};
  --color-text: ${cDark.text};
  --color-text-muted: ${cDark.textMuted};
  --color-border: ${cDark.border};
  ${isFlat ? '--shadow-card: none;' : ''}
}

${headingRule}
${flatRule}
`.trim();

  let styleEl = document.getElementById(STYLE_TAG_ID);
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_TAG_ID;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = css;

  document.documentElement.dataset.brandPreset = tema.presetId;
  document.documentElement.dataset.cardStyle = tema.estiloCard;
}

/**
 * Aplica identidade visual (nome da marca, logo, favicon e textos) nos elementos da página.
 * @param {Object} settings - Configurações da brand.
 */
export function applyBrandIdentity(settings) {
  if (typeof document === 'undefined') return;
  const norm = brandConfig.normalizeBrandSettings(settings);
  const { identidade } = norm;
  const brandName = identidade.nome || 'Punk Bolos';

  // Título da aba preservando sufixo se houver
  if (document.title) {
    if (!document.documentElement.dataset.originalTitle) {
      document.documentElement.dataset.originalTitle = document.title;
    }
    document.title = document.documentElement.dataset.originalTitle.replace(/Punk Bolos/gi, brandName);
  }

  // Elementos de nome da marca (evita .login-brand para não apagar o <picture> da logo)
  document.querySelectorAll('.brand, .login-brand-name, .menu-brand-name, .menu-title, [data-brand-name]').forEach((el) => {
    el.textContent = brandName;
  });

  // Slogan e texto de boas-vindas
  if (identidade.slogan) {
    document.querySelectorAll('[data-brand-slogan]').forEach((el) => {
      el.textContent = identidade.slogan;
    });
  }
  if (identidade.textoBoasVindasCardapio) {
    document.querySelectorAll('[data-brand-welcome]').forEach((el) => {
      el.textContent = identidade.textoBoasVindasCardapio;
    });
  }

  // Logo customizada (suporta URL ou Base64) e proteção contra exibição da logo Punk Bolos em outras marcas
  const isDefaultBrand = brandName.toLowerCase() === 'punk bolos';
  document.querySelectorAll('img.logo, img.login-logo, img.menu-logo, img[data-brand-logo]').forEach((img) => {
    if (!img.dataset.originalSrc) {
      img.dataset.originalSrc = img.getAttribute('src') || '';
    }
    const picture = img.closest('picture');
    const source = picture ? picture.querySelector('source') : null;
    if (source && !source.dataset.originalSrcset) {
      source.dataset.originalSrcset = source.getAttribute('srcset') || '';
    }

    if (identidade.logoUrl) {
      if (picture) {
        picture.style.display = '';
        delete picture.dataset.brandHiddenDefault;
      }
      img.style.display = '';
      delete img.dataset.brandHiddenDefault;
      img.src = identidade.logoUrl;
      img.alt = `Logo ${brandName}`;
      if (source) source.setAttribute('srcset', identidade.logoUrl);
    } else if (!isDefaultBrand) {
      if (picture) {
        picture.style.display = 'none';
        picture.dataset.brandHiddenDefault = 'true';
      } else {
        img.style.display = 'none';
        img.dataset.brandHiddenDefault = 'true';
      }
    } else {
      if (picture) {
        picture.style.display = '';
        delete picture.dataset.brandHiddenDefault;
      }
      img.style.display = '';
      delete img.dataset.brandHiddenDefault;
      if (img.dataset.originalSrc) img.src = img.dataset.originalSrc;
      img.alt = `Logo ${brandName}`;
      if (source && source.dataset.originalSrcset) source.setAttribute('srcset', source.dataset.originalSrcset);
    }
  });

  // Favicon customizado
  if (identidade.faviconUrl) {
    let icon = document.querySelector('link[rel="icon"]');
    if (!icon) {
      icon = document.createElement('link');
      icon.rel = 'icon';
      document.head.appendChild(icon);
    }
    icon.href = identidade.faviconUrl;
  }
}

/**
 * Aplica visibilidade das abas da sidebar e de add-ons de acordo com serviços habilitados + perfil RBAC.
 * @param {Object} settings - Configurações da brand.
 * @param {string} role - 'super_admin' | 'brand_admin' | 'operador'.
 */
export function applyServiceVisibility(settings, role) {
  if (typeof document === 'undefined') return;
  const norm = brandConfig.normalizeBrandSettings(settings);

  // Abas principais da sidebar
  document.querySelectorAll('.nav-tab[data-view-target]').forEach((tab) => {
    const target = tab.dataset.viewTarget;
    const allowed = brandConfig.canAccessView(role, norm, target);
    tab.hidden = !allowed;
    tab.classList.toggle('nav-tab--service-disabled', !allowed);
  });

  // Atalho de Cardápio Público no cabeçalho
  const cardapioEnabled = brandConfig.isServiceEnabled(norm, 'cardapio');
  document.querySelectorAll('.header-link-btn[href*="cardapio"]').forEach((el) => {
    el.hidden = !cardapioEnabled;
  });

  // Controle de add-ons na UI
  const addonSelectors = {
    desconto_pedidos: ['#field-desconto-wrap'],
    leitor_nota_ia: ['#btnImportNotaIA', '#btnReadReceiptAI'],
    importador_excel: ['#btnImportExcel', '#btnPasteExcel', '#btnImportExcelPricing'],
    lista_compras_auto: ['#btnOpenShoppingList', '#btnListaCompras'],
    impressao_comanda: ['#btnImprimirPedidos', '#btnImprimirCozinha'],
    realtime: ['#btnToggleKitchenAudio', '#realtimeStatusBadge'],
    fidelidade: ['#orderLoyaltyHint'],
  };

  Object.entries(addonSelectors).forEach(([serviceKey, selectors]) => {
    const enabled = brandConfig.isServiceEnabled(norm, serviceKey);
    selectors.forEach((sel) => {
      document.querySelectorAll(sel).forEach((el) => {
        el.classList.toggle('service-addon-hidden', !enabled);
      });
    });
  });

  // Marca classe no body para regras CSS (ex.: ocultar botões de impressão dentro dos cards)
  document.body.classList.toggle('addon-no-print', !brandConfig.isServiceEnabled(norm, 'impressao_comanda'));
  document.body.classList.toggle('addon-no-fidelidade', !brandConfig.isServiceEnabled(norm, 'fidelidade'));
}

/**
 * Aplica tema, identidade e visibilidade de serviços de uma só vez.
 * @param {Object} settings - Configurações da brand.
 * @param {string} [role='super_admin'] - Perfil do usuário atual.
 */
export function applyAllBrandSettings(settings, role = 'super_admin') {
  applyBrandTheme(settings);
  applyBrandIdentity(settings);
  applyServiceVisibility(settings, role);
}
