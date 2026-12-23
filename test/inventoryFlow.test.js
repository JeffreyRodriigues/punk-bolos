import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isMultipleOfYield,
  previewBaseProduction,
  applyBaseProduction,
  calculateProductConsumption,
  applyConsumptionPlan,
  revertProductConsumption,
  formatShortageNotice,
} from '../js/modules/inventoryFlow.js';
import {
  getDefaultBrandSettings,
  normalizeBrandSettings,
  isAutoInventoryDeductionEnabled,
} from '../js/modules/brandConfig.js';
import { toInsumoRow, fromInsumoRow } from '../js/modules/storage.js';
import * as pricing from '../js/modules/pricing.js';

const INSUMOS_BASE = [
  { id: 'ins_acem', nome: 'Acém Bovino', unidade: 'g', estoqueAtual: 1000 },
  { id: 'ins_peito', nome: 'Peito Bovino', unidade: 'g', estoqueAtual: 500 },
  { id: 'ins_pao', nome: 'Pão Brioche', unidade: 'unidade', estoqueAtual: 20 },
  { id: 'ins_cheddar', nome: 'Cheddar', unidade: 'unidade', estoqueAtual: 30 },
];

const BASE_BLEND_120 = {
  id: 'base_blend',
  codigo: 'PBA0001',
  nome: 'Blend 120g',
  rendimento: 10,
  rendimentoUnidade: 'unidade',
  estoqueAtual: 0,
  componentes: [
    { insumoId: 'ins_acem', quantidade: 800 },
    { insumoId: 'ins_peito', quantidade: 400 },
  ],
};

const PREC_SIMPLES = {
  id: 'rec_1',
  produtoId: 'prod_simples',
  rendimento: 1,
  itens: [
    { baseId: 'base_blend', quantidade: 1 },
    { insumoId: 'ins_pao', quantidade: 1 },
    { insumoId: 'ins_cheddar', quantidade: 2 },
  ],
};

const PREC_DUPLO = {
  id: 'rec_2',
  produtoId: 'prod_duplo',
  rendimento: 1,
  itens: [
    { baseId: 'base_blend', quantidade: 2 },
    { insumoId: 'ins_pao', quantidade: 1 },
    { insumoId: 'ins_cheddar', quantidade: 4 },
  ],
};

test('applyBaseProduction: transforma 1.200g de 2 carnes em múltiplos inteiros do rendimento e rejeita frações', () => {
  // 1 lote completo (10 unidades) -> abate 800g Acém e 400g Peito
  const res10 = applyBaseProduction(BASE_BLEND_120, 10, INSUMOS_BASE, [BASE_BLEND_120]);
  assert.equal(res10.preview.valid, true);
  assert.equal(res10.preview.fator, 1);
  assert.equal(res10.preview.hasShortage, false);
  assert.equal(res10.bases[0].estoqueAtual, 10);
  assert.equal(res10.insumos.find((i) => i.id === 'ins_acem').estoqueAtual, 200);
  assert.equal(res10.insumos.find((i) => i.id === 'ins_peito').estoqueAtual, 100);

  // Fração não múltipla (5 unidades para rendimento 10) -> rejeitada
  const prev5 = previewBaseProduction(BASE_BLEND_120, 5, INSUMOS_BASE);
  assert.equal(prev5.valid, false);
  assert.equal(prev5.invalidMultiple, true);

  // Base de disco 180g: aceita 180, 360, 900 e rejeita 90 e 200
  const baseDisco180 = {
    id: 'base_180',
    nome: 'Disco 180g',
    rendimento: 180,
    rendimentoUnidade: 'g',
    estoqueAtual: 0,
    componentes: [{ insumoId: 'ins_acem', quantidade: 180 }],
  };
  assert.equal(isMultipleOfYield(180, 180), true);
  assert.equal(isMultipleOfYield(360, 180), true);
  assert.equal(isMultipleOfYield(900, 180), true);
  assert.equal(isMultipleOfYield(90, 180), false);
  assert.equal(isMultipleOfYield(200, 180), false);

  const prev360 = previewBaseProduction(baseDisco180, 360, INSUMOS_BASE);
  assert.equal(prev360.valid, true);
  assert.equal(prev360.fator, 2);
  assert.equal(prev360.items[0].consumo, 360);

  const prev200 = previewBaseProduction(baseDisco180, 200, INSUMOS_BASE);
  assert.equal(prev200.valid, false);
  assert.equal(prev200.invalidMultiple, true);
});

test('applyBaseProduction: trava estoque de insumo em 0 e sinaliza falta quando saldo é insuficiente', () => {
  // Tentar produzir 20 unidades exige 1.600g Acém (só tem 1.000g) e 800g Peito (só tem 500g)
  const res20 = applyBaseProduction(BASE_BLEND_120, 20, INSUMOS_BASE, [BASE_BLEND_120]);
  assert.equal(res20.preview.hasShortage, true);
  assert.equal(res20.insumos.find((i) => i.id === 'ins_acem').estoqueAtual, 0);
  assert.equal(res20.insumos.find((i) => i.id === 'ins_peito').estoqueAtual, 0);
  assert.equal(res20.preview.items[0].faltante, 600);
  assert.equal(res20.preview.items[1].faltante, 300);
  assert.equal(res20.bases[0].estoqueAtual, 20);
});

test('calculateProductConsumption + applyConsumptionPlan: consome Base pronta primeiro e explode apenas o excedente nos insumos crus', () => {
  // Tem 3 discos prontos de Blend 120g; pedido pede 1 Simples (1 disco) + 2 Duplos (4 discos) = 5 discos
  const baseComSaldo = { ...BASE_BLEND_120, estoqueAtual: 3 };
  const plan = calculateProductConsumption(
    [
      { produtoId: 'prod_simples', quantidade: 1 },
      { produtoId: 'prod_duplo', quantidade: 2 },
    ],
    [PREC_SIMPLES, PREC_DUPLO],
    INSUMOS_BASE,
    [baseComSaldo]
  );

  // Consome 3 discos da Base e explode os 2 discos restantes (2 * 80g = 160g Acém, 2 * 40g = 80g Peito)
  assert.equal(plan.baseDeltas.get('base_blend'), 3);
  assert.equal(plan.insumoDeltas.get('ins_acem'), 160);
  assert.equal(plan.insumoDeltas.get('ins_peito'), 80);
  assert.equal(plan.insumoDeltas.get('ins_pao'), 3);
  assert.equal(plan.insumoDeltas.get('ins_cheddar'), 10);

  const applied = applyConsumptionPlan(plan, INSUMOS_BASE, [baseComSaldo]);
  assert.equal(applied.bases[0].estoqueAtual, 0);
  assert.equal(applied.insumos.find((i) => i.id === 'ins_acem').estoqueAtual, 840);
  assert.equal(applied.insumos.find((i) => i.id === 'ins_peito').estoqueAtual, 420);
  assert.equal(applied.insumos.find((i) => i.id === 'ins_pao').estoqueAtual, 17);
  assert.equal(applied.insumos.find((i) => i.id === 'ins_cheddar').estoqueAtual, 20);
  assert.equal(applied.shortages.length, 0);
});

test('revertProductConsumption: devolve insumos diretos e unidades da Base ao cancelar/estornar', () => {
  const baseZero = { ...BASE_BLEND_120, estoqueAtual: 4 };
  const insumosPos = INSUMOS_BASE.map((i) =>
    i.id === 'ins_pao' ? { ...i, estoqueAtual: 18 } : i.id === 'ins_cheddar' ? { ...i, estoqueAtual: 22 } : i
  );
  const rev = revertProductConsumption(
    [{ produtoId: 'prod_duplo', quantidade: 2 }],
    [PREC_DUPLO],
    insumosPos,
    [baseZero]
  );

  assert.equal(rev.hasChanges, true);
  assert.equal(rev.bases[0].estoqueAtual, 8); // +4 discos devolvidos
  assert.equal(rev.insumos.find((i) => i.id === 'ins_pao').estoqueAtual, 20);
  assert.equal(rev.insumos.find((i) => i.id === 'ins_cheddar').estoqueAtual, 30);
});

test('formatShortageNotice: formata aviso discreto com até 3 nomes', () => {
  assert.equal(formatShortageNotice([]), '');
  assert.equal(
    formatShortageNotice([{ nome: 'Acém Bovino' }, { nome: 'Pão Brioche' }]),
    'Atenção: saldo zerado no Inventário para Acém Bovino, Pão Brioche.'
  );
  assert.match(
    formatShortageNotice([{ nome: 'A' }, { nome: 'B' }, { nome: 'C' }, { nome: 'D' }]),
    /\(\+1\)/
  );
});

test('brandConfig.isAutoInventoryDeductionEnabled: padrão false (preserva comportamento atual) e true quando ativado', () => {
  const def = getDefaultBrandSettings();
  assert.equal(isAutoInventoryDeductionEnabled(def), false);

  const normalized = normalizeBrandSettings({
    identidade: { nome: 'Pomeo', baixaAutomaticaEstoque: true },
  });
  assert.equal(isAutoInventoryDeductionEnabled(normalized), true);
});

test('storage.toInsumoRow / fromInsumoRow: persiste estoqueAtual, estoqueMinimo e codigo em JSONB compras', () => {
  const row = toInsumoRow({
    id: 'ins_1',
    codigo: 'PIN0001',
    nome: 'Acém Bovino',
    unidade: 'g',
    descricao: 'Carne moída',
    estoqueAtual: 1200,
    estoqueMinimo: 500,
    compras: [{ id: 'c1', data: '2026-12-22', custoTotal: 42, quantidadeCompra: 1000 }],
  });

  const restored = fromInsumoRow(row);
  assert.equal(restored.codigo, 'PIN0001');
  assert.equal(restored.estoqueAtual, 1200);
  assert.equal(restored.estoqueMinimo, 500);
  assert.equal(restored.compras.length, 1);
  assert.equal(restored.compras[0].id, 'c1');
});

test('pesoPorUnidade + unidadeUso: converte 2 un <-> 360 g na Precificação (CMV) e na Baixa Automática', () => {
  const insCarne = {
    id: 'ins_carne',
    nome: 'Carne de Hambúrguer',
    unidade: 'g',
    estoqueAtual: 360,
    pesoPorUnidade: 180,
    compras: [{ id: 'c1', data: '2026-12-22', custoTotal: 50, quantidadeCompra: 1000 }], // R$ 0,05/g
  };

  // Caso 1: Base em gramas (2520 g) com 1 un = 180 g; receita usa 2 un -> custo de 360 g e desconta 360 g
  const baseEmGramas = {
    id: 'base_180g',
    nome: 'Blend Hambúrguer 180g',
    rendimento: 180,
    rendimentoUnidade: 'g',
    estoqueAtual: 2520,
    pesoPorUnidade: 180,
    componentes: [{ insumoId: 'ins_carne', quantidade: 180 }],
  };
  const receitaDuploBase = {
    id: 'rec_duplo',
    produtoId: 'prod_duplo',
    rendimento: 1,
    itens: [{ baseId: 'base_180g', insumoId: '', quantidade: 2, unidadeUso: 'un' }],
  };

  assert.equal(pricing.custoIngredientes(receitaDuploBase, [insCarne], [baseEmGramas]), 18); // 360g * R$0,05

  const planBase = calculateProductConsumption(
    [{ produtoId: 'prod_duplo', quantidade: 1 }],
    [receitaDuploBase],
    [insCarne],
    [baseEmGramas]
  );
  assert.equal(planBase.baseDeltas.get('base_180g'), 360);
  assert.equal(planBase.insumoDeltas.size, 0);

  const appliedBase = applyConsumptionPlan(planBase, [insCarne], [baseEmGramas]);
  assert.equal(appliedBase.bases[0].estoqueAtual, 2160);
  assert.equal(appliedBase.insumos[0].estoqueAtual, 360);

  const revertedBase = revertProductConsumption(
    [{ produtoId: 'prod_duplo', quantidade: 1 }],
    [receitaDuploBase],
    appliedBase.insumos,
    appliedBase.bases
  );
  assert.equal(revertedBase.bases[0].estoqueAtual, 2520);

  // Caso 2: Insumo direto em gramas (360 g) com 1 un = 180 g; receita usa 2 un -> desconta 360 g
  const receitaDiretaUn = {
    id: 'rec_direto',
    produtoId: 'prod_direto',
    rendimento: 1,
    itens: [{ baseId: '', insumoId: 'ins_carne', quantidade: 2, unidadeUso: 'un' }],
  };
  assert.equal(pricing.custoIngredientes(receitaDiretaUn, [insCarne], []), 18);
  const planIns = calculateProductConsumption(
    [{ produtoId: 'prod_direto', quantidade: 1 }],
    [receitaDiretaUn],
    [insCarne],
    []
  );
  assert.equal(planIns.insumoDeltas.get('ins_carne'), 360);

  // Caso 3: Base em unidade (14 un) com 1 un = 180 g; receita usa 360 g -> desconta 2 un
  const baseEmUn = {
    id: 'base_un',
    nome: 'Blend Un 180g',
    rendimento: 1,
    rendimentoUnidade: 'unidade',
    estoqueAtual: 14,
    pesoPorUnidade: 180,
    componentes: [{ insumoId: 'ins_carne', quantidade: 180 }],
  };
  const receitaEmGramas = {
    id: 'rec_g',
    produtoId: 'prod_g',
    rendimento: 1,
    itens: [{ baseId: 'base_un', insumoId: '', quantidade: 360, unidadeUso: 'g' }],
  };
  const planUn = calculateProductConsumption(
    [{ produtoId: 'prod_g', quantidade: 1 }],
    [receitaEmGramas],
    [insCarne],
    [baseEmUn]
  );
  assert.equal(planUn.baseDeltas.get('base_un'), 2);

  // Persistência de pesoPorUnidade em toInsumoRow / fromInsumoRow
  const insRestored = fromInsumoRow(toInsumoRow(insCarne));
  assert.equal(insRestored.pesoPorUnidade, 180);
});
