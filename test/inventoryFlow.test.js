import test from 'node:test';
import assert from 'node:assert/strict';

import {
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

test('applyBaseProduction: transforma 1.200g de 2 carnes em 10 unidades de Blend 120g (e suporta 0.5x)', () => {
  // 1 lote completo (10 unidades) -> abate 800g Acém e 400g Peito
  const res10 = applyBaseProduction(BASE_BLEND_120, 10, INSUMOS_BASE, [BASE_BLEND_120]);
  assert.equal(res10.preview.valid, true);
  assert.equal(res10.preview.hasShortage, false);
  assert.equal(res10.bases[0].estoqueAtual, 10);
  assert.equal(res10.insumos.find((i) => i.id === 'ins_acem').estoqueAtual, 200);
  assert.equal(res10.insumos.find((i) => i.id === 'ins_peito').estoqueAtual, 100);

  // Meio lote (5 unidades) -> abate 400g Acém e 200g Peito proporcionalmente
  const prev5 = previewBaseProduction(BASE_BLEND_120, 5, INSUMOS_BASE);
  assert.equal(prev5.items[0].consumo, 400);
  assert.equal(prev5.items[1].consumo, 200);
  assert.equal(prev5.baseDepois, 5);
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
