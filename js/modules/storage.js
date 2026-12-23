/* ============================================================
   STORAGE.JS — Camada de dados
   ------------------------------------------------------------
   Ponto único de acesso aos dados. Os módulos continuam lendo de
   forma SÍNCRONA (cache em memória); a persistência é transparente:

   - ONLINE (Supabase configurado): os dados são sincronizados com
     a nuvem. As escritas em lote (save/saveProducts) são aplicadas
     ao cache na hora e enviadas ao banco de forma diferencial
     (só cria/atualiza/exclui o que mudou).
   - OFFLINE (sem configuração): fallback para o LocalStorage
     (comportamento original).

   init() carrega os dados da nuvem ao abrir o app. Na primeira
   execução com o Supabase vazio, os dados antigos do LocalStorage
   são enviados automaticamente (migração única).
   ============================================================ */

import * as supabase from './supabase.js';
import * as brandConfig from './brandConfig.js';
import * as apiClient from './apiClient.js';
import * as costSettings from './costSettings.js';

/** Chaves do LocalStorage (usadas offline e para a configuração). */
const PEDIDOS_KEY = 'punkbolos.pedidos';
const PRODUTOS_KEY = 'punkbolos.produtos';
const PRODUCOES_KEY = 'punkbolos.producao';
const INSUMOS_KEY = 'punkbolos.insumos';
const PRECIFICACOES_KEY = 'punkbolos.precificacoes';
const BASES_KEY = 'punkbolos.bases';
const COMPRAS_KEY = 'punkbolos.compras';
const CUSTOMERS_KEY = 'punkbolos.clientes';
const CONFIG_KEY = 'punkbolos.config';
const BRAND_SETTINGS_KEY = 'punkbolos.brand_settings';
const USER_ROLE_KEY = 'punkbolos.user_role';
const GEMINI_KEY_STORAGE = 'punkbolos.gemini_key';

/** Caches em memória (null = ainda não carregado). */
let ordersCache = null;
let productsCache = null;
let productionsCache = null;
let insumosCache = null;
let precificacoesCache = null;
let basesCache = null;
let purchasesCache = null;
let customersCache = null;
let brandSettingsCache = null;
let currentUserRoleCache = null;
let currentUserProfileCache = null;
let userRolesCache = [];
let accessLogsCache = [];
let lastAccessByEmailCache = {};

/**
 * Snapshots do ÚLTIMO estado sincronizado com a nuvem.
 * A UI muta o cache ANTES de chamar save(), então a comparação
 * para saber o que inserir/atualizar/excluir é feita contra esses
 * snapshots (nunca contra o próprio cache, que já foi alterado).
 */
let ordersSynced = [];
let productsSynced = [];
let productionsSynced = [];
let insumosSynced = [];
let precificacoesSynced = [];
let customersSynced = [];
let purchasesSynced = [];

/** true quando conectado ao Supabase (escritas vão para a nuvem). */
let online = false;

/** Callback de erros de sincronização (setado por app.js para exibir toast). */
let onError = null;

/** Callback opcional disparado quando a carga secundária em background conclui. */
let onSecondaryReady = null;

/**
 * Registra um callback para erros de sincronização com a nuvem.
 * @param {Function} cb - Função chamada com a mensagem de erro.
 */
export function setErrorHandler(cb) {
  onError = cb;
}

/**
 * Registra callback chamado quando dados secundários (insumos, precificações, clientes, compras) terminam de sincronizar.
 * @param {Function|null} cb
 */
export function setSecondarySyncHandler(cb) {
  onSecondaryReady = typeof cb === 'function' ? cb : null;
}

/** Reporta um erro de sincronização (não lança). */
function reportError(context, message) {
  if (typeof onError === 'function') {
    onError(`${context}: ${message}`);
  }
}

/** Clona estruturas JSON-safe com structuredClone nativo (fallback para JSON). */
function cloneData(value) {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch {
      // fallback abaixo
    }
  }
  return JSON.parse(JSON.stringify(value));
}

/** Retorna data ISO YYYY-MM-DD de N dias atrás (horário local). */
function isoDaysAgo(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/* ---------- Configurações (tema, por dispositivo) ---------- */

/**
 * Lê a configuração do app (ex.: tema).
 * @returns {Object} Configuração atual.
 */
export function loadConfig() {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/**
 * Salva a configuração do app.
 * @param {Object} config - Objeto de configuração parcial.
 */
export function saveConfig(config) {
  const current = loadConfig();
  localStorage.setItem(CONFIG_KEY, JSON.stringify({ ...current, ...config }));
}

/* ---------- Migração de formatos antigos ---------- */

/**
 * Converte um pedido de um formato antigo para o formato atual,
 * em que CADA ITEM carrega seu próprio produto (tipoProduto) e
 * tamanho (só para bolo). Pedidos já no formato atual passam
 * intactos.
 * @param {Object} order - Pedido bruto.
 * @returns {Object} Pedido normalizado.
 */
function migrateOrder(order) {
  if (!order || typeof order !== 'object') {
    return order;
  }

  const legacy = { ...order };
  const legacyType = legacy.tipoProduto || 'Fatia';
  const legacySize =
    legacy.tipoProduto === 'Bolo Inteiro' || legacy.tipoProduto === 'Bolo Naked' ? legacy.tamanho || '' : '';

  let items;
  const obsLower = String(legacy.observacoes || '').toLowerCase();

  if (Array.isArray(legacy.itens)) {
    items = legacy.itens.map((item) => {
      let type = item.tipoProduto;
      const rawSabor = String(item.sabor || '').toLowerCase();
      const rawTamanho = String(item.tamanho || '').trim();
      const isCakeInObs = obsLower.includes('[bolo:') && (rawSabor ? obsLower.includes(rawSabor) : true);

      if (!type || type === 'Fatia') {
        if (/\bnaked\b/i.test(rawSabor) || (isCakeInObs && obsLower.includes('naked'))) type = 'Bolo Naked';
        else if (/\bbolo\b/i.test(rawSabor) || rawTamanho || isCakeInObs) type = 'Bolo Inteiro';
        else if (/\b(decor|papel\s+arroz|granulado|confeito|glitter|topo)\b/i.test(rawSabor)) type = 'Decoração';
        else if (/\badicional\b/i.test(rawSabor)) type = 'Adicional';
        else if (/\bpunkitos\b/i.test(rawSabor)) type = 'Punkitos';
        else type = type || legacyType;
      }

      let tamanho = item.tamanho != null ? item.tamanho : (type === 'Bolo Inteiro' || type === 'Bolo Naked' ? legacySize : '');
      if ((type === 'Bolo Inteiro' || type === 'Bolo Naked') && !tamanho) {
        const matchSize = (item.sabor + ' ' + obsLower).match(/\b(Mini|PP|P|M|G|GG|Bento Cake|Coração)\b/i);
        tamanho = matchSize ? matchSize[1] : (legacySize || 'P');
      }

      return {
        produtoId: item.produtoId ? String(item.produtoId) : '',
        tipoProduto: type,
        tamanho: tamanho,
        sabor: item.sabor || '',
        quantidade: Number(item.quantidade) || 0,
        valorUnitario: Number(item.valorUnitario) || 0,
      };
    });
  } else {
    let type = legacyType;
    const rawSabor = String(legacy.sabor || '').toLowerCase();
    const rawTamanho = String(legacy.tamanho || '').trim();
    const isCakeInObs = obsLower.includes('[bolo:') && (rawSabor ? obsLower.includes(rawSabor) : true);

    if (!type || type === 'Fatia') {
      if (/\bnaked\b/i.test(rawSabor) || (isCakeInObs && obsLower.includes('naked'))) type = 'Bolo Naked';
      else if (/\bbolo\b/i.test(rawSabor) || rawTamanho || isCakeInObs) type = 'Bolo Inteiro';
      else if (/\b(decor|papel\s+arroz|granulado|confeito|glitter|topo)\b/i.test(rawSabor)) type = 'Decoração';
      else if (/\badicional\b/i.test(rawSabor)) type = 'Adicional';
      else if (/\bpunkitos\b/i.test(rawSabor)) type = 'Punkitos';
    }

    let tamanho = legacyType === 'Bolo Inteiro' || legacyType === 'Bolo Naked' ? legacySize : '';
    if ((type === 'Bolo Inteiro' || type === 'Bolo Naked') && !tamanho) {
      const matchSize = (legacy.sabor + ' ' + obsLower).match(/\b(Mini|PP|P|M|G|GG|Bento Cake|Coração)\b/i);
      tamanho = matchSize ? matchSize[1] : (legacySize || 'P');
    }

    items = [
      {
        produtoId: legacy.produtoId ? String(legacy.produtoId) : '',
        tipoProduto: type,
        tamanho: tamanho,
        sabor: legacy.sabor || '',
        quantidade: Number(legacy.quantidade) || 0,
        valorUnitario: Number(legacy.valorUnitario) || 0,
      },
    ];
  }

  delete legacy.sabor;
  delete legacy.valorUnitario;
  delete legacy.tipoProduto;
  delete legacy.tamanho;
  // Pedidos antigos/históricos não consomem estoque (recurso novo).
  if (legacy.consomeEstoque == null) {
    legacy.consomeEstoque = false;
  }
  const allItens = Array.isArray(items) ? items : [];
  const meta = allItens.find((i) => i && i._meta) || {};
  legacy.desconto = legacy.desconto != null ? (Number(legacy.desconto) || 0) : (Number(meta.desconto) || 0);
  legacy.itens = allItens.filter((i) => !i || !i._meta);
  return legacy;
}

/**
 * Converte um produto de um formato antigo para o formato atual.
 * Formato antigo: { nome, tipoProduto, tamanho, sabor, preco }
 * Formato atual:  { titulo, tipoProduto, tamanho, valor, detalhes }
 * @param {Object} product - Produto bruto.
 * @returns {Object} Produto normalizado.
 */
function migrateProduct(product) {
  if (!product || typeof product !== 'object') {
    return product;
  }
  const rawTit = String(product.titulo != null ? product.titulo : product.nome || '').trim();
  const rawLower = rawTit.toLowerCase();
  const rawTipo = String(product.tipoProduto || product.tipo || '').trim();
  let tipoProduto = rawTipo;

  if (!tipoProduto || tipoProduto === 'Fatia') {
    if (/\bnaked\b/i.test(rawLower)) {
      tipoProduto = 'Bolo Naked';
    } else if (/\bbolo\b/i.test(rawLower) || product.tamanho) {
      tipoProduto = 'Bolo Inteiro';
    } else if (/\b(decor|papel\s+arroz|granulado|confeito|glitter|topo)\b/i.test(rawLower)) {
      tipoProduto = 'Decoração';
    } else if (/\badicional\b/i.test(rawLower)) {
      tipoProduto = 'Adicional';
    } else if (/\bpunkitos\b/i.test(rawLower)) {
      tipoProduto = 'Punkitos';
    } else if (/\b(brigadeiro|beijinho|docinho|trufa|bombom|cajuzinho|bicho\s+de\s+pe)\b/i.test(rawLower)) {
      tipoProduto = 'Docinho';
    }
  }

  if (!tipoProduto) {
    const brandCats = brandConfig.getCategoryNames(brandSettingsCache || readLocalBrandSettings());
    tipoProduto = brandCats[0] || 'Fatia';
  }

  const isCake = tipoProduto === 'Bolo Inteiro' || tipoProduto === 'Bolo Naked';
  const rawTamanho = String(product.tamanho || '').trim();
  let tamanho = rawTamanho;
  if (isCake && !tamanho) {
    const matchSize = rawTit.match(/\b(Mini|PP|P|M|G|GG|Bento Cake|Coração)\b/i);
    tamanho = matchSize ? matchSize[1] : 'P';
  }

  const parts = [product.tamanho, product.sabor].filter(Boolean).join(' · ');
  return {
    id: product.id,
    titulo: rawTit,
    tipoProduto,
    tamanho,
    valor: Number(product.valor != null ? product.valor : product.preco) || 0,
    detalhes: String(product.detalhes != null ? product.detalhes : parts).trim(),
    controlaEstoque: Boolean(product.controlaEstoque),
    imagemUrl: String(product.imagemUrl || product.imagem_url || '').trim(),
  };
}

/** Lê os pedidos do LocalStorage com migração automática. */
function readLocalOrders() {
  try {
    const raw = localStorage.getItem(PEDIDOS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.map(migrateOrder) : [];
  } catch {
    return [];
  }
}

/** Lê os produtos do LocalStorage com migração automática. */
function readLocalProducts() {
  try {
    const raw = localStorage.getItem(PRODUTOS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.map(migrateProduct) : [];
  } catch {
    return [];
  }
}

/** Normaliza uma produção carregada (guarda contra formatos antigos). */
function normalizeProduction(production) {
  if (!production || typeof production !== 'object') {
    return production;
  }
  return {
    id: production.id,
    produtoId: String(production.produtoId || ''),
    quantidade: Number(production.quantidade) || 0,
    data: production.data || '',
    observacao: String(production.observacao || '').trim(),
  };
}

/** Lê as produções do LocalStorage. */
function readLocalProductions() {
  try {
    const raw = localStorage.getItem(PRODUCOES_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.map(normalizeProduction) : [];
  } catch {
    return [];
  }
}

/** Normaliza um insumo carregado (guarda contra formatos antigos e preserva estoque/código). */
function normalizeInsumo(insumo) {
  if (!insumo || typeof insumo !== 'object') {
    return insumo;
  }
  const allCompras = Array.isArray(insumo.compras) ? insumo.compras : [];
  const meta = allCompras.find((c) => c && c._meta) || {};
  const compras = allCompras
    .filter((c) => !c || !c._meta)
    .map((c) => ({
      id: c.id,
      data: c.data || '',
      custoTotal: Number(c.custoTotal) || 0,
      quantidadeCompra: Number(c.quantidadeCompra) || 0,
    }));

  const estoqueAtual = insumo.estoqueAtual != null
    ? Number(insumo.estoqueAtual)
    : (meta.estoqueAtual != null ? Number(meta.estoqueAtual) : 0);
  const rawMin = insumo.estoqueMinimo !== undefined ? insumo.estoqueMinimo : meta.estoqueMinimo;
  const estoqueMinimo = rawMin != null && rawMin !== '' ? Number(rawMin) : null;
  const rawPeso = insumo.pesoPorUnidade !== undefined ? insumo.pesoPorUnidade : meta.pesoPorUnidade;
  const pesoPorUnidade = rawPeso != null && rawPeso !== '' && Number(rawPeso) > 0 ? Number(rawPeso) : null;

  return {
    id: insumo.id,
    codigo: String(insumo.codigo || meta.codigo || '').trim(),
    nome: String(insumo.nome || '').trim(),
    unidade: String(insumo.unidade || 'unidade').trim(),
    descricao: String(insumo.descricao || '').trim(),
    estoqueAtual: Number.isFinite(estoqueAtual) ? estoqueAtual : 0,
    estoqueMinimo: estoqueMinimo != null && Number.isFinite(estoqueMinimo) ? estoqueMinimo : null,
    pesoPorUnidade: pesoPorUnidade != null && Number.isFinite(pesoPorUnidade) ? pesoPorUnidade : null,
    compras,
  };
}

/** Lê os insumos do LocalStorage. */
function readLocalInsumos() {
  try {
    const raw = localStorage.getItem(INSUMOS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.map(normalizeInsumo) : [];
  } catch {
    return [];
  }
}

/** Normaliza uma precificação carregada (guarda contra formatos antigos). */
function normalizePrecificacao(receita) {
  if (!receita || typeof receita !== 'object') {
    return receita;
  }
  return {
    id: receita.id,
    produtoId: String(receita.produtoId || '').trim(),
    itens: Array.isArray(receita.itens)
      ? receita.itens
          .filter((i) => !i || !i._meta)
          .map((i) => {
            const out = {
              insumoId: String(i.insumoId || '').trim(),
              baseId: String(i.baseId || '').trim(),
              quantidade: Number(i.quantidade) || 0,
            };
            if (i.unidadeUso) out.unidadeUso = String(i.unidadeUso).trim();
            return out;
          })
      : [],
    margem: Number(receita.lucroLiquidoDesejado != null ? receita.lucroLiquidoDesejado : (receita.lucro_liquido_desejado != null ? receita.lucro_liquido_desejado : (receita.margem || 25))),
    multiplicador: Number(receita.tempoPreparoMinutos != null ? receita.tempoPreparoMinutos : (receita.tempo_preparo_minutos != null ? receita.tempo_preparo_minutos : (receita.multiplicador || 30))),
    tempoPreparoMinutos: Number(receita.tempoPreparoMinutos != null ? receita.tempoPreparoMinutos : (receita.tempo_preparo_minutos != null ? receita.tempo_preparo_minutos : (receita.multiplicador || 30))),
    lucroLiquidoDesejado: Number(receita.lucroLiquidoDesejado != null ? receita.lucroLiquidoDesejado : (receita.lucro_liquido_desejado != null ? receita.lucro_liquido_desejado : (receita.margem || 25))),
    precoAlvo: (receita.precoAlvo != null && receita.precoAlvo !== '' && Number(receita.precoAlvo) > 0)
      ? Number(receita.precoAlvo)
      : ((receita.preco_alvo != null && receita.preco_alvo !== '' && Number(receita.preco_alvo) > 0) ? Number(receita.preco_alvo) : null),
    rendimento: Number(receita.rendimento) || 0,
    embalagem: Number(receita.embalagem) || 0,
    custoAdicional: Number(receita.custoAdicional) || 0,
    custoAdicionalObs: String(receita.custoAdicionalObs || '').trim(),
    dataCalculo: receita.dataCalculo || '',
    custoIngredientes: Number(receita.custoIngredientes) || 0,
    custoPorUnidade: Number(receita.custoPorUnidade) || 0,
  };
}

/** Normaliza uma base carregada (guarda contra formatos antigos). */
function normalizeBase(base) {
  if (!base || typeof base !== 'object') {
    return base;
  }
  const allComps = Array.isArray(base.componentes) ? base.componentes : [];
  const meta = allComps.find((c) => c && c._meta) || {};
  const rawPeso = base.pesoPorUnidade !== undefined ? base.pesoPorUnidade : meta.pesoPorUnidade;
  const pesoPorUnidade = rawPeso != null && rawPeso !== '' && Number(rawPeso) > 0 ? Number(rawPeso) : null;

  return {
    id: base.id,
    codigo: String(base.codigo || '').trim(),
    nome: String(base.nome || '').trim(),
    descricao: String(base.descricao || '').trim(),
    rendimento: Number(base.rendimento) || 0,
    rendimentoUnidade: String(base.rendimentoUnidade || 'un').trim(),
    estoqueAtual: Number(base.estoqueAtual) || 0,
    estoqueMinimo: base.estoqueMinimo != null && base.estoqueMinimo !== '' ? Number(base.estoqueMinimo) : null,
    pesoPorUnidade: pesoPorUnidade != null && Number.isFinite(pesoPorUnidade) ? pesoPorUnidade : null,
    componentes: allComps
      .filter((c) => c && !c._meta)
      .map((c) => ({
        insumoId: String(c.insumoId || ''),
        quantidade: Number(c.quantidade) || 0,
      })),
  };
}

/** Lê as bases do LocalStorage. */
function readLocalBases() {
  try {
    const raw = localStorage.getItem(BASES_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.map(normalizeBase) : [];
  } catch {
    return [];
  }
}

/** Lê as compras do LocalStorage. */
function readLocalPurchases() {
  try {
    const raw = localStorage.getItem(COMPRAS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** Lê as precificações do LocalStorage. */
function readLocalPrecificacoes() {
  try {
    const raw = localStorage.getItem(PRECIFICACOES_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.map(normalizePrecificacao) : [];
  } catch {
    return [];
  }
}

/** Normaliza um cliente carregado. */
function normalizeCustomer(customer) {
  if (!customer || typeof customer !== 'object') {
    return customer;
  }
  return {
    id: customer.id,
    nome: String(customer.nome || '').trim(),
    contato: String(customer.contato || '').trim(),
    dataNascimento: customer.dataNascimento || customer.data_nascimento || '',
    endereco: String(customer.endereco || '').trim(),
    observacoes: String(customer.observacoes || '').trim(),
  };
}

/** Lê os clientes do LocalStorage. */
function readLocalCustomers() {
  try {
    const raw = localStorage.getItem(CUSTOMERS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.map(normalizeCustomer) : [];
  } catch {
    return [];
  }
}

/* ---------- Mapeamento para o banco (snake_case) ---------- */

/** Pedido (app) → linha do banco. */
function toOrderRow(order) {
  const rawItens = Array.isArray(order.itens) ? order.itens.filter((i) => !i || !i._meta) : [];
  const metaObj = order.desconto > 0 ? [{ _meta: true, desconto: Number(order.desconto) }] : [];
  return {
    id: order.id,
    numero: order.numero,
    data: order.data || null,
    cliente: order.cliente || '',
    contato: order.contato || '',
    itens: [...rawItens, ...metaObj],
    quantidade: Number(order.quantidade) || 0,
    valor_total: Number(order.valorTotal) || 0,
    status: order.status || 'Pendente',
    pagamento: order.pagamento || 'PIX',
    entrega: order.entrega || 'Retirada',
    observacoes: order.observacoes || '',
    consome_estoque: Boolean(order.consomeEstoque),
  };
}

/** Linha do banco → pedido (app). */
function fromOrderRow(row) {
  const allItens = Array.isArray(row.itens) ? row.itens : [];
  const meta = allItens.find((i) => i && i._meta) || {};
  const itens = allItens.filter((i) => !i || !i._meta);
  const desconto = meta.desconto != null ? Number(meta.desconto) : (row.desconto != null ? Number(row.desconto) : 0);

  return {
    id: row.id,
    numero: Number(row.numero) || 0,
    data: row.data || '',
    cliente: row.cliente || '',
    contato: row.contato || '',
    itens: itens,
    quantidade: Number(row.quantidade) || 0,
    desconto: desconto,
    valorTotal: Number(row.valor_total) || 0,
    status: row.status || 'Pendente',
    pagamento: row.pagamento || 'PIX',
    entrega: row.entrega || 'Retirada',
    observacoes: row.observacoes || '',
    consomeEstoque: Boolean(row.consome_estoque),
  };
}

/** Produto (app) → linha do banco (inclui imagem_url apenas quando usada ou limpa). */
function toProductRow(product, includeEmptyImage = false) {
  const row = {
    id: product.id,
    titulo: product.titulo || '',
    tipo_produto: product.tipoProduto || brandConfig.getCategoryNames(getBrandSettings())[0] || 'Produto',
    tamanho: product.tamanho || '',
    valor: Number(product.valor) || 0,
    detalhes: product.detalhes || '',
    controla_estoque: Boolean(product.controlaEstoque),
  };
  const img = String(product.imagemUrl || '').trim();
  if (img || includeEmptyImage) {
    row.imagem_url = img;
  }
  return row;
}

/** Linha do banco → produto (app). */
function fromProductRow(row) {
  return {
    id: row.id,
    titulo: row.titulo || '',
    tipoProduto: row.tipo_produto || brandConfig.getCategoryNames(getBrandSettings())[0] || 'Produto',
    tamanho: row.tamanho || '',
    valor: Number(row.valor) || 0,
    detalhes: row.detalhes || '',
    controlaEstoque: Boolean(row.controla_estoque),
    imagemUrl: String(row.imagem_url || '').trim(),
  };
}

/** Produção (app) → linha do banco. */
function toProductionRow(production) {
  return {
    id: production.id,
    produto_id: production.produtoId || '',
    quantidade: Number(production.quantidade) || 0,
    data: production.data || null,
    observacao: production.observacao || '',
  };
}

/** Linha do banco → produção (app). */
function fromProductionRow(row) {
  return {
    id: row.id,
    produtoId: row.produto_id || '',
    quantidade: Number(row.quantidade) || 0,
    data: row.data || '',
    observacao: row.observacao || '',
  };
}

/** Insumo (app) → linha do banco (compras + metadados de estoque/conversão embutidos em JSONB). */
export function toInsumoRow(insumo) {
  const rawCompras = Array.isArray(insumo.compras) ? insumo.compras.filter((c) => !c || !c._meta) : [];
  const rawPeso = insumo.pesoPorUnidade != null && insumo.pesoPorUnidade !== '' && Number(insumo.pesoPorUnidade) > 0
    ? Number(insumo.pesoPorUnidade)
    : null;
  const metaObj = {
    _meta: true,
    codigo: String(insumo.codigo || '').trim(),
    estoqueAtual: Number(insumo.estoqueAtual) || 0,
    estoqueMinimo: insumo.estoqueMinimo != null && insumo.estoqueMinimo !== '' ? Number(insumo.estoqueMinimo) : null,
    pesoPorUnidade: rawPeso,
  };
  return {
    id: insumo.id,
    nome: insumo.nome || '',
    unidade: insumo.unidade || 'unidade',
    descricao: insumo.descricao || '',
    compras: [...rawCompras, metaObj],
  };
}

/** Linha do banco → insumo (app). */
export function fromInsumoRow(row) {
  const allCompras = Array.isArray(row.compras) ? row.compras : [];
  const meta = allCompras.find((c) => c && c._meta) || {};
  const compras = allCompras.filter((c) => !c || !c._meta);

  const estoqueAtual = meta.estoqueAtual != null
    ? Number(meta.estoqueAtual)
    : (row.estoque_atual != null ? Number(row.estoque_atual) : 0);
  const rawMin = meta.estoqueMinimo !== undefined ? meta.estoqueMinimo : row.estoque_minimo;
  const estoqueMinimo = rawMin != null && rawMin !== '' ? Number(rawMin) : null;
  const rawPeso = meta.pesoPorUnidade !== undefined ? meta.pesoPorUnidade : row.peso_por_unidade;
  const pesoPorUnidade = rawPeso != null && rawPeso !== '' && Number(rawPeso) > 0 ? Number(rawPeso) : null;

  return {
    id: row.id,
    codigo: String(meta.codigo || row.codigo || '').trim(),
    nome: row.nome || '',
    unidade: row.unidade || 'unidade',
    descricao: row.descricao || '',
    estoqueAtual: Number.isFinite(estoqueAtual) ? estoqueAtual : 0,
    estoqueMinimo: estoqueMinimo != null && Number.isFinite(estoqueMinimo) ? estoqueMinimo : null,
    pesoPorUnidade: pesoPorUnidade != null && Number.isFinite(pesoPorUnidade) ? pesoPorUnidade : null,
    compras,
  };
}

/** Precificação (app) → linha do banco (itens embutidos em JSONB). */
function toPrecificacaoRow(receita) {
  const lucro = Number(receita.lucroLiquidoDesejado != null ? receita.lucroLiquidoDesejado : receita.margem) || 25;
  const tempo = Number(receita.tempoPreparoMinutos != null ? receita.tempoPreparoMinutos : receita.multiplicador) || 30;
  const precoAlvoVal = receita.precoAlvo != null && receita.precoAlvo !== '' ? Number(receita.precoAlvo) : null;

  const rawItens = Array.isArray(receita.itens) ? receita.itens.filter((i) => !i || !i._meta) : [];
  const metaObj = {
    _meta: true,
    tempoPreparoMinutos: tempo,
    lucroLiquidoDesejado: lucro,
    precoAlvo: precoAlvoVal != null && Number.isFinite(precoAlvoVal) && precoAlvoVal > 0 ? precoAlvoVal : null,
  };

  return {
    id: receita.id,
    produto_id: receita.produtoId || '',
    itens: [...rawItens, metaObj],
    margem: lucro,
    multiplicador: tempo,
    rendimento: Number(receita.rendimento) || 0,
    embalagem: Number(receita.embalagem) || 0,
    custo_adicional: Number(receita.custoAdicional) || 0,
    custo_adicional_obs: receita.custoAdicionalObs || '',
    data_calculo: receita.dataCalculo || null,
    custo_ingredientes: Number(receita.custoIngredientes) || 0,
    custo_por_unidade: Number(receita.custoPorUnidade) || 0,
  };
}

/** Linha do banco → precificação (app). */
function fromPrecificacaoRow(row) {
  const allItens = Array.isArray(row.itens) ? row.itens : [];
  const meta = allItens.find((i) => i && i._meta) || {};
  const itens = allItens.filter((i) => !i || !i._meta);

  const lucro = meta.lucroLiquidoDesejado != null
    ? Number(meta.lucroLiquidoDesejado)
    : (row.lucro_liquido_desejado != null ? Number(row.lucro_liquido_desejado) : (Number(row.margem) || 25));

  const tempo = meta.tempoPreparoMinutos != null
    ? Number(meta.tempoPreparoMinutos)
    : (row.tempo_preparo_minutos != null ? Number(row.tempo_preparo_minutos) : (Number(row.multiplicador) || 30));

  const precoAlvo = meta.precoAlvo != null
    ? Number(meta.precoAlvo)
    : (row.preco_alvo != null ? Number(row.preco_alvo) : null);

  return {
    id: row.id,
    produtoId: row.produto_id || '',
    itens,
    margem: lucro,
    multiplicador: tempo,
    tempoPreparoMinutos: tempo,
    lucroLiquidoDesejado: lucro,
    precoAlvo: precoAlvo != null && Number.isFinite(precoAlvo) && precoAlvo > 0 ? precoAlvo : null,
    rendimento: Number(row.rendimento) || 0,
    embalagem: Number(row.embalagem) || 0,
    custoAdicional: Number(row.custo_adicional) || 0,
    custoAdicionalObs: row.custo_adicional_obs || '',
    dataCalculo: row.data_calculo || '',
    custoIngredientes: Number(row.custo_ingredientes) || 0,
    custoPorUnidade: Number(row.custo_por_unidade) || 0,
  };
}

/** Cliente (app) → linha do banco. */
function toCustomerRow(customer) {
  const end = customer.endereco;
  let endStr = '';
  if (typeof end === 'object' && end !== null) {
    if (end.logradouro) {
      endStr = `${end.logradouro}, ${end.numero || 'S/N'}${end.complemento ? ' - ' + end.complemento : ''} - ${end.bairro || ''}, ${end.cidade || ''} - ${end.uf || ''} (CEP: ${end.cep || ''})${end.referencia ? ' | Ref: ' + end.referencia : ''}`;
    } else {
      endStr = JSON.stringify(end);
    }
  } else {
    endStr = String(end || '').trim();
  }

  return {
    id: customer.id,
    nome: customer.nome || '',
    contato: customer.contato || '',
    data_nascimento: customer.dataNascimento || null,
    endereco: endStr,
    observacoes: customer.observacoes || '',
  };
}

/** Linha do banco → cliente (app). */
function fromCustomerRow(row) {
  return {
    id: row.id,
    nome: row.nome || '',
    contato: row.contato || '',
    dataNascimento: row.data_nascimento || '',
    endereco: row.endereco || '',
    observacoes: row.observacoes || '',
  };
}

/** Compra (app) → linha do banco. */
export function toPurchaseRow(purchase) {
  return {
    id: purchase.id,
    codigo: purchase.codigo || '',
    data: purchase.data || '',
    fornecedor: purchase.fornecedor || '',
    forma_pagamento: purchase.formaPagamento || 'PIX',
    observacoes: purchase.observacoes || '',
    itens: Array.isArray(purchase.itens) ? purchase.itens : [],
    valor_total: Number(purchase.valorTotal) || 0,
    created_at: purchase.createdAt || new Date().toISOString(),
  };
}

/** Linha do banco → compra (app). */
export function fromPurchaseRow(row) {
  return {
    id: row.id,
    codigo: row.codigo || '',
    data: row.data || '',
    fornecedor: row.fornecedor || '',
    formaPagamento: row.forma_pagamento || 'PIX',
    observacoes: row.observacoes || '',
    itens: Array.isArray(row.itens) ? row.itens : [],
    valorTotal: Number(row.valor_total) || 0,
    createdAt: row.created_at || '',
  };
}

/* ---------- Leitura síncrona (cache) ---------- */

/**
 * Lê todos os pedidos (cache ou LocalStorage no primeiro acesso).
 * @returns {Array<Object>} Lista de pedidos.
 */
export function getAll() {
  if (ordersCache === null) {
    ordersCache = readLocalOrders();
  }
  return ordersCache;
}

/** Alias para getAllOrders garantindo compatibilidade com chamadas de relatorios. */
export const getAllOrders = getAll;

/**
 * Lê todos os produtos do catálogo.
 * @returns {Array<Object>} Lista de produtos.
 */
export function getAllProducts() {
  if (productsCache === null) {
    productsCache = readLocalProducts();
  }
  const brand = getBrandSettings();
  const hasNakedCat = Boolean(brandConfig.getCategoryByName(brand, 'Bolo Naked'));
  const hasDocinhoCat = Boolean(brandConfig.getCategoryByName(brand, 'Docinho'));
  if (hasNakedCat && productsCache && !productsCache.some((p) => p.tipoProduto === 'Bolo Naked')) {
    const sampleNaked = {
      id: 'prod_naked_pink_lemonade',
      titulo: 'Pink Lemonade',
      tipoProduto: 'Bolo Naked',
      tamanho: 'P',
      valor: 120,
      detalhes: 'Massa leve com toque de limão siciliano e recheio refrescante de frutas vermelhas.',
      controlaEstoque: false,
    };
    productsCache.push(sampleNaked);
    localStorage.setItem(PRODUTOS_KEY, JSON.stringify(productsCache));
  }
  if (hasDocinhoCat && productsCache && !productsCache.some((p) => p.tipoProduto === 'Docinho')) {
    const sampleDocinho = {
      id: 'prod_docinho_brigadeiro',
      titulo: 'Brigadeiro',
      tipoProduto: 'Docinho',
      tamanho: '',
      valor: 4.0,
      detalhes: 'Brigadeiro tradicional artesanal 100% cacau',
      controlaEstoque: true,
    };
    productsCache.push(sampleDocinho);
    localStorage.setItem(PRODUTOS_KEY, JSON.stringify(productsCache));
  }
  return productsCache;
}
export const getProducts = getAllProducts;

/**
 * Lê todas as produções (log de estoque).
 * @returns {Array<Object>} Lista de produções.
 */
export function getAllProductions() {
  if (productionsCache === null) {
    productionsCache = readLocalProductions();
  }
  return productionsCache;
}

/**
 * Lê todos os insumos (inventário).
 * @returns {Array<Object>} Lista de insumos.
 */
export function getAllInsumos() {
  if (insumosCache === null) {
    insumosCache = readLocalInsumos();
  }
  return insumosCache;
}

/**
 * Lê todas as precificações (receitas por produto).
 * @returns {Array<Object>} Lista de precificações.
 */
export function getAllPrecificacoes() {
  if (precificacoesCache === null) {
    precificacoesCache = readLocalPrecificacoes();
  }
  return precificacoesCache;
}

/**
 * Lê todos os clientes cadastrados.
 * @returns {Array<Object>} Lista de clientes.
 */
export function getAllCustomers() {
  if (customersCache === null) {
    customersCache = readLocalCustomers();
  }
  return customersCache;
}

/**
 * Busca um cliente pelo id.
 * @param {string} id - Id do cliente.
 * @returns {Object|undefined} Cliente ou undefined.
 */
export function getCustomerById(id) {
  return getAllCustomers().find((c) => c.id === id);
}

/* ---------- Configurações da Brand & Perfis (White Label) ---------- */

function readLocalBrandSettings() {
  try {
    const raw = localStorage.getItem(BRAND_SETTINGS_KEY);
    const local = raw ? JSON.parse(raw) : null;
    const boot = (typeof window !== 'undefined' && window.__BRAND_BOOTSTRAP__ && typeof window.__BRAND_BOOTSTRAP__ === 'object')
      ? window.__BRAND_BOOTSTRAP__
      : null;

    if (boot) {
      const localUpd = (local && local.updatedAt) || '';
      const bootUpd = boot.updatedAt || '';
      if (!local || (bootUpd && bootUpd >= localUpd)) {
        const merged = {
          ...(local || {}),
          ...boot,
          servicos: {
            ...((local && local.servicos) || {}),
            ...(boot.servicos || {}),
          },
        };
        return brandConfig.normalizeBrandSettings(merged);
      }
    }
    return brandConfig.normalizeBrandSettings(local);
  } catch {
    return brandConfig.getDefaultBrandSettings();
  }
}

/**
 * Lê as configurações da brand (cache em memória ou LocalStorage).
 * @returns {Object} Configurações normalizadas da brand.
 */
export function getBrandSettings() {
  if (brandSettingsCache === null) {
    brandSettingsCache = readLocalBrandSettings();
  }
  return brandSettingsCache;
}

/**
 * Retorna o perfil (role) do usuário logado.
 * Em modo offline/sem user_roles configurados, retorna 'super_admin' por compatibilidade.
 * @returns {'super_admin'|'brand_admin'|'operador'}
 */
export function getCurrentUserRole() {
  if (currentUserRoleCache !== null) {
    return currentUserRoleCache;
  }
  try {
    const saved = localStorage.getItem(USER_ROLE_KEY);
    if (saved && (brandConfig.USER_ROLES.includes(saved) || saved === 'inativo')) {
      currentUserRoleCache = saved;
      return currentUserRoleCache;
    }
  } catch {
    // ignora
  }
  return 'super_admin';
}

/** Retorna a lista em cache de usuários e perfis. */
export function getUserRoles() {
  return Array.isArray(userRolesCache) ? userRolesCache : [];
}

/**
 * Carrega as configurações públicas da brand (para login.html e cardapio.html).
 * @returns {Promise<Object>} Configurações normalizadas.
 */
export async function initPublicBrand() {
  const local = getBrandSettings();
  if (!supabase.isConfigured()) {
    return local;
  }
  try {
    const row = await supabase.getPublicBrandSettings();
    if (row && typeof row === 'object') {
      const merged = brandConfig.normalizeBrandSettings({
        ...local,
        identidade: row.identidade,
        tema: row.tema,
        categorias: row.categorias,
        servicos: {
          ...local.servicos,
          ...(row.servicos_publicos || {}),
        },
        updatedAt: row.updated_at || '',
      });
      brandSettingsCache = merged;
      localStorage.setItem(BRAND_SETTINGS_KEY, JSON.stringify(merged));
      return merged;
    }
  } catch (err) {
    console.warn('[storage] getPublicBrandSettings falhou, usando cache/default:', err);
  }
  return local;
}

/**
 * Salva as configurações da brand localmente e na nuvem (Supabase).
 * @param {Object} nextSettings - Novo objeto de configurações.
 * @returns {Promise<Object>} Configurações salvas e normalizadas.
 */
export async function saveBrandSettings(nextSettings) {
  const current = getBrandSettings();
  const role = getCurrentUserRole();
  const normalized = brandConfig.normalizeBrandSettings(nextSettings);

  // Garante no cliente a mesma regra do trigger no banco: apenas super_admin altera servicos
  if (!brandConfig.canPerformAction(role, 'edit_services')) {
    normalized.servicos = { ...current.servicos };
  }

  brandSettingsCache = normalized;
  localStorage.setItem(BRAND_SETTINGS_KEY, JSON.stringify(normalized));

  if (online && supabase.isConfigured()) {
    const payload = {
      id: 'default',
      identidade: normalized.identidade,
      tema: normalized.tema,
      categorias: normalized.categorias,
      servicos: normalized.servicos,
    };
    const res = await supabase.upsertBrandSettings(payload);
    if (Array.isArray(res) && res[0]) {
      brandSettingsCache = brandConfig.normalizeBrandSettings(res[0]);
      localStorage.setItem(BRAND_SETTINGS_KEY, JSON.stringify(brandSettingsCache));
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      fetch('/api/brand-cache/invalidate', { method: 'POST' }).catch(() => {});
    }
  }

  return brandSettingsCache;
}

/** Recarrega a lista de usuários e perfis do Supabase. */
export async function loadUserRoles() {
  if (!online || !supabase.isConfigured()) {
    return userRolesCache;
  }
  try {
    const rows = await supabase.listUserRoles();
    userRolesCache = Array.isArray(rows) ? rows : [];
  } catch (err) {
    console.warn('[storage] listUserRoles falhou:', err);
  }
  return userRolesCache;
}

/** Vincula/atualiza um usuário por e-mail via RPC e atualiza a lista em cache. */
export async function saveUserRoleByEmail(payload) {
  if (!online || !supabase.isConfigured()) {
    throw new Error('Conecte-se ao Supabase para gerenciar usuários e perfis.');
  }
  const result = await supabase.upsertUserRoleByEmail(payload);
  await loadUserRoles();
  return result;
}

/** Remove o perfil de um usuário pelo user_id e atualiza a lista em cache. */
export async function removeUserRole(userId) {
  if (!online || !supabase.isConfigured()) {
    throw new Error('Conecte-se ao Supabase para remover usuários.');
  }
  await supabase.deleteUserRole(userId);
  await loadUserRoles();
}

/* ---------- Inicialização / sincronização ---------- */

/**
 * Carrega os dados da nuvem em 2 estágios para acelerar o primeiro carregamento:
 * - Estágio 1 (imediato): orders, products, productions, brand_settings, user_role e /api/v1/bootstrap
 * - Estágio 2 (background): insumos, precificacoes, customers e purchases
 */
export async function init() {
  if (!supabase.isConfigured()) {
    getAll();
    getAllProducts();
    online = false;
    return;
  }

  const session = supabase.loadSession();

  try {
    // ESTÁGIO 1 (Crítico): carrega em paralelo tudo que a tela inicial precisa
    const [
      remoteOrders,
      remoteProducts,
      remoteProductions,
      remoteBrandSettings,
      remoteUserRole,
      bootstrapRes,
    ] = await Promise.all([
      supabase.listOrdersRecent(isoDaysAgo(90)).catch(() => supabase.listOrders().catch(() => [])),
      supabase.listProducts().catch(() => []),
      supabase.listProductions().catch(() => []),
      supabase.getBrandSettings().catch(() => null),
      supabase.getCurrentUserRole().catch(() => null),
      session ? apiClient.getBootstrap().catch(() => null) : Promise.resolve(null),
    ]);

    // Sincroniza configurações da brand e papel do usuário ANTES dos samples
    if (remoteBrandSettings && typeof remoteBrandSettings === 'object') {
      brandSettingsCache = brandConfig.normalizeBrandSettings(remoteBrandSettings);
      localStorage.setItem(BRAND_SETTINGS_KEY, JSON.stringify(brandSettingsCache));
    } else {
      brandSettingsCache = readLocalBrandSettings();
    }

    const effectiveRole = (bootstrapRes && bootstrapRes.me && bootstrapRes.me.role) || remoteUserRole;
    if (typeof effectiveRole === 'string' && (brandConfig.USER_ROLES.includes(effectiveRole) || effectiveRole === 'inativo')) {
      currentUserRoleCache = effectiveRole;
      localStorage.setItem(USER_ROLE_KEY, effectiveRole);
    } else {
      currentUserRoleCache = 'super_admin';
    }

    if (bootstrapRes && bootstrapRes.me && bootstrapRes.me.email) {
      currentUserProfileCache = bootstrapRes.me;
    }

    const hasMigrated = localStorage.getItem('punkbolos.migrated') === 'true';
    const isCoreEmpty =
      Boolean(session) &&
      !hasMigrated &&
      remoteOrders.length === 0 &&
      remoteProducts.length === 0 &&
      remoteProductions.length === 0;

    if (isCoreEmpty) {
      const localOrders = readLocalOrders();
      const localProducts = readLocalProducts();
      const localProductions = readLocalProductions();
      for (const order of localOrders) {
        try { await supabase.insertOrder(toOrderRow(order)); } catch (e) { reportError('Falha ao migrar pedido', e?.message || 'sem conexão'); }
      }
      for (const product of localProducts) {
        try { await supabase.insertProduct(toProductRow(product)); } catch (e) { reportError('Falha ao migrar produto', e?.message || 'sem conexão'); }
      }
      for (const production of localProductions) {
        try { await supabase.insertProduction(toProductionRow(production)); } catch (e) { reportError('Falha ao migrar produção', e?.message || 'sem conexão'); }
      }
      const [o2, p2, pr2] = await Promise.all([
        supabase.listOrdersRecent(isoDaysAgo(90)).catch(() => supabase.listOrders().catch(() => [])),
        supabase.listProducts().catch(() => []),
        supabase.listProductions().catch(() => []),
      ]);
      ordersCache = o2.map(fromOrderRow);
      productsCache = p2.map(fromProductRow);
      productionsCache = pr2.map(fromProductionRow);
    } else {
      localStorage.setItem('punkbolos.migrated', 'true');
      ordersCache = remoteOrders.map(fromOrderRow);
      productsCache = remoteProducts.map(fromProductRow);
      productionsCache = remoteProductions.map(fromProductionRow);
    }

    const brandHasNaked = Boolean(brandConfig.getCategoryByName(brandSettingsCache, 'Bolo Naked'));
    const brandHasDocinho = Boolean(brandConfig.getCategoryByName(brandSettingsCache, 'Docinho'));
    if (brandHasNaked && productsCache && !productsCache.some((p) => p.tipoProduto === 'Bolo Naked')) {
      productsCache.push({
        id: 'prod_naked_pink_lemonade',
        titulo: 'Pink Lemonade',
        tipoProduto: 'Bolo Naked',
        tamanho: 'P',
        valor: 120,
        detalhes: 'Massa leve com toque de limão siciliano e recheio refrescante de frutas vermelhas.',
        controlaEstoque: false,
      });
    }
    if (brandHasDocinho && productsCache && !productsCache.some((p) => p.tipoProduto === 'Docinho')) {
      productsCache.push({
        id: 'prod_docinho_brigadeiro',
        titulo: 'Brigadeiro',
        tipoProduto: 'Docinho',
        tamanho: '',
        valor: 4.0,
        detalhes: 'Brigadeiro tradicional artesanal 100% cacau',
        controlaEstoque: true,
      });
    }

    localStorage.setItem(PEDIDOS_KEY, JSON.stringify(ordersCache));
    localStorage.setItem(PRODUTOS_KEY, JSON.stringify(productsCache));
    localStorage.setItem(PRODUCOES_KEY, JSON.stringify(productionsCache));

    ordersSynced = cloneData(ordersCache);
    productsSynced = cloneData(productsCache);
    productionsSynced = cloneData(productionsCache);

    // Aplica Bases e Parâmetros Financeiros recebidos no /api/v1/bootstrap
    if (bootstrapRes && bootstrapRes.basesSynced) {
      const remoteBases = Array.isArray(bootstrapRes.bases) ? bootstrapRes.bases.map(normalizeBase) : [];
      if (remoteBases.length > 0) {
        basesCache = remoteBases;
        localStorage.setItem(BASES_KEY, JSON.stringify(basesCache));
      } else {
        const localBases = readLocalBases();
        if (localBases.length > 0) {
          basesCache = localBases;
          apiClient.putBases(localBases).catch(() => {});
        }
      }
    }

    if (bootstrapRes && bootstrapRes.financialSynced) {
      if (bootstrapRes.financial && typeof bootstrapRes.financial === 'object') {
        costSettings.hydrateCostSettings(bootstrapRes.financial);
      } else if (
        costSettings.hasSavedLocalCostSettings() &&
        (currentUserRoleCache === 'super_admin' || currentUserRoleCache === 'brand_admin')
      ) {
        apiClient.putFinancialSettings(costSettings.getCostSettings()).catch(() => {});
      }
    }

    online = true;

    const initialOrderIds = new Set((ordersCache || []).map((o) => o.id));
    let preloadedInventory = false;

    // Se a marca utiliza baixa automática pela Ficha Técnica, garante insumos e precificações
    // disponíveis antes de liberar o painel (evita concluir pedido antes do Estágio 2).
    if (brandConfig.isAutoInventoryDeductionEnabled(brandSettingsCache)) {
      const [remoteInsumos, remotePrecificacoes] = await Promise.all([
        supabase.listInsumos().catch(() => null),
        supabase.listPrecificacoes().catch(() => null),
      ]);
      if (Array.isArray(remoteInsumos) && Array.isArray(remotePrecificacoes)) {
        insumosCache = remoteInsumos.map(fromInsumoRow);
        precificacoesCache = remotePrecificacoes.map(fromPrecificacaoRow);
        localStorage.setItem(INSUMOS_KEY, JSON.stringify(insumosCache));
        localStorage.setItem(PRECIFICACOES_KEY, JSON.stringify(precificacoesCache));
        insumosSynced = cloneData(insumosCache);
        precificacoesSynced = cloneData(precificacoesCache);
        preloadedInventory = true;
      }
    }

    // ESTÁGIO 2 (Segundo plano não-bloqueante): histórico completo de pedidos, clientes, compras e (se não pré-carregados) insumos/precificações
    syncSecondaryData(session, isCoreEmpty, initialOrderIds, preloadedInventory).catch(() => {});
  } catch (error) {
    if (error && error.message === 'Sessão expirada') {
      throw error; // o cliente já redirecionou para o login
    }
    reportError('Não foi possível carregar da nuvem', error && error.message ? error.message : 'sem conexão');
    getAll();
    getAllProducts();
    online = false;
  }
}

/** Carrega tabelas secundárias e histórico completo de pedidos em background sem travar a renderização inicial. */
async function syncSecondaryData(session, allowInitialMigration = false, initialOrderIds = new Set(), preloadedInventory = false) {
  const [remoteInsumos, remotePrecificacoes, remoteCustomers, remotePurchases, remoteAllOrders] = await Promise.all([
    preloadedInventory ? Promise.resolve(null) : supabase.listInsumos().catch(() => []),
    preloadedInventory ? Promise.resolve(null) : supabase.listPrecificacoes().catch(() => []),
    supabase.listCustomers().catch(() => []),
    supabase.listPurchases().catch(() => []),
    supabase.listOrdersPaginated().catch(() => []),
  ]);

  // Mescla pedidos históricos (> 90 dias ou acima de 1.000 linhas) preservando edições/exclusões feitas após o Estágio 1
  if (Array.isArray(remoteAllOrders) && remoteAllOrders.length > 0 && Array.isArray(ordersCache)) {
    const existingIds = new Set(ordersCache.map((o) => o.id));
    const olderOrders = [];
    for (const row of remoteAllOrders) {
      if (!row || !row.id) continue;
      if (initialOrderIds.has(row.id) || existingIds.has(row.id)) continue;
      olderOrders.push(fromOrderRow(row));
    }
    if (olderOrders.length > 0) {
      ordersCache = [...ordersCache, ...olderOrders].sort((a, b) => (Number(b.numero) || 0) - (Number(a.numero) || 0));
      ordersSynced = [...ordersSynced, ...cloneData(olderOrders)].sort((a, b) => (Number(b.numero) || 0) - (Number(a.numero) || 0));
      localStorage.setItem(PEDIDOS_KEY, JSON.stringify(ordersCache));
    }
  }

  const isSecEmpty =
    !preloadedInventory &&
    allowInitialMigration &&
    Array.isArray(remoteInsumos) && remoteInsumos.length === 0 &&
    Array.isArray(remotePrecificacoes) && remotePrecificacoes.length === 0 &&
    remoteCustomers.length === 0 &&
    remotePurchases.length === 0;

  if (isSecEmpty) {
    for (const insumo of readLocalInsumos()) {
      try { await supabase.insertInsumo(toInsumoRow(insumo)); } catch (_) {}
    }
    for (const receita of readLocalPrecificacoes()) {
      try { await supabase.insertPrecificacao(toPrecificacaoRow(receita)); } catch (_) {}
    }
    for (const customer of readLocalCustomers()) {
      try { await supabase.insertCustomer(toCustomerRow(customer)); } catch (_) {}
    }
    for (const purchase of readLocalPurchases()) {
      try { await supabase.insertPurchase(toPurchaseRow(purchase)); } catch (_) {}
    }
    localStorage.setItem('punkbolos.migrated', 'true');
    const [i2, prc2, c2, pur2] = await Promise.all([
      supabase.listInsumos().catch(() => []),
      supabase.listPrecificacoes().catch(() => []),
      supabase.listCustomers().catch(() => []),
      supabase.listPurchases().catch(() => []),
    ]);
    insumosCache = i2.map(fromInsumoRow);
    precificacoesCache = prc2.map(fromPrecificacaoRow);
    customersCache = c2.map(fromCustomerRow);
    purchasesCache = pur2.map(fromPurchaseRow);
  } else {
    if (!preloadedInventory) {
      insumosCache = (remoteInsumos || []).map(fromInsumoRow);
      precificacoesCache = (remotePrecificacoes || []).map(fromPrecificacaoRow);
    }
    customersCache = remoteCustomers.map(fromCustomerRow);

    if (remotePurchases.length === 0) {
      const localPurchases = readLocalPurchases();
      if (localPurchases.length > 0 && session) {
        for (const purchase of localPurchases) {
          try { await supabase.insertPurchase(toPurchaseRow(purchase)); } catch (_) {}
        }
        const purRefetch = await supabase.listPurchases().catch(() => []);
        purchasesCache = purRefetch.length > 0 ? purRefetch.map(fromPurchaseRow) : localPurchases;
      } else {
        purchasesCache = [];
      }
    } else {
      purchasesCache = remotePurchases.map(fromPurchaseRow);
    }
  }

  if (!preloadedInventory) {
    localStorage.setItem(INSUMOS_KEY, JSON.stringify(insumosCache));
    localStorage.setItem(PRECIFICACOES_KEY, JSON.stringify(precificacoesCache));
    insumosSynced = cloneData(insumosCache);
    precificacoesSynced = cloneData(precificacoesCache);
  }
  localStorage.setItem(CUSTOMERS_KEY, JSON.stringify(customersCache));
  localStorage.setItem(COMPRAS_KEY, JSON.stringify(purchasesCache));

  customersSynced = cloneData(customersCache);
  purchasesSynced = cloneData(purchasesCache);

  if (onSecondaryReady) {
    try {
      onSecondaryReady();
    } catch (_) {}
  }
}

/**
 * Inicialização específica para o Cardápio Digital Público.
 * Carrega a view agregada `vw_cardapio_produtos` do Supabase ou faz fallback seguro.
 * @returns {Promise<Array<Object>>} Lista de produtos com estoque calculado.
 */
export async function initPublicMenu() {
  if (supabase.isConfigured()) {
    try {
      const remoteMenu = await supabase.listPublicMenu();
      if (Array.isArray(remoteMenu) && remoteMenu.length > 0) {
        productsCache = remoteMenu.map((row) => ({
          id: row.id,
          titulo: row.titulo || '',
          tipoProduto: row.tipo_produto || brandConfig.getCategoryNames(getBrandSettings())[0] || 'Produto',
          tamanho: row.tamanho || '',
          valor: Number(row.valor) || 0,
          detalhes: row.detalhes || '',
          controlaEstoque: Boolean(row.controla_estoque),
          imagemUrl: String(row.imagem_url || '').trim(),
          estoqueDisponivel: row.estoque_disponivel != null ? Number(row.estoque_disponivel) : undefined,
        }));
        online = true;
        return productsCache;
      }
    } catch (err) {
      console.warn('[storage] listPublicMenu falhou, tentando fallback:', err);
    }
  }

  // Fallback: se a view não estiver criada ainda, roda o init padrão
  await init();
  return getAllProducts();
}

/* ---------- Escrita e Exclusão Direta (sincronizada com Supabase) ---------- */

/**
 * Exclui um pedido pelo id, atualiza o cache local e persiste na nuvem (com await).
 * @param {string} id - Id do pedido a excluir.
 */
export async function deleteOrder(id) {
  ordersCache = (ordersCache || readLocalOrders()).filter((o) => o.id !== id);
  localStorage.setItem(PEDIDOS_KEY, JSON.stringify(ordersCache));
  ordersSynced = ordersSynced.filter((o) => o.id !== id);

  if (online && supabase.isConfigured()) {
    try {
      await apiClient.deleteOrder(id);
    } catch (e) {
      if (!e.status || e.status === 404) {
        try {
          await supabase.deleteOrder(id);
          return;
        } catch (fallbackErr) {
          reportError('Falha ao excluir pedido no servidor', fallbackErr && fallbackErr.message ? fallbackErr.message : 'erro');
          throw fallbackErr;
        }
      }
      reportError('Falha ao excluir pedido no servidor', e && e.message ? e.message : 'erro');
      throw e;
    }
  }
}

/**
 * Exclui uma produção pelo id, atualiza o cache local e persiste na nuvem (com await).
 * @param {string} id - Id da produção a excluir.
 */
export async function deleteProduction(id) {
  productionsCache = (productionsCache || readLocalProductions()).filter((pr) => pr.id !== id);
  localStorage.setItem(PRODUCOES_KEY, JSON.stringify(productionsCache));
  productionsSynced = productionsSynced.filter((pr) => pr.id !== id);

  if (online && supabase.isConfigured()) {
    try {
      await supabase.deleteProduction(id);
    } catch (e) {
      reportError('Falha ao excluir produção no servidor', e && e.message ? e.message : 'erro');
      throw e;
    }
  }
}

/**
 * Exclui um produto pelo id, atualiza o cache local e persiste na nuvem (com await).
 * @param {string} id - Id do produto a excluir.
 */
export async function deleteProduct(id) {
  productsCache = (productsCache || readLocalProducts()).filter((p) => p.id !== id);
  localStorage.setItem(PRODUTOS_KEY, JSON.stringify(productsCache));
  productsSynced = productsSynced.filter((p) => p.id !== id);

  if (online && supabase.isConfigured()) {
    try {
      await supabase.deleteProduct(id);
    } catch (e) {
      reportError('Falha ao excluir produto no servidor', e && e.message ? e.message : 'erro');
      throw e;
    }
  }
}

/**
 * Exclui um insumo pelo id, atualiza o cache local e persiste na nuvem (com await).
 * @param {string} id - Id do insumo a excluir.
 */
export async function deleteInsumo(id) {
  insumosCache = (insumosCache || readLocalInsumos()).filter((i) => i.id !== id);
  localStorage.setItem(INSUMOS_KEY, JSON.stringify(insumosCache));
  insumosSynced = insumosSynced.filter((i) => i.id !== id);

  if (online && supabase.isConfigured()) {
    try {
      await supabase.deleteInsumo(id);
    } catch (e) {
      reportError('Falha ao excluir insumo no servidor', e && e.message ? e.message : 'erro');
      throw e;
    }
  }
}

/**
 * Exclui uma precificação pelo id, atualiza o cache local e persiste na nuvem (com await).
 * @param {string} id - Id da precificação a excluir.
 */
export async function deletePrecificacao(id) {
  precificacoesCache = (precificacoesCache || readLocalPrecificacoes()).filter((r) => r.id !== id);
  localStorage.setItem(PRECIFICACOES_KEY, JSON.stringify(precificacoesCache));
  precificacoesSynced = precificacoesSynced.filter((r) => r.id !== id);

  if (online && supabase.isConfigured()) {
    try {
      await supabase.deletePrecificacao(id);
    } catch (e) {
      reportError('Falha ao excluir precificação no servidor', e && e.message ? e.message : 'erro');
      throw e;
    }
  }
}

/**
 * Persiste a lista de pedidos. Aplica ao cache na hora (UI imediata)
 * e, online, sincroniza no banco enviando apenas as diferenças.
 * @param {Array<Object>} orders - Nova lista de pedidos.
 */
export function save(orders) {
  ordersCache = orders;

  // Backup local SEMPRE: se a escrita na nuvem falhar (sessão expirada,
  // sem internet), os dados sobrevivem no dispositivo e são reconciliados
  // com a nuvem no próximo init() — evita perder pedidos/produtos.
  localStorage.setItem(PEDIDOS_KEY, JSON.stringify(orders));

  if (!online) {
    return;
  }
  diffOrders(ordersSynced, orders);
  ordersSynced = cloneData(orders);
}

/**
 * Persiste a lista de produtos (mesma lógica diferencial).
 * @param {Array<Object>} products - Nova lista de produtos.
 */
export function saveProducts(products) {
  productsCache = products;

  // Backup local SEMPRE (mesma garantia de save acima).
  localStorage.setItem(PRODUTOS_KEY, JSON.stringify(products));

  if (!online) {
    return;
  }
  diffProducts(productsSynced, products);
  productsSynced = cloneData(products);
}

/**
 * Persiste a lista de produções (log de estoque, mesma lógica diferencial).
 * @param {Array<Object>} productions - Nova lista de produções.
 */
export function saveProductions(productions) {
  productionsCache = productions;

  // Backup local SEMPRE.
  localStorage.setItem(PRODUCOES_KEY, JSON.stringify(productions));

  if (!online) {
    return;
  }
  diffProductions(productionsSynced, productions);
  productionsSynced = cloneData(productions);
}

/** Envia ao banco os pedidos criados/alterados/removidos (priorizando o backend Fastify /api/v1/orders). */
function diffOrders(previous, next) {
  const byId = new Map(previous.map((order) => [order.id, order]));

  next.forEach((order) => {
    const old = byId.get(order.id);
    if (!old) {
      apiClient.createOrder(order).catch((e) => {
        if (!e.status || e.status === 404) {
          return supabase.insertOrder(toOrderRow(order)).catch((err2) => reportError('Falha ao criar pedido', err2.message));
        }
        reportError('Falha ao criar pedido', e.message);
      });
    } else if (JSON.stringify(old) !== JSON.stringify(order)) {
      apiClient.updateOrder(order.id, order).catch((e) => {
        if (!e.status || e.status === 404) {
          return supabase.updateOrder(order.id, toOrderRow(order)).catch((err2) => reportError('Falha ao atualizar pedido', err2.message));
        }
        reportError('Falha ao atualizar pedido', e.message);
      });
    }
    byId.delete(order.id);
  });

  byId.forEach((_, id) => {
    apiClient.deleteOrder(id).catch((e) => {
      if (!e.status || e.status === 404) {
        return supabase.deleteOrder(id).catch((err2) => reportError('Falha ao excluir pedido', err2.message));
      }
      reportError('Falha ao excluir pedido', e.message);
    });
  });
}

/**
 * Aplica um pedido inserido remotamente (via Realtime) sem gerar diff reverso.
 * @param {Object} row - Linha crua vinda do Supabase.
 * @returns {Object} Pedido no formato da aplicação.
 */
export function applyRemoteOrderInsert(row) {
  const newOrder = fromOrderRow(row);
  const currentOrders = getAll();
  const idx = currentOrders.findIndex((o) => o.id === newOrder.id || (newOrder.numero && o.numero === newOrder.numero));
  if (idx >= 0) {
    currentOrders[idx] = newOrder;
  } else {
    currentOrders.unshift(newOrder);
  }
  ordersCache = currentOrders;
  ordersSynced = cloneData(currentOrders);
  localStorage.setItem(PEDIDOS_KEY, JSON.stringify(currentOrders));
  return newOrder;
}

/**
 * Aplica um pedido atualizado remotamente sem gerar diff reverso.
 * @param {Object} row - Linha crua vinda do Supabase.
 * @returns {Object} Pedido atualizado.
 */
export function applyRemoteOrderUpdate(row) {
  const updatedOrder = fromOrderRow(row);
  const currentOrders = getAll();
  const idx = currentOrders.findIndex((o) => o.id === updatedOrder.id || (updatedOrder.numero && o.numero === updatedOrder.numero));
  if (idx >= 0) {
    currentOrders[idx] = updatedOrder;
  } else {
    currentOrders.unshift(updatedOrder);
  }
  ordersCache = currentOrders;
  ordersSynced = cloneData(currentOrders);
  localStorage.setItem(PEDIDOS_KEY, JSON.stringify(currentOrders));
  return updatedOrder;
}

/**
 * Aplica uma exclusão remota sem gerar diff reverso.
 * @param {string} id - Id do pedido excluído.
 */
export function applyRemoteOrderDelete(id) {
  const currentOrders = getAll().filter((o) => o.id !== id);
  ordersCache = currentOrders;
  ordersSynced = cloneData(currentOrders);
  localStorage.setItem(PEDIDOS_KEY, JSON.stringify(currentOrders));
}

/** Envia ao banco os produtos criados/alterados/removidos. */
function diffProducts(previous, next) {
  const byId = new Map(previous.map((product) => [product.id, product]));

  next.forEach((product) => {
    const old = byId.get(product.id);
    if (!old) {
      supabase.insertProduct(toProductRow(product)).catch((e) => reportError('Falha ao criar produto', e.message));
    } else if (JSON.stringify(old) !== JSON.stringify(product)) {
      const clearingImage = Boolean(old.imagemUrl && !product.imagemUrl);
      supabase.updateProduct(product.id, toProductRow(product, clearingImage)).catch((e) => reportError('Falha ao atualizar produto', e.message));
    }
    byId.delete(product.id);
  });

  byId.forEach((_, id) => supabase.deleteProduct(id).catch((e) => reportError('Falha ao excluir produto', e.message)));
}

/** Envia ao banco as produções criadas/alteradas/removidas. */
function diffProductions(previous, next) {
  const byId = new Map(previous.map((production) => [production.id, production]));

  next.forEach((production) => {
    const old = byId.get(production.id);
    if (!old) {
      supabase.insertProduction(toProductionRow(production)).catch((e) => reportError('Falha ao criar produção', e.message));
    } else if (JSON.stringify(old) !== JSON.stringify(production)) {
      supabase.updateProduction(production.id, toProductionRow(production)).catch((e) => reportError('Falha ao atualizar produção', e.message));
    }
    byId.delete(production.id);
  });

  byId.forEach((_, id) => supabase.deleteProduction(id).catch((e) => reportError('Falha ao excluir produção', e.message)));
}

/**
 * Persiste a lista de insumos (inventário, mesma lógica diferencial).
 * @param {Array<Object>} insumos - Nova lista de insumos.
 */
export function saveInsumos(insumos) {
  insumosCache = insumos;

  // Backup local SEMPRE.
  localStorage.setItem(INSUMOS_KEY, JSON.stringify(insumos));

  if (!online) {
    return;
  }
  diffInsumos(insumosSynced, insumos);
  insumosSynced = cloneData(insumos);
}

/**
 * Lê todas as bases (receitas de insumos) do cache/local.
 * @returns {Array<Object>} Lista de bases.
 */
export function getAllBases() {
  if (basesCache === null) {
    basesCache = readLocalBases();
  }
  return basesCache;
}

/**
 * Salva a lista de bases localmente e sincroniza na nuvem via Backend API (/api/v1/bases).
 * @param {Array<Object>} bases - Nova lista de bases.
 */
export function saveBases(bases) {
  basesCache = bases;
  localStorage.setItem(BASES_KEY, JSON.stringify(bases));

  if (online && supabase.isConfigured()) {
    apiClient.putBases(bases).catch((e) => {
      reportError('Falha ao sincronizar bases na nuvem', e && e.message ? e.message : 'erro');
    });
  }
}

/**
 * Sincroniza parâmetros financeiros com a nuvem sempre que salvos via costSettings.
 */
costSettings.setPersistHandler(async (merged) => {
  if (!online || !supabase.isConfigured()) return;
  const role = getCurrentUserRole();
  if (role !== 'super_admin' && role !== 'brand_admin') return;
  try {
    await apiClient.putFinancialSettings(merged);
  } catch (e) {
    reportError('Falha ao sincronizar parâmetros financeiros', e && e.message ? e.message : 'erro');
  }
});

/**
 * Retorna os dados do usuário logado (perfil vindo da API /me com fallback local da sessão).
 * @returns {{ id: string, email: string, nome: string, role: string, roleLabel: string, aiConfigured: boolean }}
 */
export function getCurrentUserProfile() {
  if (currentUserProfileCache && currentUserProfileCache.email) {
    return currentUserProfileCache;
  }
  const session = supabase.loadSession();
  const email = (session && session.email) || '';
  const role = getCurrentUserRole();
  const roleEntry = (userRolesCache || []).find(
    (u) => u && u.email && email && String(u.email).toLowerCase() === email.toLowerCase()
  );
  const nome =
    (roleEntry && roleEntry.nome) ||
    (email.includes('@') ? email.split('@')[0] : 'Usuário');
  return {
    id: (session && session.userId) || '',
    email,
    nome,
    role,
    roleLabel: brandConfig.ROLE_LABELS[role] || role,
    aiConfigured: false,
  };
}

/** Registra um evento de acesso ('login' | 'acesso' | 'logout') no backend. */
export async function recordAccessEvent(evento) {
  try {
    return await apiClient.postAccessLog(evento);
  } catch {
    return null;
  }
}

/** Carrega o histórico de acessos e mapa de último acesso por e-mail. */
export async function loadAccessLogs(filters = {}) {
  try {
    const res = await apiClient.getAccessLogs(filters);
    if (res && Array.isArray(res.logs)) {
      accessLogsCache = res.logs;
      lastAccessByEmailCache = res.lastAccessByEmail || {};
      return res;
    }
  } catch {
    // mantém cache atual
  }
  return { logs: accessLogsCache, lastAccessByEmail: lastAccessByEmailCache, synced: false };
}

export function getAccessLogsCache() {
  return Array.isArray(accessLogsCache) ? accessLogsCache : [];
}

export function getLastAccessByEmail() {
  return lastAccessByEmailCache || {};
}

/**
 * Lê todas as compras do cache/local.
 * @returns {Array<Object>} Lista de compras.
 */
export function getAllPurchases() {
  if (purchasesCache === null) {
    purchasesCache = readLocalPurchases();
  }
  return purchasesCache;
}

/** Envia ao banco as compras criadas/alteradas/removidas. */
function diffPurchases(previous, next) {
  const byId = new Map((previous || []).map((p) => [p.id, p]));

  (next || []).forEach((purchase) => {
    const old = byId.get(purchase.id);
    if (!old) {
      supabase.insertPurchase(toPurchaseRow(purchase)).catch((e) => reportError('Falha ao criar compra', e.message));
    } else if (JSON.stringify(old) !== JSON.stringify(purchase)) {
      supabase.updatePurchase(purchase.id, toPurchaseRow(purchase)).catch((e) => reportError('Falha ao atualizar compra', e.message));
    }
    byId.delete(purchase.id);
  });

  byId.forEach((_, id) => supabase.deletePurchase(id).catch((e) => reportError('Falha ao excluir compra', e.message)));
}

/**
 * Salva a lista de compras no LocalStorage e sincroniza com o Supabase.
 * @param {Array<Object>} purchases - Nova lista de compras.
 */
export function savePurchases(purchases) {
  purchasesCache = Array.isArray(purchases) ? purchases : [];
  localStorage.setItem(COMPRAS_KEY, JSON.stringify(purchasesCache));

  if (!online) {
    return;
  }
  diffPurchases(purchasesSynced, purchasesCache);
  purchasesSynced = cloneData(purchasesCache);
}

/**
 * Remove uma compra pelo id.
 * @param {string} id - Id da compra.
 */
export function deletePurchase(id) {
  const current = getAllPurchases();
  const next = current.filter((p) => p && p.id !== id);
  savePurchases(next);
}

/**
 * Obtém a chave de API do Gemini salva localmente no navegador.
 * @returns {string}
 */
export function getGeminiApiKey() {
  return localStorage.getItem(GEMINI_KEY_STORAGE) || '';
}

/**
 * Salva ou remove a chave de API do Gemini no navegador.
 * @param {string} key - Chave da API.
 */
export function saveGeminiApiKey(key) {
  if (key && typeof key === 'string' && key.trim().length > 0) {
    localStorage.setItem(GEMINI_KEY_STORAGE, key.trim());
  } else {
    localStorage.removeItem(GEMINI_KEY_STORAGE);
  }
}

/** Envia ao banco os insumos criados/alterados/removidos. */
function diffInsumos(previous, next) {
  const byId = new Map(previous.map((insumo) => [insumo.id, insumo]));

  next.forEach((insumo) => {
    const old = byId.get(insumo.id);
    if (!old) {
      supabase.insertInsumo(toInsumoRow(insumo)).catch((e) => reportError('Falha ao criar insumo', e.message));
    } else if (JSON.stringify(old) !== JSON.stringify(insumo)) {
      supabase.updateInsumo(insumo.id, toInsumoRow(insumo)).catch((e) => reportError('Falha ao atualizar insumo', e.message));
    }
    byId.delete(insumo.id);
  });

  byId.forEach((_, id) => supabase.deleteInsumo(id).catch((e) => reportError('Falha ao excluir insumo', e.message)));
}

/**
 * Persiste a lista de precificações (mesma lógica diferencial das
 * produções/insumos).
 * @param {Array<Object>} precificacoes - Nova lista de precificações.
 */
export function savePrecificacoes(precificacoes) {
  precificacoesCache = precificacoes;

  localStorage.setItem(PRECIFICACOES_KEY, JSON.stringify(precificacoes));

  if (!online) {
    return;
  }
  diffPrecificacoes(precificacoesSynced, precificacoes);
  precificacoesSynced = cloneData(precificacoes);
}

/** Envia ao banco as precificações criadas/alteradas/removidas. */
function diffPrecificacoes(previous, next) {
  const byId = new Map(previous.map((r) => [r.id, r]));

  next.forEach((r) => {
    const old = byId.get(r.id);
    if (!old) {
      supabase.insertPrecificacao(toPrecificacaoRow(r)).catch((e) => reportError('Falha ao criar precificação', e.message));
    } else if (JSON.stringify(old) !== JSON.stringify(r)) {
      supabase.updatePrecificacao(r.id, toPrecificacaoRow(r)).catch((e) => reportError('Falha ao atualizar precificação', e.message));
    }
    byId.delete(r.id);
  });

  byId.forEach((_, id) => supabase.deletePrecificacao(id).catch((e) => reportError('Falha ao excluir precificação', e.message)));
}

/* ---------- Clientes (CRM) ---------- */

/**
 * Salva ou atualiza um cliente individual no cache e no Supabase.
 * @param {Object} customer - Cliente normalizado.
 */
export function saveCustomer(customer) {
  const current = getAllCustomers();
  const normalized = normalizeCustomer(customer);
  const index = current.findIndex((c) => c.id === normalized.id);
  const next = index >= 0
    ? [...current.slice(0, index), normalized, ...current.slice(index + 1)]
    : [...current, normalized];

  saveCustomers(next);
}

/**
 * Remove um cliente pelo id.
 * @param {string} id - Id do cliente a excluir.
 */
export function deleteCustomer(id) {
  const current = getAllCustomers();
  const next = current.filter((c) => c.id !== id);
  saveCustomers(next);
}

/**
 * Persiste a lista de clientes.
 * @param {Array<Object>} customers - Nova lista de clientes.
 */
export function saveCustomers(customers) {
  customersCache = customers.map(normalizeCustomer);
  localStorage.setItem(CUSTOMERS_KEY, JSON.stringify(customersCache));

  if (!online) {
    return;
  }
  diffCustomers(customersSynced, customersCache);
  customersSynced = cloneData(customersCache);
}

/** Envia ao banco os clientes criados/alterados/removidos. */
function diffCustomers(previous, next) {
  const byId = new Map(previous.map((c) => [c.id, c]));

  next.forEach((c) => {
    const old = byId.get(c.id);
    if (!old) {
      supabase.insertCustomer(toCustomerRow(c)).catch((e) => reportError('Falha ao criar cliente', e.message));
    } else if (JSON.stringify(old) !== JSON.stringify(c)) {
      supabase.updateCustomer(c.id, toCustomerRow(c)).catch((e) => reportError('Falha ao atualizar cliente', e.message));
    }
    byId.delete(c.id);
  });

  byId.forEach((_, id) => supabase.deleteCustomer(id).catch((e) => reportError('Falha ao excluir cliente', e.message)));
}

/* ---------- Manutenção ---------- */

/**
 * Remove todos os dados do app (reset completo, inclusive nuvem é
 * re-sincronizada no próximo init). Usado em testes/manutenção.
 */
export function clearAll() {
  ordersCache = null;
  productsCache = null;
  productionsCache = null;
  insumosCache = null;
  precificacoesCache = null;
  basesCache = null;
  purchasesCache = null;
  customersCache = null;
  brandSettingsCache = null;
  currentUserRoleCache = null;
  currentUserProfileCache = null;
  userRolesCache = [];
  accessLogsCache = [];
  lastAccessByEmailCache = {};
  ordersSynced = [];
  productsSynced = [];
  productionsSynced = [];
  insumosSynced = [];
  precificacoesSynced = [];
  customersSynced = [];
  purchasesSynced = [];
  online = false;
  localStorage.removeItem(PEDIDOS_KEY);
  localStorage.removeItem(PRODUTOS_KEY);
  localStorage.removeItem(PRODUCOES_KEY);
  localStorage.removeItem(INSUMOS_KEY);
  localStorage.removeItem(PRECIFICACOES_KEY);
  localStorage.removeItem(BASES_KEY);
  localStorage.removeItem(COMPRAS_KEY);
  localStorage.removeItem(CUSTOMERS_KEY);
  localStorage.removeItem(CONFIG_KEY);
  localStorage.removeItem(BRAND_SETTINGS_KEY);
  localStorage.removeItem(USER_ROLE_KEY);
  localStorage.removeItem('punkbolos.session');
}

/**
 * Zera apenas os caches em memória (usado em testes para simular
 * um novo carregamento).
 */
export function reset() {
  ordersCache = null;
  productsCache = null;
  productionsCache = null;
  insumosCache = null;
  precificacoesCache = null;
  basesCache = null;
  purchasesCache = null;
  customersCache = null;
  brandSettingsCache = null;
  currentUserRoleCache = null;
  currentUserProfileCache = null;
  userRolesCache = [];
  accessLogsCache = [];
  lastAccessByEmailCache = {};
  ordersSynced = [];
  productsSynced = [];
  productionsSynced = [];
  insumosSynced = [];
  precificacoesSynced = [];
  customersSynced = [];
  purchasesSynced = [];
  online = false;
}

