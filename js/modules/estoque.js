/* ============================================================
   ESTOQUE.JS — Controle de estoque (regras de negócio)
   ------------------------------------------------------------
   Modelo DERIVADO (sem contador que dessincroniza):
     disponível(p) = produzido(p) − reservado(p) − vendido(p)

   - produzido(p): soma das quantidades do log de produções.
   - reservado(p): soma dos itens de pedidos que CONSOMEM estoque
     (consomeEstoque = true) ainda em andamento — Pendente,
     Em Produção e Embalado. O produto fica retido e não pode ser
     vendido de novo.
   - vendido(p):   soma dos itens de pedidos que CONSOMEM estoque
     (consomeEstoque = true) e já foram CONCLUÍDOS. Pedidos
     importados/históricos não consomem (consomeEstoque = false).

   Ciclo de um pedido:
     Pendente/Em Produção/Embalado  -> RESERVA o estoque
     Concluído                       -> Reserva vira VENDA
     Cancelado                       -> Libera para DISPONÍVEL

   REGRA ATUAL: TODOS os produtos precisam de produção para funcionar.
   O campo "controlaEstoque" foi descontinuado — a produção agora é
   obrigatória para qualquer produto do catálogo.
   ============================================================ */

import * as storage from './storage.js';
import * as product from './product.js';
import * as brandConfig from './brandConfig.js';

/**
 * Identifica se um produto é feito sob encomenda (não depende de produção prévia em estoque).
 * Consulta primeiro a configuração da categoria da brand; se não houver, usa fallback padrão.
 * @param {Object} produto - Produto do catálogo.
 * @returns {boolean} true se for sob encomenda.
 */
export function isSobEncomenda(produto) {
  if (!produto || typeof produto !== 'object') return false;
  const tipo = produto.tipoProduto;
  const settings = storage.getBrandSettings();
  if (brandConfig.getCategoryByName(settings, tipo)) {
    return brandConfig.categoryIsSobEncomenda(settings, tipo);
  }
  return tipo === 'Bolo Inteiro' || tipo === 'Bolo Naked' || tipo === 'Adicional' || tipo === 'Decoração';
}

/**
 * Resolve o produto do catálogo correspondente a um item de pedido.
 * Prioriza o produtoId (novo formato); senão casa por tipo+tamanho+valor.
 * @param {Object} item - Item de pedido.
 * @returns {Object|undefined} Produto do catálogo (ou undefined).
 */
export function resolveProduct(item) {
  if (!item || typeof item !== 'object') {
    return undefined;
  }
  if (item.produtoId) {
    const byId = product.getProducts().find((p) => p.id === item.produtoId);
    if (byId) return byId;
  }
  return product.matchProduct(item);
}

/**
 * Total de unidades produzidas de um produto.
 * @param {string} produtoId - Id do produto.
 * @returns {number} Soma das quantidades produzidas.
 */
export function totalProduzido(produtoId) {
  return storage
    .getAllProductions()
    .filter((pr) => pr.produtoId === produtoId)
    .reduce((sum, pr) => sum + (Number(pr.quantidade) || 0), 0);
}

/**
 * Total de unidades produzidas de um produto em um intervalo de datas.
 * Se nenhuma faixa for informada, retorna o total geral.
 * @param {string} produtoId - Id do produto.
 * @param {{ from?: string, to?: string }} [range] - Faixa de datas { from, to }.
 * @returns {number} Soma das quantidades produzidas no período.
 */
export function produzidoNoPeriodo(produtoId, range = {}) {
  const from = range && range.from ? range.from : '';
  const to = range && range.to ? range.to : '';

  return storage
    .getAllProductions()
    .filter((pr) => {
      if (pr.produtoId !== produtoId) return false;
      const data = String(pr.data || '');
      if (from && data < from) return false;
      if (to && data > to) return false;
      return true;
    })
    .reduce((sum, pr) => sum + (Number(pr.quantidade) || 0), 0);
}

/**
 * Total de unidades vendidas (pedidos Concluídos que consomem estoque).
 * @param {string} produtoId - Id do produto.
 * @param {string} [excludeOrderId] - Id de pedido a ignorar (o que está sendo editado).
 * @returns {number} Soma das quantidades vendidas.
 */
export function totalVendido(produtoId, excludeOrderId = '') {
  let total = 0;
  storage.getAll().forEach((o) => {
    if (o.id === excludeOrderId) return;
    if (!o.consomeEstoque || o.status !== 'Concluído') return;
    (Array.isArray(o.itens) ? o.itens : []).forEach((item) => {
      const p = resolveProduct(item);
      if (p && p.id === produtoId) {
        total += Number(item.quantidade) || 0;
      }
    });
  });
  return total;
}

/**
 * Total de unidades vendidas (pedidos Concluídos que consomem estoque) dentro de um intervalo de datas.
 * Se nenhuma faixa for informada, retorna o total geral vendido.
 * @param {string} produtoId - Id do produto.
 * @param {{ from?: string, to?: string }} [range] - Faixa de datas { from, to }.
 * @param {string} [excludeOrderId] - Id de pedido a ignorar.
 * @returns {number} Soma das quantidades vendidas no período.
 */
export function vendidoNoPeriodo(produtoId, range = {}, excludeOrderId = '') {
  const from = range && range.from ? range.from : '';
  const to = range && range.to ? range.to : '';

  let total = 0;
  storage.getAll().forEach((o) => {
    if (o.id === excludeOrderId) return;
    if (!o.consomeEstoque || o.status !== 'Concluído') return;
    const data = String(o.data || '');
    if (from && data < from) return false;
    if (to && data > to) return false;
    (Array.isArray(o.itens) ? o.itens : []).forEach((item) => {
      const p = resolveProduct(item);
      if (p && p.id === produtoId) {
        total += Number(item.quantidade) || 0;
      }
    });
  });
  return total;
}

/**
 * Status de pedido em andamento que RESERVAM estoque (ainda não vendidos).
 * @type {string[]}
 */
const STATUS_RESERVA = ['Pendente', 'Em Produção', 'Embalado'];

/**
 * Total de unidades reservadas (pedidos em andamento que consomem estoque).
 * Um produto retido por pedidos abertos não pode ser vendido de novo.
 * @param {string} produtoId - Id do produto.
 * @param {string} [excludeOrderId] - Id de pedido a ignorar (o que está sendo editado).
 * @returns {number} Soma das quantidades reservadas.
 */
export function totalReservado(produtoId, excludeOrderId = '') {
  let total = 0;
  storage.getAll().forEach((o) => {
    if (o.id === excludeOrderId) return;
    if (!o.consomeEstoque || !STATUS_RESERVA.includes(o.status)) return;
    (Array.isArray(o.itens) ? o.itens : []).forEach((item) => {
      const p = resolveProduct(item);
      if (p && p.id === produtoId) {
        total += Number(item.quantidade) || 0;
      }
    });
  });
  return total;
}

/**
 * Estoque disponível de um produto. Como a produção é obrigatória para
 * vender, todos os produtos têm estoque calculado:
 * produzido − reservado − vendido.
 * @param {Object} produto - Produto do catálogo.
 * @param {string} [excludeOrderId] - Id de pedido a ignorar no cálculo.
 * @returns {number} Unidades disponíveis.
 */
export function disponivel(produto, excludeOrderId = '') {
  if (!produto) {
    return 0;
  }
  return (
    totalProduzido(produto.id) -
    totalReservado(produto.id, excludeOrderId) -
    totalVendido(produto.id, excludeOrderId)
  );
}

/**
 * Disponibilidade por item de pedido (para exibição no formulário).
 * @param {Object} item - Item de pedido.
 * @returns {{ produto: (Object|undefined), disponivel: number }} Info do item.
 */
export function disponivelPorItem(item) {
  const produto = resolveProduct(item);
  return { produto, disponivel: disponivel(produto) };
}

/**
 * Valida uma lista de itens contra o estoque disponível.
 * A produção é obrigatória para vender: qualquer produto cuja quantidade
 * do pedido exceda o disponível (já descontados os reservados e vendidos,
 * inclusive sem produção registrada) é erro.
 * @param {Array<Object>} itens - Itens de um pedido.
 * @param {{ excludeOrderId?: string }} [options] - Id do pedido sendo editado
 *   (para não contar o próprio consumo atual contra o novo pedido).
 * @returns {Array<Object>} Erros: [{ produto, item, disponivel, produzido, reservado, faltante }].
 */
export function validateItens(itens, options = {}) {
  const excludeOrderId = options.excludeOrderId || '';
  const errors = [];
  (itens || []).forEach((item) => {
    const produto = resolveProduct(item);
    if (!produto || isSobEncomenda(produto)) {
      return;
    }
    const qtd = Number(item.quantidade) || 0;
    const produzido = totalProduzido(produto.id);
    const reservado = totalReservado(produto.id, excludeOrderId);
    const disp = disponivel(produto, excludeOrderId);
    if (qtd > disp) {
      errors.push({
        produto,
        item,
        disponivel: disp,
        produzido,
        reservado,
        faltante: qtd - disp,
      });
    }
  });
  return errors;
}

/**
 * Filtra os produtos que podem ser vendidos no momento (disponível > 0 ou Sob Encomenda).
 * Produtos Sob Encomenda (Bolo Inteiro, Bolo Naked, Adicional, Decoração) estão sempre disponíveis.
 * Produtos de pronta entrega (Fatia, Punkitos) exigem saldo em estoque > 0.
 * Ao editar, pode-se informar um id "obrigatório" (item já presente no pedido).
 * @param {Array<Object>} produtos - Lista de produtos do catálogo.
 * @param {{ excludeOrderId?: string, requiredId?: string }} [options]
 *   - excludeOrderId: pedido em edição (não contar a própria reserva).
 *   - requiredId: produto que sempre aparece (item já no pedido).
 * @returns {Array<Object>} Produtos vendáveis.
 */
export function produtosDisponiveis(produtos = [], options = {}) {
  const excludeOrderId = options.excludeOrderId || '';
  const requiredId = options.requiredId || '';
  return (produtos || []).filter(
    (p) => p.id === requiredId || isSobEncomenda(p) || disponivel(p, excludeOrderId) > 0
  );
}

/**
 * Descreve o motivo de um erro de estoque de forma legível para o usuário.
 * Diferencia "nunca produzido" de "produção insuficiente" e menciona o
 * estoque retido por pedidos em andamento quando for o caso.
 * @param {Object} erro - Item do retorno de validateItens.
 * @returns {string} Ex.: "Fatia de chocolate — sem produção registrada."
 */
export function describeErro(erro) {
  const nome = nomeProduto(erro.produto) || 'Produto';
  if (erro.produzido <= 0) {
    return `${nome} — sem produção registrada (produza antes de vender).`;
  }
  const falta = Math.max(0, erro.faltante);
  if (erro.reservado > 0) {
    return `${nome} — disponível: ${erro.disponivel}, ${erro.reservado} reservado(s) e faltam ${falta} (produza mais ${falta}).`;
  }
  return `${nome} — disponível: ${erro.disponivel}, faltam ${falta} (produza mais ${falta}).`;
}

/**
 * Nome legível de um produto (com tamanho em Bolo Inteiro e Bolo Naked).
 * @param {Object} produto - Produto do catálogo.
 * @returns {string} Ex.: "Fatia de chocolate" ou "Bolo M Red Velvet".
 */
export function nomeProduto(produto) {
  if (!produto) return '';
  const base = produto.titulo || 'Produto';
  const isCake = produto.tipoProduto === 'Bolo Inteiro' || produto.tipoProduto === 'Bolo Naked';
  if (isCake && produto.tamanho) {
    return `${base} (${produto.tamanho})`;
  }
  return produto.tipoProduto ? `${base} (${produto.tipoProduto})` : base;
}

/**
 * Classifica o nível do estoque para exibição (badge colorido).
 * @param {number} disponivel - Unidades disponíveis.
 * @returns {string} "empty" | "low" | "ok".
 */
export function stockStatus(disponivel) {
  if (disponivel <= 0) return 'empty';
  if (disponivel <= 5) return 'low';
  return 'ok';
}

/**
 * Gera um id único para uma produção.
 * @returns {string} Id no formato "pr<timestamp>-<aleatório>".
 */
export function generateProductionId() {
  return `pr${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Constrói uma lista de registros de produção a partir de uma fornada (lote).
 * Ignora itens com quantidade <= 0, arredonda inteiros e preenche id, data e observação.
 * @param {Array<{ produtoId: string, quantidade: number, observacao?: string, id?: string, data?: string }>} items
 * @param {{ data?: string, observacaoGeral?: string }} [options]
 * @returns {Array<{ id: string, produtoId: string, quantidade: number, data: string, observacao: string }>}
 */
export function buildBatchProductions(items = [], options = {}) {
  const data = options.data || new Date().toISOString().slice(0, 10);
  const obsGeral = (options.observacaoGeral || '').trim();

  return (items || [])
    .map((item) => {
      if (!item || !item.produtoId) return null;
      const qtd = Math.floor(Number(item.quantidade) || 0);
      if (qtd <= 0) return null;
      const obsItem = (item.observacao || '').trim();
      const observacaoFinal = obsItem && obsGeral ? `${obsGeral} — ${obsItem}` : (obsItem || obsGeral);
      return {
        id: item.id || generateProductionId(),
        produtoId: String(item.produtoId),
        quantidade: qtd,
        data: item.data || data,
        observacao: observacaoFinal,
      };
    })
    .filter(Boolean);
}

