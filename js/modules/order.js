/* ============================================================
   ORDER.JS — Modelo do pedido + regras de negócio
   ------------------------------------------------------------
   Centraliza:
   - criação de pedidos (com id e número auto-incrementado)
   - itens do pedido (cada um com sabor, quantidade e valor)
   - cálculo do valor total
   - validação de campos obrigatórios
   - geração de id único (sem dependência de biblioteca)

   Estrutura do pedido:
   {
     id, numero, data, cliente, contato,
     itens: [
       { tipoProduto, tamanho (só Bolo Inteiro), sabor, quantidade, valorUnitario }
     ],
     quantidade,   // total de itens (soma das quantidades)
     valorTotal,   // soma dos totais dos itens
     status, pagamento, entrega, observacoes
   }
   ============================================================ */

import * as storage from './storage.js';
import * as brandConfig from './brandConfig.js';

/** Tipos de produto padrão aceitos pelo sistema (compatibilidade). */
export const PRODUCT_TYPES = ['Fatia', 'Punkitos', 'Bolo Inteiro', 'Bolo Naked', 'Docinho', 'Decoração', 'Adicional'];

/** Tamanhos padrão válidos para categorias que utilizam tamanho. */
export const CAKE_SIZES = ['Mini', 'PP', 'P', 'M', 'G', 'GG', 'Bento Cake', 'Coração'];

/** Retorna os tipos de produto configurados para a brand (ativos + fallback). */
export function getProductTypes() {
  try {
    const names = brandConfig.getCategoryNames(storage.getBrandSettings());
    return names.length > 0 ? names : PRODUCT_TYPES;
  } catch {
    return PRODUCT_TYPES;
  }
}

/** Status válidos (fluxo de produção). */
export const STATUSES = [
  'Pendente',
  'Em Produção',
  'Embalado',
  'Concluído',
  'Cancelado',
];

/** Formas de pagamento disponíveis. */
export const PAYMENT_METHODS = ['PIX', 'Dinheiro', 'Crédito', 'Débito', 'Cortesia'];

/**
 * Normaliza a forma de pagamento, mapeando variações vindas do cardápio digital.
 * @param {string} pagamento - Forma de pagamento informada.
 * @returns {string} Forma de pagamento padronizada.
 */
export function normalizePaymentMethod(pagamento) {
  const p = String(pagamento || '').trim();
  if (p === 'Cartão de Crédito') return 'Crédito';
  if (p === 'Cartão de Débito') return 'Débito';
  if (PAYMENT_METHODS.includes(p)) return p;
  return 'PIX';
}

/**
 * Normaliza o método de entrega para compatibilidade com o formulário.
 * @param {string} entrega - Tipo ou texto de entrega informado.
 * @returns {string} Opção padronizada para o seletor.
 */
export function normalizeDeliveryMethod(entrega) {
  const e = String(entrega || '').trim();
  if (DELIVERY_METHODS.includes(e)) return e;
  if (e.toLowerCase().startsWith('entrega')) return 'Entrega Própria';
  if (e.toLowerCase().startsWith('uber')) return 'Uber Cliente';
  return 'Retirada';
}

/**
 * Indica se a forma de pagamento é Cortesia (pedido grátis, R$ 0,00).
 * @param {string} pagamento - Forma de pagamento.
 * @returns {boolean} true quando é Cortesia.
 */
export function isCortesia(pagamento) {
  return String(pagamento || '') === 'Cortesia';
}

/** Formas de entrega disponíveis. */
export const DELIVERY_METHODS = ['Retirada', 'Entrega Própria', 'Uber Cliente'];

/** Número do primeiro pedido. */
const FIRST_ORDER_NUMBER = 1001;

/**
 * Gera um id único usando timestamp + contador/aleatório.
 * Suficiente para uso local sem depender de biblioteca.
 * @returns {string} Id no formato "t<timestamp>-<rand>".
 */
function generateId() {
  return `t${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Retorna o próximo número de pedido, baseado na lista atual.
 * @param {Array<Object>} orders - Lista de pedidos.
 * @returns {number} Maior número + 1 (nunca repete).
 */
export function nextOrderNumber(orders) {
  const max = orders.reduce(
    (highest, order) => Math.max(highest, order.numero || 0),
    FIRST_ORDER_NUMBER - 1
  );
  return max + 1;
}

/**
 * Calcula o valor total de um item: quantidade * valor unitário.
 * @param {number} quantity - Quantidade.
 * @param {number} unitPrice - Valor unitário.
 * @returns {number} Valor total arredondado para 2 casas.
 */
export function calculateTotal(quantity, unitPrice) {
  const qty = Number(quantity) || 0;
  const price = Number(unitPrice) || 0;
  return Math.round(qty * price * 100) / 100;
}

/**
 * Soma o valor unitário dos adicionais vinculados a um item.
 * @param {Object} item - Item do pedido.
 * @returns {number} Soma arredondada em 2 casas.
 */
export function itemAddonsUnitTotal(item) {
  const addons = Array.isArray(item && item.adicionais) ? item.adicionais : [];
  const sum = addons.reduce((acc, a) => acc + Math.max(0, Number(a && a.valor) || 0), 0);
  return Math.round(sum * 100) / 100;
}

/**
 * Retorna o preço unitário efetivo do item (valor base + adicionais vinculados).
 * @param {Object} item - Item do pedido.
 * @returns {number} Valor unitário efetivo arredondado.
 */
export function itemEffectiveUnitPrice(item) {
  const base = Number(item && item.valorUnitario) || 0;
  return Math.round((base + itemAddonsUnitTotal(item)) * 100) / 100;
}

/**
 * Normaliza e sanitiza a lista de itens do pedido.
 * Remove itens vazios (sem produto e sem sabor) e garante números válidos.
 * Preserva modificadores opcionais (pontoCarne, remocoes, adicionais, observacaoItem)
 * apenas quando presentes para manter retrocompatibilidade total.
 * @param {Array<Object>|undefined} rawItems - Itens crus do formulário.
 * @returns {Array<Object>} Itens válidos.
 */
export function normalizeItems(rawItems) {
  if (!Array.isArray(rawItems)) {
    return [];
  }

  return rawItems
    .map((item) => {
      const normalized = {
        produtoId: item.produtoId ? String(item.produtoId) : '',
        tipoProduto: String(item.tipoProduto || '').trim(),
        tamanho: (item.tamanho || '').trim(),
        sabor: (item.sabor || '').trim(),
        quantidade: Number(item.quantidade) || 0,
        valorUnitario: Number(item.valorUnitario) || 0,
        cortesia: Boolean(item.cortesia) || false,
      };

      const ponto = String(item.pontoCarne || '').trim();
      if (ponto) normalized.pontoCarne = ponto;

      const remocoes = Array.isArray(item.remocoes)
        ? [...new Set(item.remocoes.map((r) => String(r || '').trim()).filter(Boolean))]
        : [];
      if (remocoes.length > 0) normalized.remocoes = remocoes;

      const adicionais = Array.isArray(item.adicionais)
        ? item.adicionais
            .filter((a) => a && typeof a === 'object' && String(a.titulo || '').trim())
            .map((a) => ({
              produtoId: a.produtoId ? String(a.produtoId) : '',
              titulo: String(a.titulo).trim(),
              valor: Math.max(0, Math.round((Number(a.valor) || 0) * 100) / 100),
            }))
        : [];
      if (adicionais.length > 0) normalized.adicionais = adicionais;

      const obsItem = String(item.observacaoItem || '').trim();
      if (obsItem) normalized.observacaoItem = obsItem;

      return normalized;
    })
    .filter((item) => item.tipoProduto !== '' || item.sabor !== '');
}

/**
 * Soma a quantidade total de todos os itens.
 * @param {Array<Object>} items - Itens do pedido.
 * @returns {number} Quantidade total.
 */
export function totalQuantity(items) {
  return (items || []).reduce((sum, item) => sum + (Number(item.quantidade) || 0), 0);
}

/**
 * Soma o valor total de todos os itens.
 * @param {Array<Object>} items - Itens do pedido.
 * @returns {number} Valor total arredondado para 2 casas.
 */
export function totalValue(items) {
  const sum = (items || []).reduce(
    (acc, item) => acc + (item.cortesia ? 0 : calculateTotal(item.quantidade, itemEffectiveUnitPrice(item))),
    0
  );
  return Math.round(sum * 100) / 100;
}

/**
 * Soma a quantidade total por tipo de produto (acumulando os itens).
 * @param {Array<Object>} items - Itens dos pedidos.
 * @returns {Object} Mapa tipo -> quantidade (0 quando nenhum).
 */
export function quantityByType(items) {
  const counts = { 'Fatia': 0, 'Punkitos': 0, 'Bolo Inteiro': 0, 'Bolo Naked': 0 };
  (items || []).forEach((item) => {
    const type = item.tipoProduto;
    if (Object.prototype.hasOwnProperty.call(counts, type)) {
      counts[type] += Number(item.quantidade) || 0;
    }
  });
  return counts;
}

/**
 * Valor total do pedido: soma dos itens menos o desconto; 0 quando a forma de pagamento
 * é Cortesia (pedido grátis) ou quando o desconto iguala/supera o subtotal.
 * @param {Array<Object>} items - Itens do pedido.
 * @param {string} pagamento - Forma de pagamento.
 * @param {number} [desconto=0] - Desconto em reais (R$).
 * @returns {number} Valor total arredondado para 2 casas (0 em cortesia).
 */
export function orderTotalValue(items, pagamento, desconto = 0) {
  if (isCortesia(pagamento)) return 0;
  const subtotal = totalValue(items);
  const desc = Math.max(0, Number(desconto) || 0);
  return Math.max(0, Math.round((subtotal - desc) * 100) / 100);
}

/**
 * Cria um novo pedido com valores padronizados.
 * @param {Object} data - Dados do pedido (inclui itens).
 * @param {number} numero - Número do pedido (calculado antes).
 * @returns {Object} Pedido completo.
 */
export function createOrder(data, numero) {
  const items = normalizeItems(data.itens);
  const desconto = Math.max(0, Math.round((Number(data.desconto) || 0) * 100) / 100);

  return {
    id: generateId(),
    numero,
    data: data.data || '',
    cliente: (data.cliente || '').trim(),
    contato: (data.contato || '').trim(),
    itens: items,
    // Agregados calculados (para o dashboard e listas)
    quantidade: totalQuantity(items),
    desconto,
    valorTotal: orderTotalValue(items, data.pagamento, desconto),
    status: data.status || 'Pendente',
    pagamento: data.pagamento || 'PIX',
    entrega: data.entrega || 'Retirada',
    observacoes: (data.observacoes || '').trim(),
    // Pedidos criados pelo app a partir de agora consomem estoque.
    // Importações/legados são marcados como false (histórico).
    consomeEstoque: data.consomeEstoque !== false,
  };
}

/**
 * Duplica um pedido existente: copia todos os dados (incluindo itens),
 * gera novo id, novo número e SEMPRE reinicia o status para "Pendente".
 * @param {Object} order - Pedido original.
 * @param {number} numero - Número do novo pedido.
 * @returns {Object} Novo pedido duplicado.
 */
export function duplicateOrder(order, numero) {
  return {
    ...createOrder(
      {
        data: order.data,
        cliente: order.cliente,
        contato: order.contato,
        itens: (order.itens || []).map((item) => ({ ...item })),
        desconto: order.desconto || 0,
        status: 'Pendente',
        pagamento: order.pagamento,
        entrega: order.entrega,
        observacoes: order.observacoes,
      },
      numero
    ),
    id: generateId(),
  };
}

/**
 * Valida os campos obrigatórios de um pedido.
 * @param {Object} data - Dados brutos (sem id/numero/valorTotal).
 * @returns {{ valid: boolean, errors: Object }} Resultado da validação.
 *   errors mapeia campo -> mensagem de erro.
 */
export function validateOrder(data) {
  const errors = {};

  if (!data.data) {
    errors.data = 'Informe a data.';
  }
  if (!data.cliente || !data.cliente.trim()) {
    errors.cliente = 'Informe o nome do cliente.';
  }

  // Itens: precisa de pelo menos um produto selecionado
  const validTypes = new Set([...PRODUCT_TYPES, ...getProductTypes()]);
  const items = normalizeItems(data.itens);
  if (items.length === 0) {
    errors.itens = 'Adicione pelo menos um produto.';
  } else {
    if (items.some((item) => !validTypes.has(item.tipoProduto))) {
      errors.itens = 'Selecione o produto em cada item.';
    } else if (items.some((item) => item.quantidade <= 0 || item.valorUnitario < 0)) {
      errors.itens = 'Quantidade deve ser maior que zero e valor não negativo.';
    }
  }

  if (data.desconto !== undefined && data.desconto !== '' && data.desconto !== null) {
    const desc = Number(data.desconto);
    if (Number.isNaN(desc) || desc < 0) {
      errors.desconto = 'O desconto não pode ser negativo.';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Lê os pedidos atuais e devolve a estrutura usada pelo modal.
 * (Helper simples para o orderForm não acessar storage diretamente.)
 */
export function getOrders() {
  return storage.getAll();
}
