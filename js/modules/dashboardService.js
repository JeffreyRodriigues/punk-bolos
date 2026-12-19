/* ============================================================
   DASHBOARDSERVICE.JS — Regras de negócio dos indicadores
   ------------------------------------------------------------
   Camada pura de cálculo do dashboard (sem DOM, sem Chart.js).
   A interface (dashboard.js) apenas consome estes dados.

   Regras de negócio:
   - Pedidos CANCELADOS não entram em receita, contagens,
     quantidade vendida nem ticket médio.
   - A distribuição POR STATUS inclui cancelados (é um retrato
     do fluxo atual, não receita).
   - Lucro bruto já está preparado para receber custos futuros:
     hoje o custo é 0, então lucro = receita (margem 100%).
   ============================================================ */

/** Tipos de produto conhecidos (para ordenação estável). */
export const PRODUCT_ORDER = ['Fatia', 'Punkitos', 'Bolo Inteiro', 'Docinho'];

/** Status exibidos na distribuição por status. */
export const STATUS_ORDER = [
  'Pendente',
  'Em Produção',
  'Embalado',
  'Concluído',
  'Cancelado',
];

/* ---------- Filtro por faixa de datas ---------- */

/**
 * Filtra pedidos pela faixa de datas (comparação ISO "YYYY-MM-DD").
 * @param {Array<Object>} orders - Pedidos.
 * @param {{ from: string, to: string }} range - Faixa (vazia = sem limite).
 * @returns {Array<Object>} Pedidos dentro do período.
 */
export function filterByRange(orders, range) {
  const from = (range && range.from) || '';
  const to = (range && range.to) || '';
  if (!from && !to) {
    return orders || [];
  }
  return (orders || []).filter((order) => {
    const d = order.data || '';
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  });
}

/* ---------- Pedidos válidos (não cancelados) ---------- */

/**
 * Informa se o pedido foi cancelado.
 * @param {Object} order - Pedido.
 * @returns {boolean} true se cancelado.
 */
export function isCancelled(order) {
  return order.status === 'Cancelado';
}

/**
 * Retorna apenas pedidos não cancelados (base da receita).
 * @param {Array<Object>} orders - Pedidos.
 * @returns {Array<Object>} Pedidos ativos.
 */
export function activeOrders(orders) {
  return (orders || []).filter((order) => !isCancelled(order));
}

/* ---------- Indicadores principais ---------- */

/**
 * Receita no período: soma dos valorTotal (sem cancelados).
 * @param {Array<Object>} orders - Pedidos.
 * @returns {number}
 */
export function revenue(orders) {
  return round2(
    activeOrders(orders).reduce((sum, o) => sum + (Number(o.valorTotal) || 0), 0)
  );
}

/**
 * Quantidade de pedidos no período (sem cancelados).
 * @param {Array<Object>} orders - Pedidos.
 * @returns {number}
 */
export function orderCount(orders) {
  return activeOrders(orders).length;
}

/**
 * Quantidade total vendida: soma das quantidades dos itens
 * (sem cancelados).
 * @param {Array<Object>} orders - Pedidos.
 * @returns {number}
 */
export function totalQuantitySold(orders) {
  let total = 0;
  activeOrders(orders).forEach((o) => {
    if (o.pagamento === 'Cortesia') return;
    const itens = Array.isArray(o.itens) ? o.itens : [];
    if (itens.length > 0) {
      itens.forEach((item) => {
        if (!item.cortesia) total += Number(item.quantidade) || 0;
      });
    } else {
      total += Number(o.quantidade) || 0;
    }
  });
  return total;
}

/**
 * Ticket médio: receita ÷ pedidos não cancelados.
 * @param {Array<Object>} orders - Pedidos.
 * @returns {number}
 */
export function ticketMedio(orders) {
  const active = activeOrders(orders);
  const count = active.length;
  return count > 0 ? round2(revenue(active) / count) : 0;
}

/**
 * Extrai o custo real unitário (CMV) de uma receita cadastrada.
 * @param {Object} [r] - Objeto de receita da precificação.
 * @returns {number} Custo real por unidade (ingredientes / rendimento + embalagem + custoAdicional).
 */
export function getReceitaCustoUnitario(r) {
  if (!r) return 0;
  if (r.custoRealUnitario != null && Number(r.custoRealUnitario) > 0) {
    return Number(r.custoRealUnitario);
  }
  const rendimento = Number(r.rendimento) > 0 ? Number(r.rendimento) : 1;
  const ci = Number(r.custoIngredientes) || 0;
  const emb = Number(r.embalagem) || 0;
  const adic = Number(r.custoAdicional) || 0;
  if (ci > 0 || emb > 0 || adic > 0) {
    return round2(ci / rendimento + emb + adic);
  }
  return Number(r.custoPorUnidade) || 0;
}

/**
 * Lucro bruto no período: receita − custo dos produtos vendidos
 * (calculado a partir das receitas cadastradas na aba Precificação com o CMV real por unidade).
 * @param {Array<Object>} orders - Pedidos.
 * @param {Array<Object>} [precificacoes] - Receitas de precificação.
 * @param {Array<Object>} [products] - Catálogo de produtos.
 * @returns {{ receita: number, custo: number, lucro: number, margem: number }}
 */
export function lucroBruto(orders, precificacoes = [], products = []) {
  const receita = revenue(orders);
  const recByProd = new Map((precificacoes || []).map((r) => [String(r.produtoId || ''), r]));

  let custoTotal = 0;
  activeOrders(orders).forEach((o) => {
    if (o.pagamento === 'Cortesia') return;
    const itens = Array.isArray(o.itens) ? o.itens : [];
    itens.forEach((item) => {
      if (item.cortesia) return;
      const prodId = resolveItemProductId(item, products);
      const r = recByProd.get(prodId);
      const custoUnit = getReceitaCustoUnitario(r);
      custoTotal += (Number(item.quantidade) || 0) * custoUnit;
    });
  });

  const custo = round2(custoTotal);
  const lucro = round2(receita - custo);
  const margem = receita > 0 ? round2((lucro / receita) * 100) : 0;
  const cmvPct = receita > 0 ? round2((custo / receita) * 100) : 0;

  return {
    receita: round2(receita),
    custo,
    lucro,
    margem,
    cmvPct,
  };
}

/**
 * Faturamento agrupado por forma de pagamento (apenas pedidos ativos e não cortesias).
 * @param {Array<Object>} orders - Pedidos.
 * @returns {Object} Mapa método -> valor total faturado.
 */
export function revenueByPaymentMethod(orders) {
  const result = { 'PIX': 0, 'Crédito': 0, 'Débito': 0, 'Dinheiro': 0 };
  activeOrders(orders).forEach((o) => {
    if (o.pagamento === 'Cortesia') return;
    const pag = o.pagamento || 'PIX';
    if (result[pag] != null) {
      result[pag] += Number(o.valorTotal) || 0;
    } else {
      result[pag] = (result[pag] || 0) + (Number(o.valorTotal) || 0);
    }
  });
  return roundMap(result);
}

/** Métodos de entrega suportados no dashboard. */
export const DELIVERY_METHODS = ['Retirada', 'Entrega Própria', 'Uber Cliente'];

/**
 * Normaliza o método de entrega de um pedido.
 * @param {string} entrega - Tipo ou texto de entrega informado.
 * @returns {string} Método de entrega normalizado.
 */
export function normalizeDeliveryMethod(entrega) {
  const e = String(entrega || '').trim();
  if (DELIVERY_METHODS.includes(e)) return e;
  if (e.toLowerCase().startsWith('entrega')) return 'Entrega Própria';
  if (e.toLowerCase().startsWith('uber')) return 'Uber Cliente';
  return 'Retirada';
}

/**
 * Agrupa quantidade de pedidos e faturamento por canal de entrega (Retirada, Entrega Própria, Uber Cliente).
 * Ignora pedidos cancelados. Cortesias contam como pedidos realizados, mas com receita 0.
 * @param {Array<Object>} orders - Pedidos.
 * @returns {Object} Mapa método -> { count: number, revenue: number }.
 */
export function summaryByDeliveryMethod(orders) {
  const result = {
    'Retirada': { count: 0, revenue: 0 },
    'Entrega Própria': { count: 0, revenue: 0 },
    'Uber Cliente': { count: 0, revenue: 0 },
  };

  activeOrders(orders).forEach((o) => {
    const method = normalizeDeliveryMethod(o.entrega);
    if (!result[method]) {
      result[method] = { count: 0, revenue: 0 };
    }
    result[method].count += 1;
    if (o.pagamento !== 'Cortesia') {
      result[method].revenue += Number(o.valorTotal) || 0;
    }
  });

  Object.keys(result).forEach((key) => {
    result[key].revenue = Math.round(result[key].revenue * 100) / 100;
  });

  return result;
}

/**
 * Resume as encomendas do dia atual para a visão operacional da cozinha.
 * Considera apenas pedidos não cancelados cuja data seja a data informada.
 * @param {Array<Object>} orders - Lista de pedidos.
 * @param {string} [todayStr] - Data no formato YYYY-MM-DD (injetável para testes).
 * @returns {{ total: number, pendentes: number, prontas: number, receita: number, orders: Array<Object> }}
 */
export function todayOrdersSummary(orders, todayStr = '') {
  const targetDate = todayStr || new Date().toISOString().slice(0, 10);
  const todayOrders = (orders || []).filter((o) => !isCancelled(o) && o.data === targetDate);

  let pendentes = 0;
  let prontas = 0;
  let receita = 0;

  todayOrders.forEach((o) => {
    if (o.status === 'Concluído' || o.status === 'Embalado') {
      prontas += 1;
    } else {
      pendentes += 1;
    }
    if (o.pagamento !== 'Cortesia') {
      receita += Number(o.valorTotal) || 0;
    }
  });

  return {
    total: todayOrders.length,
    pendentes,
    prontas,
    receita: Math.round(receita * 100) / 100,
    orders: todayOrders,
  };
}

/**
 * Apura os insumos em nível crítico ou zerados no inventário.
 * @param {Array<Object>} insumos - Lista de insumos.
 * @returns {{ totalCriticos: number, zerados: number, baixos: number, items: Array<Object> }}
 */
export function lowStockInsumosSummary(insumos) {
  const items = [];
  let zerados = 0;
  let baixos = 0;

  (insumos || []).forEach((item) => {
    const atual = Number(item.estoqueAtual) || 0;
    const min = item.estoqueMinimo != null && item.estoqueMinimo !== '' ? Number(item.estoqueMinimo) : null;
    const isZero = atual <= 0;
    const isBaixo = min != null && min > 0 && atual <= min;

    if (isZero || isBaixo) {
      if (isZero) zerados += 1;
      else baixos += 1;

      items.push({
        id: item.id,
        nome: item.nome,
        estoqueAtual: atual,
        estoqueMinimo: min,
        unidade: item.unidade || 'un',
        status: isZero ? 'Zerado' : 'Baixo',
      });
    }
  });

  items.sort((a, b) => {
    if (a.status === 'Zerado' && b.status !== 'Zerado') return -1;
    if (b.status === 'Zerado' && a.status !== 'Zerado') return 1;
    return a.estoqueAtual - b.estoqueAtual;
  });

  return {
    totalCriticos: items.length,
    zerados,
    baixos,
    items,
  };
}

/**
 * Resume o saldo disponível de produtos prontos para entrega imediata.
 * @param {Array<Object>} products - Produtos do catálogo.
 * @param {Function} [disponivelFn] - Função para obter saldo disponível de um produto (injetável).
 * @returns {{ totalUnidades: number, totalProdutosComEstoque: number, items: Array<Object> }}
 */
export function prontaEntregaSummary(products, disponivelFn = () => 0) {
  let totalUnidades = 0;
  const items = [];

  (products || []).forEach((p) => {
    if (p.controlaEstoque === true) {
      const qtd = Math.max(0, Number(disponivelFn(p)) || 0);
      if (qtd > 0) {
        totalUnidades += qtd;
        items.push({
          id: p.id,
          titulo: p.titulo,
          tipoProduto: p.tipoProduto,
          disponivel: qtd,
        });
      }
    }
  });

  return {
    totalUnidades,
    totalProdutosComEstoque: items.length,
    items,
  };
}

/**
 * Identifica o ID do produto para um item de pedido.
 */
function resolveItemProductId(item, products = []) {
  if (item && item.produtoId) return String(item.produtoId);
  const sabor = String(item && item.sabor ? item.sabor : '').trim().toLowerCase();
  const match = (products || []).find((p) =>
    p.tipoProduto === item.tipoProduto &&
    (p.tamanho || '') === (item.tamanho || '') &&
    Number(p.valor) === Number(item.valorUnitario) &&
    (!sabor || String(p.titulo || '').trim().toLowerCase() === sabor)
  ) || (products || []).find((p) =>
    p.tipoProduto === item.tipoProduto &&
    (p.tamanho || '') === (item.tamanho || '') &&
    Number(p.valor) === Number(item.valorUnitario)
  );
  return match ? String(match.id) : '';
}

/**
 * Quantidade de pedidos por status (todos os status, inclusive
 * cancelados — é o retrato do fluxo).
 * @param {Array<Object>} orders - Pedidos.
 * @returns {Object} Mapa status -> quantidade de pedidos.
 */
export function countByStatus(orders) {
  const counts = {};
  STATUS_ORDER.forEach((s) => {
    counts[s] = 0;
  });
  (orders || []).forEach((o) => {
    if (Object.prototype.hasOwnProperty.call(counts, o.status)) {
      counts[o.status] += 1;
    }
  });
  return counts;
}

/**
 * Soma a quantidade de itens em pedidos não cancelados com pagamento Cortesia.
 * @param {Array<Object>} orders - Pedidos.
 * @returns {number} Total de itens cortesia.
 */
export function countCortesia(orders) {
  return activeOrders(orders).reduce((total, o) => {
    const qtd = (Array.isArray(o.itens) ? o.itens : []).reduce((s, item) => {
      const isCortesiaItem = item.cortesia || o.pagamento === 'Cortesia';
      return s + (isCortesiaItem ? (Number(item.quantidade) || 0) : 0);
    }, 0);
    return total + qtd;
  }, 0);
}

/* ---------- Agregações por data / produto / sabor ---------- */

/**
 * Faturamento por dia (soma dos valorTotal, sem cancelados).
 * @param {Array<Object>} orders - Pedidos.
 * @returns {Array<{ date: string, value: number }>} Ordenado por data.
 */
export function dailyRevenue(orders) {
  const map = {};
  activeOrders(orders).forEach((o) => {
    const d = o.data || '';
    if (!d) return;
    map[d] = (map[d] || 0) + (Number(o.valorTotal) || 0);
  });
  return Object.keys(map)
    .sort()
    .map((date) => ({ date, value: round2(map[date]) }));
}

/**
 * Receita por tipo de produto (soma qtd × valor dos itens).
 * @param {Array<Object>} orders - Pedidos.
 * @returns {Object} Mapa tipo -> receita.
 */
export function revenueByProduct(orders) {
  const map = {};
  forEachItem(orders, (item, o) => {
    if (item.cortesia || o.pagamento === 'Cortesia') return;
    const type = item.tipoProduto || 'Outros';
    map[type] = (map[type] || 0) + (Number(item.quantidade) || 0) * (Number(item.valorUnitario) || 0);
  });
  return roundMap(map);
}

/**
 * Quantidade por tipo de produto (soma das quantidades dos itens).
 * @param {Array<Object>} orders - Pedidos.
 * @returns {Object} Mapa tipo -> quantidade.
 */
export function quantityByProduct(orders) {
  const map = {};
  forEachItem(orders, (item, o) => {
    if (item.cortesia || o.pagamento === 'Cortesia') return;
    const type = item.tipoProduto || 'Outros';
    map[type] = (map[type] || 0) + (Number(item.quantidade) || 0);
  });
  return map;
}

/**
 * Quantidade por sabor (soma das quantidades dos itens).
 * @param {Array<Object>} orders - Pedidos.
 * @returns {Object} Mapa sabor -> quantidade.
 */
export function quantityByFlavor(orders) {
  const map = {};
  forEachItem(orders, (item, o) => {
    if (item.cortesia || o.pagamento === 'Cortesia') return;
    const sabor = (item.sabor || '').trim();
    if (!sabor) return;
    map[sabor] = (map[sabor] || 0) + (Number(item.quantidade) || 0);
  });
  return map;
}

/**
 * Receita por sabor (soma qtd × valor dos itens).
 * @param {Array<Object>} orders - Pedidos.
 * @returns {Object} Mapa sabor -> receita.
 */
export function revenueByFlavor(orders) {
  const map = {};
  forEachItem(orders, (item, o) => {
    if (item.cortesia || o.pagamento === 'Cortesia') return;
    const sabor = (item.sabor || '').trim();
    if (!sabor) return;
    map[sabor] = (map[sabor] || 0) + (Number(item.quantidade) || 0) * (Number(item.valorUnitario) || 0);
  });
  return roundMap(map);
}

/* ---------- Rankings ---------- */

/**
 * Ranking de sabores por quantidade vendida.
 * @param {Array<Object>} orders - Pedidos.
 * @param {number} [limit=5] - Quantos itens retornar.
 * @returns {Array<{ sabor: string, quantidade: number }>}
 */
export function rankingSabores(orders, limit = 5) {
  return toRanking(quantityByFlavor(orders), 'sabor', limit);
}

/**
 * Ranking de produtos por quantidade vendida.
 * @param {Array<Object>} orders - Pedidos.
 * @param {number} [limit=3] - Quantos itens retornar.
 * @returns {Array<{ produto: string, quantidade: number }>}
 */
export function rankingProdutos(orders, limit = 3) {
  return toRanking(quantityByProduct(orders), 'produto', limit);
}

/* ---------- Helpers internos ---------- */

/**
 * Percorre os itens dos pedidos não cancelados.
 */
function forEachItem(orders, cb) {
  activeOrders(orders).forEach((o) => {
    (Array.isArray(o.itens) ? o.itens : []).forEach((item) => cb(item, o));
  });
}

/**
 * Converte um mapa em ranking ordenado (decrescente).
 */
function toRanking(map, keyName, limit) {
  return Object.entries(map)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name, quantidade]) => ({ [keyName]: name, quantidade }));
}

/**
 * Arredonda para 2 casas decimais.
 */
function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

/**
 * Arredonda todos os valores de um mapa.
 */
function roundMap(map) {
  Object.keys(map).forEach((k) => {
    map[k] = round2(map[k]);
  });
  return map;
}

/* ---------- Filtro e agregações por tipo de produto ---------- */

/**
 * Projeta os pedidos mantendo apenas os itens do tipo informado.
 * O valorTotal é recalculado a partir dos itens filtrados.
 * Pedidos sem nenhum item do tipo são excluídos.
 * @param {Array<Object>} orders - Pedidos.
 * @param {string} type - Tipo de produto ('Fatia' | 'Punkitos' | 'Bolo Inteiro' | 'Docinho').
 * @returns {Array<Object>} Pedidos projetados para o tipo.
 */
export function filterByType(orders, type) {
  if (!type || type === 'all') return orders || [];
  return (orders || [])
    .map((o) => {
      const isCortesiaOrder = o.pagamento === 'Cortesia';
      const itens = (Array.isArray(o.itens) ? o.itens : []).filter((item) => {
        if (item.tipoProduto === type) return true;
        if (type === 'Bolo Inteiro' && item.tipoProduto === 'Bolo Naked') return true;
        return false;
      });
      if (itens.length === 0) return null;
      const valorTotal = isCortesiaOrder
        ? 0
        : round2(
            itens.reduce(
              (s, item) =>
                s + (item.cortesia ? 0 : (Number(item.quantidade) || 0) * (Number(item.valorUnitario) || 0)),
              0
            )
          );
      return { ...o, itens, valorTotal };
    })
    .filter(Boolean);
}

/**
 * Retorna um resumo compacto por tipo de produto: quantidade vendida,
 * receita e sabor mais vendido do período.
 * @param {Array<Object>} orders - Pedidos (já filtrados por período se necessário).
 * @returns {Object} Mapa tipo -> { quantidade, receita, topSabor }.
 */
export function summaryByType(orders, customTypes = null) {
  const tipos = Array.isArray(customTypes) && customTypes.length > 0
    ? customTypes
    : ['Fatia', 'Punkitos', 'Bolo Inteiro', 'Docinho'];
  const result = {};
  tipos.forEach((tipo) => {
    const filtered = filterByType(activeOrders(orders), tipo);
    const flavors = quantityByFlavor(filtered);
    const top = Object.entries(flavors).sort((a, b) => b[1] - a[1])[0];
    result[tipo] = {
      quantidade: totalQuantitySold(filtered),
      receita: revenue(filtered),
      topSabor: top ? top[0] : '—',
    };
  });
  return result;
}

/**
 * Rankings de sabores separados por tipo de produto.
 * @param {Array<Object>} orders - Pedidos do período.
 * @param {number} [limit=5] - Quantidade de itens por ranking.
 * @param {Array<string>|null} [customTypes=null] - Categorias customizadas da brand.
 * @returns {Object} Mapa tipo -> Array<{ sabor, quantidade }>.
 */
export function rankingsByType(orders, limit = 5, customTypes = null) {
  const tipos = Array.isArray(customTypes) && customTypes.length > 0
    ? customTypes
    : ['Fatia', 'Punkitos', 'Bolo Inteiro', 'Docinho'];
  const result = {};
  tipos.forEach((tipo) => {
    const filtered = filterByType(activeOrders(orders), tipo);
    result[tipo] = rankingSabores(filtered, limit);
  });
  return result;
}

/**
 * Calcula a Margem de Contribuição total dos pedidos ativos no período
 * e compara com a meta mensal de Custos Fixos + Pró-Labore.
 * @param {Array<Object>} orders - Pedidos do período.
 * @param {Array<Object>} products - Catálogo de produtos.
 * @param {Array<Object>} receitas - Fichas técnicas de precificação.
 * @param {Function} [calcularPricingFn] - Função de cálculo de precificação (pricing.calcular).
 * @param {Array<Object>} [insumos] - Insumos cadastrados.
 * @param {Array<Object>} [bases] - Bases cadastradas.
 * @param {Object} [rates] - Parâmetros de custos calculados.
 * @returns {{ metaMensal: number, margemTotal: number, percentual: number, restante: number, atingido: boolean }}
 */
export function breakEvenProgress(orders, products = [], receitas = [], calcularPricingFn = null, insumos = [], bases = [], rates = null) {
  const metaMensal = round2((rates && rates.totalCustosFixos ? rates.totalCustosFixos : 0) + (rates && rates.totalMaoDeObraMensal ? rates.totalMaoDeObraMensal : 0));
  const taxasDeducoesPct = Number(rates && rates.deducoesVendaPct ? rates.deducoesVendaPct : 0);

  const prodById = new Map((products || []).map((p) => [String(p.id), p]));
  const recsByProd = new Map((receitas || []).map((r) => [String(r.produtoId || ''), r]));

  let margemTotal = 0;

  activeOrders(orders).forEach((order) => {
    if (order.pagamento === 'Cortesia') return;
    const itens = Array.isArray(order.itens) && order.itens.length > 0
      ? order.itens
      : [{
          quantidade: order.quantidade || 1,
          valorUnitario: order.valorTotal || 0,
          tipoProduto: order.tipoProduto,
          sabor: order.sabor,
          tamanho: order.tamanho,
          produtoId: order.produtoId,
          cortesia: false,
        }];

    itens.forEach((item) => {
      if (item.cortesia) return;
      const qtd = Number(item.quantidade) || 0;
      const precoUnit = Number(item.valorUnitario) || 0;
      if (qtd <= 0 || precoUnit <= 0) return;

      const prodId = resolveItemProductId(item, products);
      const rec = prodId ? recsByProd.get(prodId) : null;
      let cmvUnit = 0;

      if (rec && typeof calcularPricingFn === 'function') {
        const calc = calcularPricingFn(rec, insumos, bases, rates);
        cmvUnit = calc.custoRealUnitario || 0;
      } else if (rec) {
        cmvUnit = getReceitaCustoUnitario(rec);
      }

      const deducoesUnit = precoUnit * (taxasDeducoesPct / 100);
      const mcUnit = Math.max(0, precoUnit - cmvUnit - deducoesUnit);
      margemTotal += mcUnit * qtd;
    });
  });

  margemTotal = round2(margemTotal);
  const percentual = metaMensal > 0 ? round2((margemTotal / metaMensal) * 100) : (margemTotal > 0 ? 100 : 0);
  const restante = metaMensal > margemTotal ? round2(metaMensal - margemTotal) : 0;
  const excedente = margemTotal > metaMensal ? round2(margemTotal - metaMensal) : 0;
  const atingido = metaMensal > 0 && margemTotal >= metaMensal;

  return {
    metaMensal,
    margemTotal,
    percentual,
    restante,
    excedente,
    atingido,
  };
}

const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

/**
 * Analisa a faixa de datas para contextualizar o card de Ponto de Equilíbrio.
 * Detecta se o filtro selecionado corresponde a um mês calendário já encerrado
 * ou a um período em aberto (mês atual / padrão).
 * @param {{ from?: string, to?: string }} range - Faixa de datas { from, to } em ISO (YYYY-MM-DD).
 * @param {Date} [now=new Date()] - Data de referência (injetável para testes).
 * @returns {{ isClosed: boolean, isPastMonth: boolean, isCurrentMonth: boolean, label: string }}
 */
export function analyzePeriod(range, now = new Date()) {
  const from = (range && range.from) || '';
  const to = (range && range.to) || '';

  const nowY = now.getFullYear();
  const nowM = now.getMonth() + 1; // 1..12

  if (!from && !to) {
    return {
      isClosed: false,
      isPastMonth: false,
      isCurrentMonth: true,
      label: 'Mês Atual (Em Aberto)',
    };
  }

  const fromParts = from ? from.split('-').map(Number) : [];
  const toParts = to ? to.split('-').map(Number) : [];

  if (fromParts.length === 3 && toParts.length === 3) {
    const [fY, fM, fD] = fromParts;
    const [tY, tM, tD] = toParts;

    const lastDayOfMonth = new Date(fY, fM, 0).getDate();
    const isFullMonth = fY === tY && fM === tM && fD === 1 && tD === lastDayOfMonth;

    if (isFullMonth) {
      const isPast = (fY < nowY) || (fY === nowY && fM < nowM);
      const monthName = MONTH_NAMES[fM - 1] || '';
      if (isPast) {
        return {
          isClosed: true,
          isPastMonth: true,
          isCurrentMonth: false,
          label: `${monthName}/${fY} (Mês Encerrado)`,
        };
      }
      if (fY === nowY && fM === nowM) {
        return {
          isClosed: false,
          isPastMonth: false,
          isCurrentMonth: true,
          label: 'Mês Atual (Em Aberto)',
        };
      }
    }

    const startOfCurrentMonthISO = `${nowY}-${String(nowM).padStart(2, '0')}-01`;
    if (to < startOfCurrentMonthISO) {
      return {
        isClosed: true,
        isPastMonth: false,
        isCurrentMonth: false,
        label: 'Período Encerrado',
      };
    }
  }

  return {
    isClosed: false,
    isPastMonth: false,
    isCurrentMonth: true,
    label: 'Mês Atual (Em Aberto)',
  };
}
