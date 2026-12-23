/* ============================================================
   INVENTORYFLOW.JS — Produção de Bases e Baixa Automática de Estoque
   ------------------------------------------------------------
   Módulo de regras de negócio para:
   1. Produção de Base (PBA): transforma insumos crus em unidades/peso
      da Base proporcionalmente ao rendimento (ex.: 1.200g carne -> 10
      discos de Blend 120g).
   2. Baixa automática pela Ficha Técnica (Precificação):
      - Itens de Pronta Entrega: abatem ao registrar Produção (e estornam
        ao excluir o lançamento).
      - Itens "Feito na Hora" / Sob Encomenda: abatem ao Concluir Pedido
        (e estornam ao reabrir/cancelar/excluir).
      - Bases na Ficha Técnica: consomem primeiro do estoque pronto da
        Base; se a Base zerar, explodem apenas o restante nos insumos crus.
      - Regra de limite: estoque nunca fica negativo (trava em 0) e retorna
        lista de itens que zeraram/faltaram para aviso discreto.
   ============================================================ */

import * as storage from './storage.js';
import * as estoque from './estoque.js';
import * as brandConfig from './brandConfig.js';
import * as inventory from './inventory.js';
import * as base from './base.js';

/** Arredonda quantidade de estoque com precisão de 3 casas decimais. */
export function round3(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 1000) / 1000;
}

/** Formata quantidade numérica removendo zeros supérfluos. */
export function formatQty(n) {
  return String(round3(n)).replace('.', ',');
}

/**
 * Verifica se a quantidade informada é um múltiplo inteiro positivo do rendimento da base.
 * @param {number} quantidade
 * @param {number} rendimento
 * @returns {boolean}
 */
export function isMultipleOfYield(quantidade, rendimento) {
  const qtd = Number(quantidade);
  const rend = Number(rendimento);
  if (!Number.isFinite(qtd) || !Number.isFinite(rend) || !(qtd > 0) || !(rend > 0)) {
    return false;
  }
  const ratio = qtd / rend;
  const nearest = Math.round(ratio);
  return nearest >= 1 && Math.abs(ratio - nearest) < 1e-6;
}

/**
 * Calcula a prévia de produção de uma Base (PBA) a partir dos seus insumos.
 * Exige que a quantidade produzida seja múltiplo inteiro positivo do rendimento da base.
 * @param {Object} baseObj - Base a produzir.
 * @param {number} quantidadeProduzida - Quantidade desejada (na unidade de rendimento da base).
 * @param {Array<Object>} insumos - Lista atual de insumos do inventário.
 * @returns {Object} Prévia detalhada de consumo e novos saldos.
 */
export function previewBaseProduction(baseObj, quantidadeProduzida, insumos = []) {
  const qtd = round3(quantidadeProduzida);
  const rendimento = Number(baseObj && baseObj.rendimento) || 0;
  const baseAntes = round3((baseObj && baseObj.estoqueAtual) || 0);
  const unidade = (baseObj && baseObj.rendimentoUnidade) || 'unidade';
  const multipleValid = isMultipleOfYield(qtd, rendimento);

  if (!baseObj || !(qtd > 0) || !(rendimento > 0) || !multipleValid) {
    return {
      valid: false,
      invalidMultiple: Boolean(baseObj && qtd > 0 && rendimento > 0 && !multipleValid),
      rendimento,
      quantidadeProduzida: Math.max(0, qtd),
      fator: 0,
      baseAntes,
      baseDepois: baseAntes,
      rendimentoUnidade: unidade,
      items: [],
      hasShortage: false,
    };
  }

  const fator = Math.round(qtd / rendimento);
  const insById = new Map((insumos || []).map((i) => [i.id, i]));
  const items = [];

  (Array.isArray(baseObj.componentes) ? baseObj.componentes : []).forEach((comp) => {
    if (!comp || !comp.insumoId) return;
    const ins = insById.get(comp.insumoId);
    const consumo = round3((Number(comp.quantidade) || 0) * fator);
    if (!(consumo > 0)) return;
    const estoqueAntes = round3(ins ? ins.estoqueAtual : 0);
    const estoqueDepois = Math.max(0, round3(estoqueAntes - consumo));
    const faltante = estoqueAntes < consumo ? round3(consumo - estoqueAntes) : 0;
    items.push({
      insumoId: comp.insumoId,
      nome: ins ? ins.nome : 'Insumo removido',
      unidade: ins ? ins.unidade : 'unidade',
      consumo,
      estoqueAntes,
      estoqueDepois,
      faltante,
      insuficiente: faltante > 0,
    });
  });

  return {
    valid: true,
    invalidMultiple: false,
    rendimento,
    quantidadeProduzida: qtd,
    fator,
    baseAntes,
    baseDepois: round3(baseAntes + qtd),
    rendimentoUnidade: unidade,
    items,
    hasShortage: items.some((i) => i.insuficiente),
  };
}

/**
 * Aplica (de forma imutável) a produção de uma Base:
 * abate os insumos componentes (travando em 0) e soma a quantidade na Base.
 * @param {Object} baseObj - Base a produzir.
 * @param {number} quantidadeProduzida - Quantidade produzida.
 * @param {Array<Object>} insumos - Lista atual de insumos.
 * @param {Array<Object>} bases - Lista atual de bases.
 * @returns {{ insumos: Array<Object>, bases: Array<Object>, preview: Object }}
 */
export function applyBaseProduction(baseObj, quantidadeProduzida, insumos = [], bases = []) {
  const preview = previewBaseProduction(baseObj, quantidadeProduzida, insumos);
  if (!preview.valid) {
    return { insumos: [...insumos], bases: [...bases], preview };
  }

  const consumoByInsumo = new Map();
  preview.items.forEach((it) => {
    consumoByInsumo.set(it.insumoId, round3((consumoByInsumo.get(it.insumoId) || 0) + it.consumo));
  });

  const nextInsumos = (insumos || []).map((ins) => {
    const consumo = consumoByInsumo.get(ins.id);
    if (!consumo) return ins;
    const novoSaldo = Math.max(0, round3((Number(ins.estoqueAtual) || 0) - consumo));
    return { ...ins, estoqueAtual: novoSaldo };
  });

  const nextBases = (bases || []).map((b) => {
    if (b.id !== baseObj.id) return b;
    return { ...b, estoqueAtual: round3((Number(b.estoqueAtual) || 0) + preview.quantidadeProduzida) };
  });

  return { insumos: nextInsumos, bases: nextBases, preview };
}

/**
 * Calcula o consumo de insumos e bases para uma lista de produtos ({ produtoId, quantidade }).
 * Para Bases na ficha técnica: consome primeiro do estoque pronto da Base; se não houver saldo
 * suficiente na Base, explode apenas o restante nos ingredientes crus da Base.
 * @param {Array<{ produtoId: string, quantidade: number }>} items
 * @param {Array<Object>} precificacoes
 * @param {Array<Object>} insumos
 * @param {Array<Object>} bases
 * @returns {{ baseDeltas: Map<string, number>, insumoDeltas: Map<string, number>, hasChanges: boolean }}
 */
export function calculateProductConsumption(items = [], precificacoes = [], insumos = [], bases = []) {
  const recByProd = new Map((precificacoes || []).map((r) => [r.produtoId, r]));
  const baseById = new Map((bases || []).map((b) => [b.id, b]));
  const insById = new Map((insumos || []).map((i) => [i.id, i]));
  const remainingBaseStock = new Map(
    (bases || []).map((b) => [b.id, Math.max(0, round3(Number(b.estoqueAtual) || 0))])
  );

  const baseDeltas = new Map();
  const insumoDeltas = new Map();

  (items || []).forEach((entry) => {
    if (!entry || !entry.produtoId) return;
    const qty = Number(entry.quantidade) || 0;
    if (!(qty > 0)) return;
    const receita = recByProd.get(entry.produtoId);
    if (!receita || !Array.isArray(receita.itens) || receita.itens.length === 0) return;

    const rendReceita = Number(receita.rendimento) > 0 ? Number(receita.rendimento) : 1;
    const fatorReceita = qty / rendReceita;

    receita.itens.forEach((comp) => {
      if (!comp) return;
      const rawQty = Number(comp.quantidade) || 0;
      if (!(rawQty > 0)) return;

      if (comp.baseId) {
        const b = baseById.get(comp.baseId);
        if (!b) return;
        const nativePerRecipe = base.toNativeBaseQuantity(b, rawQty, comp.unidadeUso || '');
        const needed = round3(nativePerRecipe * fatorReceita);
        if (!(needed > 0)) return;

        const availBase = remainingBaseStock.get(b.id) || 0;
        const fromBase = Math.min(needed, availBase);
        if (fromBase > 0) {
          baseDeltas.set(b.id, round3((baseDeltas.get(b.id) || 0) + fromBase));
          remainingBaseStock.set(b.id, round3(availBase - fromBase));
        }

        const shortfall = round3(needed - fromBase);
        if (shortfall > 0 && Number(b.rendimento) > 0 && Array.isArray(b.componentes)) {
          const fatorBase = shortfall / Number(b.rendimento);
          b.componentes.forEach((bc) => {
            if (!bc || !bc.insumoId) return;
            const insConsumo = round3((Number(bc.quantidade) || 0) * fatorBase);
            if (insConsumo > 0) {
              insumoDeltas.set(bc.insumoId, round3((insumoDeltas.get(bc.insumoId) || 0) + insConsumo));
            }
          });
        }
        return;
      }

      if (comp.insumoId) {
        const ins = insById.get(comp.insumoId);
        const nativePerRecipe = ins ? inventory.toNativeQuantity(ins, rawQty, comp.unidadeUso || '') : rawQty;
        const needed = round3(nativePerRecipe * fatorReceita);
        if (needed > 0) {
          insumoDeltas.set(comp.insumoId, round3((insumoDeltas.get(comp.insumoId) || 0) + needed));
        }
      }
    });
  });

  return {
    baseDeltas,
    insumoDeltas,
    hasChanges: baseDeltas.size > 0 || insumoDeltas.size > 0,
  };
}

/**
 * Aplica um plano de consumo sobre insumos e bases (travando em 0 e reportando faltas).
 * @param {{ baseDeltas: Map, insumoDeltas: Map }} plan
 * @param {Array<Object>} insumos
 * @param {Array<Object>} bases
 * @returns {{ insumos: Array<Object>, bases: Array<Object>, shortages: Array<{ nome: string, unidade: string, faltante: number }> }}
 */
export function applyConsumptionPlan(plan, insumos = [], bases = []) {
  const shortages = [];

  const nextInsumos = (insumos || []).map((ins) => {
    const consumo = plan.insumoDeltas.get(ins.id) || 0;
    if (!(consumo > 0)) return ins;
    const atual = round3(Number(ins.estoqueAtual) || 0);
    const novo = Math.max(0, round3(atual - consumo));
    if (atual < consumo) {
      shortages.push({
        nome: ins.nome || 'Insumo',
        unidade: ins.unidade || 'unidade',
        faltante: round3(consumo - atual),
      });
    }
    return { ...ins, estoqueAtual: novo };
  });

  const nextBases = (bases || []).map((b) => {
    const consumo = plan.baseDeltas.get(b.id) || 0;
    if (!(consumo > 0)) return b;
    const atual = round3(Number(b.estoqueAtual) || 0);
    const novo = Math.max(0, round3(atual - consumo));
    return { ...b, estoqueAtual: novo };
  });

  return { insumos: nextInsumos, bases: nextBases, shortages };
}

/**
 * Estorna o consumo de uma lista de produtos (devolve insumos diretos aos insumos e bases às bases).
 * @param {Array<{ produtoId: string, quantidade: number }>} items
 * @param {Array<Object>} precificacoes
 * @param {Array<Object>} insumos
 * @param {Array<Object>} bases
 * @returns {{ insumos: Array<Object>, bases: Array<Object>, hasChanges: boolean }}
 */
export function revertProductConsumption(items = [], precificacoes = [], insumos = [], bases = []) {
  const recByProd = new Map((precificacoes || []).map((r) => [r.produtoId, r]));
  const baseById = new Map((bases || []).map((b) => [b.id, b]));
  const insById = new Map((insumos || []).map((i) => [i.id, i]));
  const baseDeltas = new Map();
  const insumoDeltas = new Map();

  (items || []).forEach((entry) => {
    if (!entry || !entry.produtoId) return;
    const qty = Number(entry.quantidade) || 0;
    if (!(qty > 0)) return;
    const receita = recByProd.get(entry.produtoId);
    if (!receita || !Array.isArray(receita.itens) || receita.itens.length === 0) return;

    const rendReceita = Number(receita.rendimento) > 0 ? Number(receita.rendimento) : 1;
    const fatorReceita = qty / rendReceita;

    receita.itens.forEach((comp) => {
      if (!comp) return;
      const rawQty = Number(comp.quantidade) || 0;
      if (!(rawQty > 0)) return;
      if (comp.baseId) {
        const b = baseById.get(comp.baseId);
        const nativePerRecipe = b ? base.toNativeBaseQuantity(b, rawQty, comp.unidadeUso || '') : rawQty;
        const amount = round3(nativePerRecipe * fatorReceita);
        if (amount > 0) {
          baseDeltas.set(comp.baseId, round3((baseDeltas.get(comp.baseId) || 0) + amount));
        }
      } else if (comp.insumoId) {
        const ins = insById.get(comp.insumoId);
        const nativePerRecipe = ins ? inventory.toNativeQuantity(ins, rawQty, comp.unidadeUso || '') : rawQty;
        const amount = round3(nativePerRecipe * fatorReceita);
        if (amount > 0) {
          insumoDeltas.set(comp.insumoId, round3((insumoDeltas.get(comp.insumoId) || 0) + amount));
        }
      }
    });
  });

  const hasChanges = baseDeltas.size > 0 || insumoDeltas.size > 0;
  if (!hasChanges) {
    return { insumos: [...insumos], bases: [...bases], hasChanges: false };
  }

  const nextInsumos = (insumos || []).map((ins) => {
    const add = insumoDeltas.get(ins.id) || 0;
    if (!(add > 0)) return ins;
    return { ...ins, estoqueAtual: round3((Number(ins.estoqueAtual) || 0) + add) };
  });

  const nextBases = (bases || []).map((b) => {
    const add = baseDeltas.get(b.id) || 0;
    if (!(add > 0)) return b;
    return { ...b, estoqueAtual: round3((Number(b.estoqueAtual) || 0) + add) };
  });

  return { insumos: nextInsumos, bases: nextBases, hasChanges: true };
}

/* ---------- Integração com Storage (respeita chave da brand) ---------- */

/** Verifica se a marca habilitou baixa automática de estoque pela Ficha Técnica. */
export function isAutoDeductionEnabled() {
  return brandConfig.isAutoInventoryDeductionEnabled(storage.getBrandSettings());
}

/** Formata aviso curto e discreto quando algum insumo zera na baixa automática. */
export function formatShortageNotice(shortages = []) {
  if (!Array.isArray(shortages) || shortages.length === 0) return '';
  const nomes = shortages.slice(0, 3).map((s) => s.nome).join(', ');
  const extra = shortages.length > 3 ? ` (+${shortages.length - 3})` : '';
  return `Atenção: saldo zerado no Inventário para ${nomes}${extra}.`;
}

/**
 * Aplica baixa automática ao registrar produções (apenas itens de Pronta Entrega,
 * evitando dupla baixa com itens Feito na Hora que baixam ao Concluir Pedido).
 * @param {Array<{ produtoId: string, quantidade: number }>} productions
 * @returns {{ applied: boolean, shortages: Array }}
 */
export function deductForProductions(productions = []) {
  if (!isAutoDeductionEnabled()) return { applied: false, shortages: [] };
  const allProducts = storage.getAllProducts();
  const prodById = new Map(allProducts.map((p) => [p.id, p]));

  const readyItems = (productions || []).filter((pr) => {
    const p = pr && prodById.get(pr.produtoId);
    return p && !estoque.isSobEncomenda(p);
  });
  if (readyItems.length === 0) return { applied: false, shortages: [] };

  const insumos = storage.getAllInsumos();
  const bases = storage.getAllBases();
  const precificacoes = storage.getAllPrecificacoes();
  const plan = calculateProductConsumption(readyItems, precificacoes, insumos, bases);
  if (!plan.hasChanges) return { applied: false, shortages: [] };

  const res = applyConsumptionPlan(plan, insumos, bases);
  if (plan.insumoDeltas.size > 0) storage.saveInsumos(res.insumos);
  if (plan.baseDeltas.size > 0) storage.saveBases(res.bases);
  return { applied: true, shortages: res.shortages };
}

/**
 * Estorna a baixa automática ao excluir uma produção de Pronta Entrega.
 * @param {{ produtoId: string, quantidade: number }} production
 * @returns {boolean}
 */
export function revertForProduction(production) {
  if (!isAutoDeductionEnabled() || !production) return false;
  const p = storage.getAllProducts().find((x) => x.id === production.produtoId);
  if (!p || estoque.isSobEncomenda(p)) return false;

  const insumos = storage.getAllInsumos();
  const bases = storage.getAllBases();
  const precificacoes = storage.getAllPrecificacoes();
  const res = revertProductConsumption([production], precificacoes, insumos, bases);
  if (!res.hasChanges) return false;

  storage.saveInsumos(res.insumos);
  storage.saveBases(res.bases);
  return true;
}

/** Resolve itens de um pedido que são Feito na Hora / Sob Encomenda (para baixa ao Concluir). */
function extractMadeToOrderItems(orderObj) {
  const itens = Array.isArray(orderObj && orderObj.itens) ? orderObj.itens : [];
  const entries = [];
  itens.forEach((item) => {
    const prod = estoque.resolveProduct(item);
    if (prod && estoque.isSobEncomenda(prod)) {
      entries.push({ produtoId: prod.id, quantidade: Number(item.quantidade) || 0 });
    }
    if (Array.isArray(item.adicionais)) {
      item.adicionais.forEach((ad) => {
        if (ad && ad.produtoId) {
          entries.push({ produtoId: ad.produtoId, quantidade: Number(item.quantidade) || 1 });
        }
      });
    }
  });
  return entries;
}

/**
 * Aplica baixa automática ao concluir um pedido (apenas itens Feito na Hora / Sob Encomenda).
 * @param {Object} orderObj
 * @returns {{ applied: boolean, shortages: Array }}
 */
export function deductForOrder(orderObj) {
  if (!isAutoDeductionEnabled() || !orderObj) return { applied: false, shortages: [] };
  const items = extractMadeToOrderItems(orderObj);
  if (items.length === 0) return { applied: false, shortages: [] };

  const insumos = storage.getAllInsumos();
  const bases = storage.getAllBases();
  const precificacoes = storage.getAllPrecificacoes();
  const plan = calculateProductConsumption(items, precificacoes, insumos, bases);
  if (!plan.hasChanges) return { applied: false, shortages: [] };

  const res = applyConsumptionPlan(plan, insumos, bases);
  if (plan.insumoDeltas.size > 0) storage.saveInsumos(res.insumos);
  if (plan.baseDeltas.size > 0) storage.saveBases(res.bases);
  return { applied: true, shortages: res.shortages };
}

/**
 * Estorna a baixa automática ao reabrir, cancelar ou excluir um pedido que estava Concluído.
 * @param {Object} orderObj
 * @returns {boolean}
 */
export function revertForOrder(orderObj) {
  if (!isAutoDeductionEnabled() || !orderObj) return false;
  const items = extractMadeToOrderItems(orderObj);
  if (items.length === 0) return false;

  const insumos = storage.getAllInsumos();
  const bases = storage.getAllBases();
  const precificacoes = storage.getAllPrecificacoes();
  const res = revertProductConsumption(items, precificacoes, insumos, bases);
  if (!res.hasChanges) return false;

  storage.saveInsumos(res.insumos);
  storage.saveBases(res.bases);
  return true;
}
