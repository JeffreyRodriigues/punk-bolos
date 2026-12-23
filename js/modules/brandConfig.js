/* ============================================================
   BRANDCONFIG.JS — Regras puras de White Label, Tema e Permissões
   ------------------------------------------------------------
   Módulo puro (sem DOM): define defaults, presets de design,
   catálogo de serviços (feature flags), matriz de permissões
   em 3 perfis (super_admin, brand_admin, operador) e helpers
   de categorias dinâmicas por brand.
   ============================================================ */

/** Papéis de usuário aceitos pelo sistema (RBAC). */
export const USER_ROLES = ['super_admin', 'brand_admin', 'operador'];

export const ROLE_LABELS = {
  super_admin: 'Super Admin',
  brand_admin: 'Admin da Brand',
  operador: 'Operador',
};

/** Vertentes de negócio (Segmentos) e suas capacidades comportamentais. */
export const BUSINESS_SEGMENTS = {
  confeitaria: {
    id: 'confeitaria',
    label: 'Confeitaria / Padaria',
    descricao: 'Fluxo de encomendas de bolos (Wizard), pronta entrega por fornada e sabores.',
    capabilities: {
      cakeWizard: true,
      itemModifiers: false,
      meatDoneness: false,
      itemAddons: false,
      itemRemovals: false,
      productionLabel: 'Fornada (Lote)',
      itemLabel: 'Sabor',
      madeToOrderLabel: 'Sob Encomenda',
    },
    donenessOptions: [],
    quickRemovalTags: [],
  },
  hamburgueria: {
    id: 'hamburgueria',
    label: 'Hamburgueria / Lanchonete',
    descricao: 'Preparo feito na hora, ponto da carne, adicionais vinculados ao lanche e retirada de ingredientes.',
    capabilities: {
      cakeWizard: false,
      itemModifiers: true,
      meatDoneness: true,
      itemAddons: true,
      itemRemovals: true,
      productionLabel: 'Reposição (Lote)',
      itemLabel: 'Item',
      madeToOrderLabel: 'Feito na hora',
    },
    donenessOptions: ['Mal passado', 'Ao ponto', 'Ao ponto p/ bem', 'Bem passado'],
    quickRemovalTags: ['Sem cebola', 'Sem tomate', 'Sem alface', 'Sem picles', 'Sem maionese', 'Sem queijo'],
  },
  generico: {
    id: 'generico',
    label: 'Alimentação Geral / Delivery',
    descricao: 'Operação flexível com adicionais e observações por item.',
    capabilities: {
      cakeWizard: false,
      itemModifiers: true,
      meatDoneness: false,
      itemAddons: true,
      itemRemovals: true,
      productionLabel: 'Produção (Lote)',
      itemLabel: 'Item',
      madeToOrderLabel: 'Feito na hora',
    },
    donenessOptions: [],
    quickRemovalTags: ['Sem cebola', 'Sem molho', 'Sem sal'],
  },
};

/** Views operacionais acessíveis pelo perfil Operador. */
const OPERADOR_ALLOWED_VIEWS = new Set(['orders', 'estoque', 'produtos']);

/** Fontes curadas (carregadas sob demanda via Google Fonts). */
export const FONT_OPTIONS = [
  {
    id: 'quicksand',
    label: 'Quicksand (Amigável)',
    cssFamily: '"Quicksand", "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif',
    googleHref: 'https://fonts.googleapis.com/css2?family=Quicksand:wght@500;600;700&display=swap',
  },
  {
    id: 'plus-jakarta-sans',
    label: 'Plus Jakarta Sans (Clean / Moderno)',
    cssFamily: '"Plus Jakarta Sans", "Segoe UI", system-ui, -apple-system, sans-serif',
    googleHref: 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap',
  },
  {
    id: 'inter',
    label: 'Inter (Minimalista)',
    cssFamily: '"Inter", "Segoe UI", system-ui, -apple-system, sans-serif',
    googleHref: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap',
  },
  {
    id: 'dm-sans',
    label: 'DM Sans (Geométrica)',
    cssFamily: '"DM Sans", "Segoe UI", system-ui, -apple-system, sans-serif',
    googleHref: 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&display=swap',
  },
  {
    id: 'playfair-inter',
    label: 'Playfair + Inter (Gourmet Editorial)',
    cssFamily: '"Inter", "Segoe UI", system-ui, sans-serif',
    headingFamily: '"Playfair Display", Georgia, serif',
    googleHref: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Playfair+Display:wght@600;700&display=swap',
  },
  {
    id: 'lora-dm',
    label: 'Lora + DM Sans (Clássico Artesanal)',
    cssFamily: '"DM Sans", "Segoe UI", system-ui, sans-serif',
    headingFamily: '"Lora", Georgia, serif',
    googleHref: 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&family=Lora:wght@600;700&display=swap',
  },
  {
    id: 'poppins',
    label: 'Poppins (Contemporâneo)',
    cssFamily: '"Poppins", "Segoe UI", system-ui, sans-serif',
    googleHref: 'https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap',
  },
];

/** Presets de design completos para troca rápida de identidade visual. */
export const DESIGN_PRESETS = {
  moderno_pop: {
    id: 'moderno_pop',
    nome: 'Moderno Pop',
    descricao: 'Vibrante, acolhedor e arredondado (padrão Punk Bolos).',
    fonte: 'quicksand',
    raioBorda: 16,
    estiloCard: 'elevado',
    modoPadrao: 'light',
    coresClaro: {
      primary: '#e91e63',
      primaryHover: '#c2185b',
      primarySoft: '#fde3ec',
      onPrimary: '#ffffff',
      bg: '#f4f5f9',
      surface: '#ffffff',
      surfaceAlt: '#eef0f6',
      text: '#1c2030',
      textMuted: '#6b7280',
      border: '#e3e6ee',
    },
    coresEscuro: {
      primary: '#ff2d78',
      primaryHover: '#ff5c95',
      primarySoft: '#3a1526',
      onPrimary: '#1c2030',
      bg: '#14151d',
      surface: '#1e2030',
      surfaceAlt: '#252838',
      text: '#e8eaf2',
      textMuted: '#9aa0b4',
      border: '#32364a',
    },
  },
  minimalista_clean: {
    id: 'minimalista_clean',
    nome: 'Minimalista Clean',
    descricao: 'Visual limpo, neutro e corporativo com bordas sutis.',
    fonte: 'plus-jakarta-sans',
    raioBorda: 10,
    estiloCard: 'flat',
    modoPadrao: 'light',
    coresClaro: {
      primary: '#2563eb',
      primaryHover: '#1d4ed8',
      primarySoft: '#dbeafe',
      onPrimary: '#ffffff',
      bg: '#f8fafc',
      surface: '#ffffff',
      surfaceAlt: '#f1f5f9',
      text: '#0f172a',
      textMuted: '#64748b',
      border: '#e2e8f0',
    },
    coresEscuro: {
      primary: '#3b82f6',
      primaryHover: '#60a5fa',
      primarySoft: '#172554',
      onPrimary: '#ffffff',
      bg: '#0b1120',
      surface: '#111827',
      surfaceAlt: '#1e293b',
      text: '#f1f5f9',
      textMuted: '#94a3b8',
      border: '#273549',
    },
  },
  gourmet_editorial: {
    id: 'gourmet_editorial',
    nome: 'Gourmet Editorial',
    descricao: 'Sofisticado com tons quentes de terracota, creme e serifa nos títulos.',
    fonte: 'playfair-inter',
    raioBorda: 6,
    estiloCard: 'flat',
    modoPadrao: 'light',
    coresClaro: {
      primary: '#9a3412',
      primaryHover: '#7c2d12',
      primarySoft: '#ffedd5',
      onPrimary: '#ffffff',
      bg: '#faf7f2',
      surface: '#ffffff',
      surfaceAlt: '#f3ede3',
      text: '#29201a',
      textMuted: '#78695e',
      border: '#e7dfd3',
    },
    coresEscuro: {
      primary: '#ea580c',
      primaryHover: '#f97316',
      primarySoft: '#3b1c0c',
      onPrimary: '#ffffff',
      bg: '#181411',
      surface: '#231d19',
      surfaceAlt: '#2e2621',
      text: '#f5efe7',
      textMuted: '#b5a697',
      border: '#3d332c',
    },
  },
  classico_artesanal: {
    id: 'classico_artesanal',
    nome: 'Clássico Artesanal',
    descricao: 'Tons botânicos verde oliva e creme suave para marcas artesanais.',
    fonte: 'lora-dm',
    raioBorda: 12,
    estiloCard: 'elevado',
    modoPadrao: 'light',
    coresClaro: {
      primary: '#3f6212',
      primaryHover: '#365314',
      primarySoft: '#ecfccb',
      onPrimary: '#ffffff',
      bg: '#f7f8f3',
      surface: '#ffffff',
      surfaceAlt: '#edf0e4',
      text: '#1f2618',
      textMuted: '#5f6b54',
      border: '#dce2ce',
    },
    coresEscuro: {
      primary: '#84cc16',
      primaryHover: '#a3e635',
      primarySoft: '#1f2d10',
      onPrimary: '#1a240e',
      bg: '#131710',
      surface: '#1c2218',
      surfaceAlt: '#252d20',
      text: '#eef2e8',
      textMuted: '#9fab94',
      border: '#333d2c',
    },
  },
  braseiro_artesanal: {
    id: 'braseiro_artesanal',
    nome: 'Braseiro Artesanal',
    descricao: 'Estilo hamburgueria artesanal: carvão escuro, âmbar na brasa e creme quente.',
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
};

/** Catálogo completo de serviços (módulos + add-ons) controláveis por brand. */
export const SERVICE_CATALOG = [
  { key: 'dashboard', label: 'Dashboard & Indicadores', group: 'modulo', viewTarget: 'dashboard', description: 'Painel de resumo de vendas, rankings e gráficos.' },
  { key: 'orders', label: 'Pedidos & Esteira', group: 'modulo', viewTarget: 'orders', description: 'Gestão completa de pedidos, status e modo cozinha.' },
  { key: 'estoque', label: 'Produção & Estoque', group: 'modulo', viewTarget: 'estoque', description: 'Registro de produção/reposição em lote, pronta entrega e saldo.' },
  { key: 'clientes', label: 'CRM de Clientes', group: 'modulo', viewTarget: 'clientes', description: 'Base de clientes, aniversariantes, VIPs e histórico.' },
  { key: 'produtos', label: 'Catálogo de Produtos', group: 'modulo', viewTarget: 'produtos', description: 'Cadastro de produtos, preços e margem.' },
  { key: 'compras', label: 'Gestão de Compras', group: 'modulo', viewTarget: 'compras', description: 'Registro de compras em lote e reabastecimento.' },
  { key: 'inventario', label: 'Inventário (Insumos & Bases)', group: 'modulo', viewTarget: 'inventario', description: 'Controle de insumos PIN, bases PBA e estoque mínimo.' },
  { key: 'precificacao', label: 'Precificação & Fichas Técnicas', group: 'modulo', viewTarget: 'precificacao', description: 'Montagem de receitas, CMV e cálculo de margem.' },
  { key: 'financeiro', label: 'Financeiro, Metas & DRE', group: 'modulo', viewTarget: 'financeiro', description: 'Despesas fixas, ponto de equilíbrio e DRE projetado.' },
  { key: 'cardapio', label: 'Cardápio Digital Público', group: 'modulo', viewTarget: null, description: 'Vitrine online para clientes fazerem pedidos.' },
  { key: 'fidelidade', label: 'Programa de Fidelidade', group: 'addon', viewTarget: null, description: 'Cartão fidelidade digital com selos e recompensas.' },
  { key: 'leitor_nota_ia', label: 'Leitor de Notas com IA / XML', group: 'addon', viewTarget: null, description: 'Extração automática de compras via foto (Gemini) ou XML.' },
  { key: 'realtime', label: 'Tempo Real & Alerta Sonoro', group: 'addon', viewTarget: null, description: 'Atualização via WebSockets e som para novos pedidos.' },
  { key: 'lista_compras_auto', label: 'Lista de Compras Automática', group: 'addon', viewTarget: null, description: 'Sugestão automática de reposição por estoque mínimo.' },
  { key: 'importador_excel', label: 'Importador de Planilhas Excel', group: 'addon', viewTarget: null, description: 'Colar ou importar receitas direto de planilhas.' },
  { key: 'impressao_comanda', label: 'Impressão de Comandas', group: 'addon', viewTarget: null, description: 'Impressão de recibos individuais e resumo de cozinha.' },
  { key: 'desconto_pedidos', label: 'Desconto em Pedidos (R$)', group: 'addon', viewTarget: null, description: 'Campo de desconto em reais na criação/edição de pedidos.' },
];

/** Presets rápidos de plano de serviços para o Super Admin. */
export const SERVICE_PLAN_PRESETS = {
  essencial: {
    id: 'essencial',
    nome: 'Essencial',
    descricao: 'Operação básica: Dashboard, Pedidos, Produção, Produtos e Cardápio.',
    servicos: {
      dashboard: true,
      orders: true,
      estoque: true,
      clientes: false,
      produtos: true,
      compras: false,
      inventario: false,
      precificacao: false,
      financeiro: false,
      cardapio: true,
      fidelidade: false,
      leitor_nota_ia: false,
      realtime: true,
      lista_compras_auto: false,
      importador_excel: false,
      impressao_comanda: true,
      desconto_pedidos: true,
    },
  },
  profissional: {
    id: 'profissional',
    nome: 'Profissional',
    descricao: 'Inclui CRM de Clientes, Fidelidade, Inventário e Precificação.',
    servicos: {
      dashboard: true,
      orders: true,
      estoque: true,
      clientes: true,
      produtos: true,
      compras: true,
      inventario: true,
      precificacao: true,
      financeiro: false,
      cardapio: true,
      fidelidade: true,
      leitor_nota_ia: false,
      realtime: true,
      lista_compras_auto: true,
      importador_excel: true,
      impressao_comanda: true,
      desconto_pedidos: true,
    },
  },
  completo: {
    id: 'completo',
    nome: 'Completo',
    descricao: 'Todos os módulos e add-ons liberados sem restrições.',
    servicos: Object.fromEntries(SERVICE_CATALOG.map((s) => [s.key, true])),
  },
};

/** Categorias padrão (100% compatíveis com a Punk Bolos). */
export const DEFAULT_CATEGORIES = [
  {
    id: 'cat_fatia',
    nome: 'Fatia',
    labelPlural: 'Fatias',
    cor: '#e91e63',
    controlaEstoquePadrao: true,
    sobEncomenda: false,
    usaTamanho: false,
    tamanhos: [],
    ativo: true,
  },
  {
    id: 'cat_punkitos',
    nome: 'Punkitos',
    labelPlural: 'Punkitos',
    cor: '#7e57c2',
    controlaEstoquePadrao: true,
    sobEncomenda: false,
    usaTamanho: false,
    tamanhos: [],
    ativo: true,
  },
  {
    id: 'cat_bolo_inteiro',
    nome: 'Bolo Inteiro',
    labelPlural: 'Bolos',
    cor: '#f59e0b',
    controlaEstoquePadrao: false,
    sobEncomenda: true,
    usaTamanho: true,
    tamanhos: ['Mini', 'PP', 'P', 'M', 'G', 'GG', 'Bento Cake', 'Coração'],
    ativo: true,
  },
  {
    id: 'cat_bolo_naked',
    nome: 'Bolo Naked',
    labelPlural: 'Naked',
    cor: '#ec4899',
    controlaEstoquePadrao: false,
    sobEncomenda: true,
    usaTamanho: true,
    tamanhos: ['Mini', 'PP', 'P', 'M', 'G', 'GG', 'Bento Cake', 'Coração'],
    ativo: true,
  },
  {
    id: 'cat_docinho',
    nome: 'Docinho',
    labelPlural: 'Docinhos',
    cor: '#0ea5e9',
    controlaEstoquePadrao: true,
    sobEncomenda: false,
    usaTamanho: false,
    tamanhos: [],
    ativo: true,
  },
  {
    id: 'cat_decoracao',
    nome: 'Decoração',
    labelPlural: 'Decoração',
    cor: '#14b8a6',
    controlaEstoquePadrao: false,
    sobEncomenda: true,
    usaTamanho: false,
    tamanhos: [],
    ativo: true,
  },
  {
    id: 'cat_adicional',
    nome: 'Adicional',
    labelPlural: 'Adicionais',
    cor: '#64748b',
    controlaEstoquePadrao: false,
    sobEncomenda: true,
    usaTamanho: false,
    tamanhos: [],
    ativo: true,
  },
];

/** Configuração padrão completa (fallback fiel à Punk Bolos). */
export function getDefaultBrandSettings() {
  const preset = DESIGN_PRESETS.moderno_pop;
  return {
    id: 'default',
    identidade: {
      nome: 'Punk Bolos',
      segmento: '',
      slogan: 'Confeitaria artesanal feita com atitude',
      logoUrl: '',
      faviconUrl: '',
      whatsapp: '',
      instagram: '',
      endereco: '',
      horarioFuncionamento: '',
      lojaPausada: false,
      mensagemPausa: '',
      baixaAutomaticaEstoque: false,
      rodapeComanda: 'Obrigado pela preferência!',
      textoBoasVindasCardapio: 'Escolha suas delícias fresquinhas de hoje ou monte sua encomenda.',
    },
    tema: {
      presetId: preset.id,
      fonte: preset.fonte,
      raioBorda: preset.raioBorda,
      estiloCard: preset.estiloCard,
      modoPadrao: preset.modoPadrao,
      coresClaro: { ...preset.coresClaro },
      coresEscuro: { ...preset.coresEscuro },
    },
    categorias: DEFAULT_CATEGORIES.map((c) => ({ ...c, tamanhos: [...c.tamanhos] })),
    servicos: Object.fromEntries(SERVICE_CATALOG.map((s) => [s.key, true])),
    updatedAt: '',
  };
}

/* ---------- Utilitários de Cor ---------- */

const HEX_REGEX = /^#([0-9a-fA-F]{6})$/;

/** Verifica se uma string é um hexadecimal válido (#RRGGBB). */
export function isValidHex(hex) {
  return typeof hex === 'string' && HEX_REGEX.test(hex.trim());
}

/** Converte #RRGGBB em { r, g, b }. */
function hexToRgb(hex) {
  const clean = hex.trim().slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

/** Converte { r, g, b } em #rrggbb. */
function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return '#' + [clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

/** Mistura duas cores hex por um fator (0..1). */
function mixHex(hexA, hexB, weight) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex(
    a.r + (b.r - a.r) * weight,
    a.g + (b.g - a.g) * weight,
    a.b + (b.b - a.b) * weight
  );
}

/**
 * Deriva automaticamente primaryHover, primarySoft e onPrimary a partir de uma cor primária hex.
 * @param {string} hexPrimary - Cor primária (#RRGGBB).
 * @param {'light'|'dark'} [mode='light'] - Modo do tema.
 * @returns {{ primary: string, primaryHover: string, primarySoft: string, onPrimary: string }}
 */
export function computeColorTokens(hexPrimary, mode = 'light') {
  const fallback = mode === 'dark' ? '#ff2d78' : '#e91e63';
  const primary = isValidHex(hexPrimary) ? hexPrimary.trim().toLowerCase() : fallback;
  const { r, g, b } = hexToRgb(primary);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const onPrimary = luminance > 0.62 ? '#1c2030' : '#ffffff';

  if (mode === 'dark') {
    return {
      primary,
      primaryHover: mixHex(primary, '#ffffff', 0.2),
      primarySoft: mixHex(primary, '#14151d', 0.78),
      onPrimary,
    };
  }
  return {
    primary,
    primaryHover: mixHex(primary, '#000000', 0.16),
    primarySoft: mixHex(primary, '#ffffff', 0.87),
    onPrimary,
  };
}

/* ---------- Normalização & Validação ---------- */

/**
 * Normaliza uma categoria garantindo campos válidos.
 * @param {Object} raw - Categoria bruta.
 * @param {number} [idx=0] - Índice fallback.
 * @returns {Object} Categoria normalizada.
 */
export function normalizeCategory(raw = {}, idx = 0) {
  const nome = String(raw.nome || '').trim();
  const labelPlural = String(raw.labelPlural || nome).trim();
  const tamanhos = Array.isArray(raw.tamanhos)
    ? raw.tamanhos.map((t) => String(t || '').trim()).filter(Boolean)
    : [];
  return {
    id: String(raw.id || `cat_${idx}_${nome.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`),
    nome,
    labelPlural,
    cor: isValidHex(raw.cor) ? raw.cor.trim() : '#e91e63',
    controlaEstoquePadrao: Boolean(raw.controlaEstoquePadrao),
    sobEncomenda: Boolean(raw.sobEncomenda),
    usaTamanho: Boolean(raw.usaTamanho),
    tamanhos,
    ativo: raw.ativo !== false,
  };
}

/**
 * Mescla com segurança configurações vindas do banco/cache com os defaults.
 * @param {Object|null} raw - Dados parciais ou nulos.
 * @returns {Object} Objeto completo de configurações da brand.
 */
export function normalizeBrandSettings(raw) {
  const def = getDefaultBrandSettings();
  if (!raw || typeof raw !== 'object') {
    return def;
  }

  const rawId = raw.identidade && typeof raw.identidade === 'object' ? raw.identidade : {};
  const rawSeg = String(rawId.segmento || '').trim().toLowerCase();
  const segmento = BUSINESS_SEGMENTS[rawSeg] ? rawSeg : '';

  const identidade = {
    nome: String(rawId.nome != null && String(rawId.nome).trim() ? rawId.nome : def.identidade.nome).trim(),
    segmento,
    slogan: String(rawId.slogan != null ? rawId.slogan : def.identidade.slogan).trim(),
    logoUrl: String(rawId.logoUrl || '').trim(),
    faviconUrl: String(rawId.faviconUrl || '').trim(),
    whatsapp: String(rawId.whatsapp || '').trim(),
    instagram: String(rawId.instagram || '').trim(),
    endereco: String(rawId.endereco || '').trim(),
    horarioFuncionamento: String(rawId.horarioFuncionamento || '').trim(),
    lojaPausada: Boolean(rawId.lojaPausada),
    mensagemPausa: String(rawId.mensagemPausa || '').trim(),
    baixaAutomaticaEstoque: Boolean(rawId.baixaAutomaticaEstoque),
    rodapeComanda: String(rawId.rodapeComanda != null ? rawId.rodapeComanda : def.identidade.rodapeComanda).trim(),
    textoBoasVindasCardapio: String(
      rawId.textoBoasVindasCardapio != null ? rawId.textoBoasVindasCardapio : def.identidade.textoBoasVindasCardapio
    ).trim(),
  };

  const rawTema = raw.tema && typeof raw.tema === 'object' ? raw.tema : {};
  const presetId = DESIGN_PRESETS[rawTema.presetId] ? rawTema.presetId : def.tema.presetId;
  const presetBase = DESIGN_PRESETS[presetId];
  const fonteValid = FONT_OPTIONS.some((f) => f.id === rawTema.fonte) ? rawTema.fonte : presetBase.fonte;
  const raioNum = Number(rawTema.raioBorda);
  const raioBorda = Number.isFinite(raioNum) && raioNum >= 0 && raioNum <= 28 ? Math.round(raioNum) : presetBase.raioBorda;
  const estiloCard = rawTema.estiloCard === 'flat' || rawTema.estiloCard === 'elevado' ? rawTema.estiloCard : presetBase.estiloCard;
  const modoPadrao = rawTema.modoPadrao === 'dark' || rawTema.modoPadrao === 'light' ? rawTema.modoPadrao : presetBase.modoPadrao;

  const mergePalette = (basePal, customPal) => {
    const out = { ...basePal };
    if (customPal && typeof customPal === 'object') {
      Object.keys(basePal).forEach((k) => {
        if (isValidHex(customPal[k])) {
          out[k] = customPal[k].trim().toLowerCase();
        }
      });
    }
    return out;
  };

  const tema = {
    presetId,
    fonte: fonteValid,
    raioBorda,
    estiloCard,
    modoPadrao,
    coresClaro: mergePalette(presetBase.coresClaro, rawTema.coresClaro),
    coresEscuro: mergePalette(presetBase.coresEscuro, rawTema.coresEscuro),
  };

  let categorias = def.categorias;
  if (Array.isArray(raw.categorias) && raw.categorias.length > 0) {
    const cleaned = raw.categorias.map((c, idx) => normalizeCategory(c, idx)).filter((c) => c.nome !== '');
    if (cleaned.length > 0) {
      categorias = cleaned;
    }
  }

  const rawServ = raw.servicos && typeof raw.servicos === 'object'
    ? raw.servicos
    : (raw.servicos_publicos && typeof raw.servicos_publicos === 'object' ? raw.servicos_publicos : {});
  const servicos = { ...def.servicos };
  SERVICE_CATALOG.forEach((s) => {
    if (typeof rawServ[s.key] === 'boolean') {
      servicos[s.key] = rawServ[s.key];
    }
  });

  return {
    id: raw.id || 'default',
    identidade,
    tema,
    categorias,
    servicos,
    updatedAt: raw.updatedAt || raw.updated_at || '',
  };
}

/**
 * Aplica um preset de design sobre as configurações (retorna cópia imutável).
 * @param {Object} settings - Configurações atuais.
 * @param {string} presetId - Chave de DESIGN_PRESETS.
 * @returns {Object} Nova configuração com o preset aplicado.
 */
export function applyDesignPreset(settings, presetId) {
  const base = normalizeBrandSettings(settings);
  const preset = DESIGN_PRESETS[presetId];
  if (!preset) return base;
  return {
    ...base,
    tema: {
      presetId: preset.id,
      fonte: preset.fonte,
      raioBorda: preset.raioBorda,
      estiloCard: preset.estiloCard,
      modoPadrao: preset.modoPadrao,
      coresClaro: { ...preset.coresClaro },
      coresEscuro: { ...preset.coresEscuro },
    },
  };
}

/**
 * Aplica um preset de plano de serviços (retorna cópia imutável).
 * @param {Object} settings - Configurações atuais.
 * @param {string} planId - Chave de SERVICE_PLAN_PRESETS.
 * @returns {Object} Nova configuração com os serviços do plano.
 */
export function applyServicePlan(settings, planId) {
  const base = normalizeBrandSettings(settings);
  const plan = SERVICE_PLAN_PRESETS[planId];
  if (!plan) return base;
  return {
    ...base,
    servicos: { ...base.servicos, ...plan.servicos },
  };
}

/**
 * Valida o objeto de configurações antes de salvar.
 * @param {Object} settings - Configurações a validar.
 * @returns {{ valid: boolean, errors: Object }}
 */
export function validateBrandSettings(settings) {
  const errors = {};
  if (!settings || typeof settings !== 'object') {
    return { valid: false, errors: { geral: 'Configurações inválidas.' } };
  }

  const nome = settings.identidade && String(settings.identidade.nome || '').trim();
  if (!nome) {
    errors.nome = 'Informe o nome da marca.';
  }

  const ativos = Array.isArray(settings.categorias)
    ? settings.categorias.filter((c) => c && c.ativo !== false && String(c.nome || '').trim() !== '')
    : [];
  if (ativos.length === 0) {
    errors.categorias = 'Mantenha pelo menos uma categoria ativa.';
  }

  if (settings.tema && settings.tema.coresClaro && !isValidHex(settings.tema.coresClaro.primary)) {
    errors.primaryLight = 'Cor primária (claro) inválida.';
  }
  if (settings.tema && settings.tema.coresEscuro && !isValidHex(settings.tema.coresEscuro.primary)) {
    errors.primaryDark = 'Cor primária (escuro) inválida.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

/* ---------- Feature Flags & Matriz de Permissões (RBAC) ---------- */

/**
 * Verifica se um serviço/módulo está habilitado para a brand.
 * @param {Object} settings - Configurações da brand.
 * @param {string} serviceKey - Chave em SERVICE_CATALOG.
 * @returns {boolean}
 */
export function isServiceEnabled(settings, serviceKey) {
  if (!serviceKey) return true;
  const norm = normalizeBrandSettings(settings);
  if (typeof norm.servicos[serviceKey] === 'boolean') {
    return norm.servicos[serviceKey];
  }
  return true;
}

/**
 * Verifica se um perfil tem permissão para executar determinada ação.
 * @param {string} role - 'super_admin' | 'brand_admin' | 'operador'.
 * @param {string} action - Nome da ação.
 * @returns {boolean}
 */
export function canPerformAction(role, action) {
  if (role === 'inativo') return false;
  const r = USER_ROLES.includes(role) ? role : 'operador';
  switch (action) {
    case 'view_configuracoes':
    case 'edit_brand':
    case 'edit_design':
    case 'edit_categories':
    case 'manage_operadores':
      return r === 'super_admin' || r === 'brand_admin';
    case 'edit_services':
    case 'manage_all_users':
      return r === 'super_admin';
    default:
      return false;
  }
}

/**
 * Verifica se o usuário (com dado papel) pode acessar uma view levando em conta
 * tanto seu perfil (RBAC) quanto os serviços habilitados da brand.
 * @param {string} role - Perfil do usuário.
 * @param {Object} settings - Configurações da brand.
 * @param {string} viewKey - Id da view ('dashboard', 'orders', 'configuracoes', etc.).
 * @returns {boolean}
 */
export function canAccessView(role, settings, viewKey) {
  if (role === 'inativo') return false;
  const r = USER_ROLES.includes(role) ? role : 'operador';

  if (viewKey === 'configuracoes') {
    return canPerformAction(r, 'view_configuracoes');
  }

  if (!isServiceEnabled(settings, viewKey)) {
    return false;
  }

  if (r === 'operador') {
    return OPERADOR_ALLOWED_VIEWS.has(viewKey);
  }

  return true;
}

/**
 * Retorna a primeira view acessível para um usuário (para redirecionamento seguro).
 * @param {string} role - Perfil do usuário.
 * @param {Object} settings - Configurações da brand.
 * @returns {string} Id da primeira view acessível.
 */
export function getFirstAccessibleView(role, settings) {
  const order = ['dashboard', 'orders', 'estoque', 'produtos', 'clientes', 'compras', 'inventario', 'precificacao', 'financeiro', 'configuracoes'];
  return order.find((v) => canAccessView(role, settings, v)) || 'orders';
}

/* ---------- Helpers de Categorias Dinâmicas ---------- */

/** Retorna apenas as categorias ativas da brand. */
export function getActiveCategories(settings) {
  return normalizeBrandSettings(settings).categorias.filter((c) => c.ativo !== false);
}

/** Retorna os nomes das categorias ativas (substitui PRODUCT_TYPES estático). */
export function getCategoryNames(settings) {
  return getActiveCategories(settings).map((c) => c.nome);
}

/** Localiza uma categoria pelo nome (case-insensitive). */
export function getCategoryByName(settings, name) {
  const target = String(name || '').trim().toLowerCase();
  if (!target) return null;
  return normalizeBrandSettings(settings).categorias.find((c) => c.nome.toLowerCase() === target) || null;
}

/** Indica se a categoria exige seleção de tamanho (ex.: Bolo Inteiro / Bolo Naked). */
export function categoryUsesSize(settings, name) {
  const cat = getCategoryByName(settings, name);
  return Boolean(cat && cat.usaTamanho);
}

/** Indica se a categoria é sob encomenda (sem trava de pronta entrega). */
export function categoryIsSobEncomenda(settings, name) {
  const cat = getCategoryByName(settings, name);
  return Boolean(cat && cat.sobEncomenda);
}

/** Retorna os tamanhos válidos para uma categoria (ou lista padrão). */
export function getCategorySizes(settings, name) {
  const cat = getCategoryByName(settings, name);
  if (cat && Array.isArray(cat.tamanhos) && cat.tamanhos.length > 0) {
    return cat.tamanhos;
  }
  return ['Mini', 'PP', 'P', 'M', 'G', 'GG', 'Bento Cake', 'Coração'];
}

/** Encontra a definição de fonte pelo id. */
export function getFontOption(fontId) {
  return FONT_OPTIONS.find((f) => f.id === fontId) || FONT_OPTIONS[0];
}

/**
 * Resolve o segmento efetivo da brand ('confeitaria' | 'hamburgueria' | 'generico').
 * Quando não definido explicitamente em identidade.segmento, infere pelas categorias ativas
 * para manter 100% de compatibilidade com Punk Bolos e Pomeo Burguer já provisionadas.
 * @param {Object} settings - Configurações da brand.
 * @returns {'confeitaria'|'hamburgueria'|'generico'}
 */
export function getBrandSegment(settings) {
  const norm = normalizeBrandSettings(settings);
  const explicit = norm.identidade && norm.identidade.segmento;
  if (explicit && BUSINESS_SEGMENTS[explicit]) {
    return explicit;
  }
  const active = getActiveCategories(norm);
  if (active.some((c) => /burger|hamb/i.test(c.nome))) {
    return 'hamburgueria';
  }
  if (active.some((c) => c.nome === 'Bolo Inteiro' || c.nome === 'Bolo Naked')) {
    return 'confeitaria';
  }
  return 'generico';
}

/**
 * Retorna o pacote completo de capacidades comportamentais da vertente ativa.
 * @param {Object} settings - Configurações da brand.
 * @returns {Object}
 */
export function getBrandCapabilities(settings) {
  const segId = getBrandSegment(settings);
  const seg = BUSINESS_SEGMENTS[segId] || BUSINESS_SEGMENTS.generico;
  return {
    segmento: seg.id,
    segmentoLabel: seg.label,
    ...seg.capabilities,
    donenessOptions: [...seg.donenessOptions],
    quickRemovalTags: [...seg.quickRemovalTags],
  };
}

/**
 * Indica se determinada categoria aceita modificadores de item (adicionais, remoções, obs).
 * Exclui bebidas, adicionais puros e decorações para manter o fluxo enxuto.
 * @param {Object} settings - Configurações da brand.
 * @param {string} categoryName - Nome da categoria (ex.: 'Burger', 'Porção', 'Bebida').
 * @returns {boolean}
 */
export function categorySupportsModifiers(settings, categoryName) {
  const caps = getBrandCapabilities(settings);
  if (!caps.itemModifiers) return false;
  const name = String(categoryName || '').trim().toLowerCase();
  if (!name) return false;
  if (/bebida|adicional|decora|sobremesa/.test(name)) return false;
  return true;
}

/**
 * Indica se determinada categoria exibe seletor de Ponto da Carne (ex.: Burger / Combo).
 * @param {Object} settings - Configurações da brand.
 * @param {string} categoryName - Nome da categoria.
 * @returns {boolean}
 */
export function categorySupportsMeatDoneness(settings, categoryName) {
  const caps = getBrandCapabilities(settings);
  if (!caps.meatDoneness) return false;
  return /burger|hamb|combo|lanche|carne|smash/i.test(String(categoryName || ''));
}

/**
 * Indica se a brand utiliza o fluxo de bolo personalizado ("Monte seu Bolo").
 * Ativo apenas em confeitarias que possuam categoria ativa "Bolo Inteiro" ou "Bolo Naked".
 * @param {Object} settings - Configurações da brand.
 * @returns {boolean}
 */
export function brandHasCakeWizard(settings) {
  const caps = getBrandCapabilities(settings);
  if (!caps.cakeWizard) return false;
  const active = getActiveCategories(settings);
  return active.some((c) => c.nome === 'Bolo Inteiro' || c.nome === 'Bolo Naked');
}

/**
 * Retorna as categorias principais exibidas nos cards, abas e rankings do Dashboard.
 * Exclui categorias auxiliares (Adicional, Decoração) e agrupa Bolo Naked em Bolo Inteiro.
 * @param {Object} settings - Configurações da brand.
 * @returns {Array<Object>} Lista de categorias principais.
 */
export function getDashboardCategories(settings) {
  const active = getActiveCategories(settings);
  const filtered = active.filter(
    (c) => c.nome !== 'Adicional' && c.nome !== 'Decoração' && c.nome !== 'Bolo Naked'
  );
  return filtered.length > 0 ? filtered : active;
}

/**
 * Indica se a brand ativou a baixa automática de estoque do Inventário pela Ficha Técnica.
 * @param {Object} settings - Configurações da brand.
 * @returns {boolean}
 */
export function isAutoInventoryDeductionEnabled(settings) {
  const s = normalizeBrandSettings(settings);
  return Boolean(s.identidade && s.identidade.baixaAutomaticaEstoque);
}
