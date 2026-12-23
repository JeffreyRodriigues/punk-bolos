/* ============================================================
   BASE.JS — Regras de negócio das Bases (receitas de insumos)
   ------------------------------------------------------------
   Uma "base" é um componente composto usado em bolos (ex.:
   "Bolo branco híbrido") formado por vários insumos com suas
   quantidades. O custo da base é a SOMA do custo de cada insumo
   (reutiliza inventory.custoItem). O rendimento diz quanto a base
   produz, permitindo o custo por unidade.

   Estrutura da base:
   {
     id, nome, descricao,
     rendimento, rendimentoUnidade ('un'|'g'|'kg'|'ml'|'L'),
     componentes: [ { insumoId, quantidade } ]
   }
   ============================================================ */

import * as storage from './storage.js';
import * as inventory from './inventory.js';
import { round2 } from './inventory.js';

/** Unidades aceitas para o rendimento da base. */
export const BASE_REND_UNITS = ['g', 'ml', 'unidade'];

/** Gera um id único no formato "b<timestamp>-<aleatório>". */
function generateId() {
  return `b${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Gera o próximo código sequencial de base (ex.: "PBA0001").
 * @param {Array<Object>} [existingList=[]] - Lista atual de bases.
 * @returns {string} Código no formato PBAXXXX.
 */
export function nextBaseCodigo(existingList = []) {
  let maxNum = 0;
  (existingList || []).forEach((item) => {
    if (item && typeof item.codigo === 'string') {
      const match = item.codigo.match(/^PBA(\d+)$/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxNum) maxNum = num;
      }
    }
  });
  return `PBA${String(maxNum + 1).padStart(4, '0')}`;
}

/**
 * Normaliza e cria uma base no formato padrão.
 * @param {Object} data - Dados crus do formulário.
 * @param {Array<Object>} [existingList=[]] - Lista existente para gerar código automático.
 * @returns {Object} Base normalizada.
 */
export function createBase(data = {}, existingList = []) {
  const componentes = Array.isArray(data.componentes)
    ? data.componentes
        .filter((c) => c && c.insumoId)
        .map((c) => ({ insumoId: String(c.insumoId), quantidade: Number(c.quantidade) || 0 }))
    : [];

  let codigo = String(data.codigo || '').trim();
  if (!codigo && Array.isArray(existingList)) {
    codigo = nextBaseCodigo(existingList);
  }

  const rawPeso = data.pesoPorUnidade != null && data.pesoPorUnidade !== '' ? Number(data.pesoPorUnidade) : null;
  const pesoPorUnidade = rawPeso != null && Number.isFinite(rawPeso) && rawPeso > 0 ? rawPeso : null;

  return {
    id: typeof data.id === 'string' && data.id ? data.id : generateId(),
    codigo: codigo || '',
    nome: String(data.nome || '').trim(),
    descricao: String(data.descricao || '').trim(),
    rendimento: Number(data.rendimento) || 0,
    rendimentoUnidade: BASE_REND_UNITS.includes(data.rendimentoUnidade) ? data.rendimentoUnidade : 'un',
    estoqueAtual: Number(data.estoqueAtual) || 0,
    estoqueMinimo: data.estoqueMinimo != null && data.estoqueMinimo !== '' ? Number(data.estoqueMinimo) : null,
    pesoPorUnidade,
    componentes,
  };
}

/**
 * Valida os campos de uma base.
 * @param {Object} data - Dados brutos.
 * @returns {{ valid: boolean, errors: Object }} Resultado.
 */
export function validateBase(data = {}) {
  const errors = {};

  if (!data.nome || !String(data.nome).trim()) {
    errors.nome = 'Informe o nome da base.';
  }
  if (!(Number(data.rendimento) > 0)) {
    errors.rendimento = 'Informe o rendimento (maior que zero).';
  }

  const componentes = Array.isArray(data.componentes) ? data.componentes : [];
  if (componentes.length === 0) {
    errors.componentes = 'Adicione ao menos um insumo à base.';
  } else {
    for (const c of componentes) {
      if (!c.insumoId) {
        errors.componentes = 'Selecione o insumo de cada componente.';
        break;
      }
      if (!(Number(c.quantidade) > 0)) {
        errors.componentes = 'Quantidade de componente deve ser maior que zero.';
        break;
      }
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

/**
 * Custo total da base: soma do custo de cada insumo componente.
 * @param {Object} base - Base com componentes.
 * @param {Array<Object>} insumos - Lista de insumos (compras).
 * @returns {number} Custo total (R$).
 */
export function custoBase(base, insumos = []) {
  const byId = new Map((insumos || []).map((i) => [i.id, i]));
  const total = (base.componentes || []).reduce((sum, c) => {
    const insumo = byId.get(c.insumoId);
    if (!insumo) return sum;
    return sum + inventory.custoItem(insumo, Number(c.quantidade) || 0);
  }, 0);
  return round2(total);
}

/** Retorna a unidade nativa normalizada da base ("g" | "ml" | "un"). */
export function nativeUnit(base) {
  const raw = String((base && base.rendimentoUnidade) || 'un').trim();
  if (raw === 'unidade' || raw === 'un') return 'un';
  return raw;
}

/**
 * Unidades de uso permitidas na ficha técnica para esta base.
 * Quando pesoPorUnidade está configurado, libera alternância entre g/ml e un.
 * @param {Object} base
 * @returns {Array<string>}
 */
export function getAllowedBaseUseUnits(base) {
  const nat = nativeUnit(base);
  const peso = Number(base && base.pesoPorUnidade) || 0;
  if (!(peso > 0)) return [nat];
  if (nat === 'g') return ['g', 'un'];
  if (nat === 'ml') return ['ml', 'un'];
  return ['un', 'g'];
}

/**
 * Converte uma quantidade informada na ficha técnica (unidadeUso) para a unidade nativa da base.
 * @param {Object} base
 * @param {number} quantidade
 * @param {string} [unidadeUso] - "g" | "ml" | "un" (vazio = unidade nativa da base).
 * @returns {number}
 */
export function toNativeBaseQuantity(base, quantidade, unidadeUso = '') {
  const q = Number(quantidade) || 0;
  if (!(q > 0)) return 0;
  const nat = nativeUnit(base);
  const rawU = String(unidadeUso || '').trim();
  const u = (rawU === 'unidade' ? 'un' : rawU) || nat;
  const peso = Number(base && base.pesoPorUnidade) || 0;
  if (u === nat || !(peso > 0)) return q;
  if (nat !== 'un' && u === 'un') return q * peso;
  if (nat === 'un' && (u === 'g' || u === 'ml')) return q / peso;
  return q;
}

/**
 * Custo de uma base usada em certa quantidade (converte automaticamente se unidadeUso diferir da nativa).
 * @param {Object} base - Base com componentes.
 * @param {Array<Object>} insumos - Lista de insumos (compras).
 * @param {number} quantidade - Quantidade usada.
 * @param {string} [unidadeUso] - Unidade usada ("g" | "ml" | "un").
 * @returns {number} Custo proporcional (R$).
 */
export function custoBaseItem(base, insumos = [], quantidade = 0, unidadeUso = '') {
  const total = custoBase(base, insumos);
  const rend = Number(base.rendimento) || 1;
  const nativeQty = toNativeBaseQuantity(base, quantidade, unidadeUso);
  return round2((total * nativeQty) / rend);
}

/**
 * Custo por unidade de rendimento da base.
 * @param {Object} base - Base.
 * @param {Array<Object>} insumos - Lista de insumos.
 * @returns {number} Custo por unidade de rendimento (R$).
 */
export function custoPorUnidadeBase(base, insumos = []) {
  const total = custoBase(base, insumos);
  const rend = Number(base.rendimento) || 1;
  return round2(total / rend);
}

/**
 * Procura uma base duplicada: mesmo nome (ignora caixa/espaços).
 * @param {Array<Object>} list - Lista de bases.
 * @param {Object} data - { nome }.
 * @param {string} [excludeId] - Id a ignorar.
 * @returns {Object|undefined} Base existente que duplica.
 */
export function findDuplicate(list = [], data = {}, excludeId = '') {
  const nome = String(data.nome || '').trim().toLowerCase();
  if (!nome) return undefined;
  return (list || []).find(
    (b) => b.id !== excludeId && String(b.nome || '').trim().toLowerCase() === nome
  ) || null;
}

/**
 * Lê todas as bases cadastradas.
 * @returns {Array<Object>} Lista de bases.
 */
export function getBases() {
  return storage.getAllBases();
}
