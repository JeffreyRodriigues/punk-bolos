import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { setDb, resetStorageBetweenTests } from './helpers/storageMock.js';

let order;
before(() => {
  return setDb().then(() => import('../js/modules/order.js')).then((m) => { order = m; });
});
resetStorageBetweenTests();

test('nextOrderNumber: começa em 1001 com lista vazia', () => {
  assert.equal(order.nextOrderNumber([]), 1001);
});

test('nextOrderNumber: incrementa a partir do maior número', () => {
  const orders = [{ numero: 1001 }, { numero: 1003 }, { numero: 1002 }];
  assert.equal(order.nextOrderNumber(orders), 1004);
});

test('nextOrderNumber: ignora pedidos sem número', () => {
  assert.equal(order.nextOrderNumber([{}, { numero: 0 }]), 1001);
});

test('calculateTotal: quantidade × valor com arredondamento', () => {
  assert.equal(order.calculateTotal(2, 15.5), 31);
  assert.equal(order.calculateTotal(0.5, 10), 5);
  assert.equal(order.calculateTotal(3, 9.99), 29.97);
});

test('calculateTotal: protege contra NaN', () => {
  assert.equal(order.calculateTotal('abc', 10), 0);
  assert.equal(order.calculateTotal(2, 'x'), 0);
  assert.equal(order.calculateTotal(undefined, 5), 0);
});

test('normalizeItems: remove itens sem produto e sem sabor', () => {
  const result = order.normalizeItems([
    { tipoProduto: 'Fatia', sabor: 'chocolate', quantidade: '2', valorUnitario: '10' },
    { tipoProduto: '', sabor: '' },
    { tipoProduto: '', sabor: ' ' },
    { tipoProduto: 'Punkitos', sabor: '', quantidade: '1', valorUnitario: '12' },
  ]);
  assert.equal(result.length, 2);
  assert.equal(result[0].quantidade, 2);
  assert.equal(result[0].valorUnitario, 10);
  assert.equal(result[1].sabor, '');
});

test('normalizeItems: converte números e trima strings', () => {
  const result = order.normalizeItems([
    { produtoId: 'p1', tipoProduto: '  Bolo Inteiro  ', tamanho: '  P  ', sabor: 'red', quantidade: '1', valorUnitario: '45,5' },
  ]);
  assert.equal(result[0].produtoId, 'p1');
  assert.equal(result[0].tipoProduto, 'Bolo Inteiro');
  assert.equal(result[0].tamanho, 'P');
  assert.equal(result[0].quantidade, 1);
});

test('normalizeItems: não-array devolve []', () => {
  assert.deepEqual(order.normalizeItems(undefined), []);
});

test('totalQuantity: soma quantidades', () => {
  assert.equal(order.totalQuantity([{ quantidade: 2 }, { quantidade: 3 }]), 5);
  assert.equal(order.totalQuantity([]), 0);
  assert.equal(order.totalQuantity(undefined), 0);
});

test('totalValue: soma valor unitário × quantidade dos itens', () => {
  const items = [
    { quantidade: 2, valorUnitario: 10 },
    { quantidade: 1, valorUnitario: 5.5 },
  ];
  assert.equal(order.totalValue(items), 25.5);
});

test('quantityByType: agrupa por tipo', () => {
  const result = order.quantityByType([
    { tipoProduto: 'Fatia', quantidade: 3 },
    { tipoProduto: 'Bolo Inteiro', quantidade: 1 },
    { tipoProduto: 'Outro', quantidade: 9 },
  ]);
  assert.deepEqual(result, { 'Fatia': 3, 'Punkitos': 0, 'Bolo Inteiro': 1, 'Bolo Naked': 0 });
});

test('createOrder: monta pedido com agregados calculados', () => {
  const pedido = order.createOrder(
    {
      data: '2026-08-08',
      cliente: '  Maria  ',
      contato: '1199999',
      itens: [{ tipoProduto: 'Fatia', sabor: 'chocolate', quantidade: 2, valorUnitario: 10 }],
      observacoes: '  obs  ',
    },
    1005
  );
  assert.equal(pedido.numero, 1005);
  assert.equal(pedido.cliente, 'Maria');
  assert.equal(pedido.quantidade, 2);
  assert.equal(pedido.valorTotal, 20);
  assert.equal(pedido.status, 'Pendente');
  assert.equal(pedido.pagamento, 'PIX');
  assert.equal(pedido.entrega, 'Retirada');
  assert.equal(pedido.observacoes, 'obs');
  assert.equal(pedido.consomeEstoque, true);
  assert.ok(pedido.id);
});

test('createOrder: consomeEstoque false preservado', () => {
  const p = order.createOrder({ itens: [], consomeEstoque: false }, 1006);
  assert.equal(p.consomeEstoque, false);
});

test('createOrder: pagamento Cortesia zera o valor total', () => {
  const pedido = order.createOrder(
    {
      data: '2026-08-08',
      cliente: 'Maria',
      itens: [{ tipoProduto: 'Fatia', sabor: 'chocolate', quantidade: 4, valorUnitario: 10 }],
      pagamento: 'Cortesia',
    },
    1007
  );
  assert.equal(pedido.valorTotal, 0);
  assert.equal(pedido.pagamento, 'Cortesia');
});

test('createOrder: demais formas mantêm o valor dos itens', () => {
  const pedido = order.createOrder(
    {
      cliente: 'Maria',
      itens: [{ tipoProduto: 'Fatia', quantidade: 3, valorUnitario: 10 }],
      pagamento: 'Crédito',
    },
    1008
  );
  assert.equal(pedido.valorTotal, 30);
});

test('isCortesia: reconhece a forma de pagamento', () => {
  assert.equal(order.isCortesia('Cortesia'), true);
  assert.equal(order.isCortesia('PIX'), false);
  assert.equal(order.isCortesia(undefined), false);
  assert.equal(order.isCortesia(''), false);
});

test('normalizePaymentMethod: normaliza variações do cardápio e preserva válidas', () => {
  assert.equal(order.normalizePaymentMethod('Cartão de Crédito'), 'Crédito');
  assert.equal(order.normalizePaymentMethod('Cartão de Débito'), 'Débito');
  assert.equal(order.normalizePaymentMethod('PIX'), 'PIX');
  assert.equal(order.normalizePaymentMethod('Dinheiro'), 'Dinheiro');
  assert.equal(order.normalizePaymentMethod('Cortesia'), 'Cortesia');
  assert.equal(order.normalizePaymentMethod(''), 'PIX');
});

test('normalizeDeliveryMethod: normaliza variações de entrega', () => {
  assert.equal(order.normalizeDeliveryMethod('Entrega (Rua Flores, 123)'), 'Entrega Própria');
  assert.equal(order.normalizeDeliveryMethod('Uber Cliente'), 'Uber Cliente');
  assert.equal(order.normalizeDeliveryMethod('Retirada'), 'Retirada');
  assert.equal(order.normalizeDeliveryMethod(''), 'Retirada');
});

test('orderTotalValue: zera em cortesia e mantém nos demais', () => {
  const itens = [{ quantidade: 2, valorUnitario: 10 }];
  assert.equal(order.orderTotalValue(itens, 'Cortesia'), 0);
  assert.equal(order.orderTotalValue(itens, 'Dinheiro'), 20);
  assert.equal(order.orderTotalValue(itens, undefined), 20);
});

test('duplicateOrder: reseta status para Pendente e gera novos id/número', () => {
  const original = {
    data: '2026-08-08',
    cliente: 'Ana',
    contato: '1',
    itens: [{ tipoProduto: 'Fatia', sabor: 'x', quantidade: 1, valorUnitario: 5 }],
    status: 'Concluído',
    pagamento: 'Crédito',
    entrega: 'Entrega Própria',
    observacoes: 'obs',
    id: 'orig',
  };
  const copia = order.duplicateOrder(original, 1006);
  assert.equal(copia.numero, 1006);
  assert.equal(copia.status, 'Pendente');
  assert.notEqual(copia.id, 'orig');
  assert.deepEqual(copia.itens, [
    { produtoId: '', tipoProduto: 'Fatia', tamanho: '', sabor: 'x', quantidade: 1, valorUnitario: 5, cortesia: false },
  ]);
  assert.equal(copia.cliente, 'Ana');
  assert.equal(copia.pagamento, 'Crédito');
});

test('validateOrder: válido com data, cliente e itens ok', () => {
  const r = order.validateOrder({
    data: '2026-08-08',
    cliente: 'Maria',
    itens: [{ tipoProduto: 'Fatia', quantidade: 1, valorUnitario: 5 }],
  });
  assert.equal(r.valid, true);
  assert.deepEqual(r.errors, {});
});

test('validateOrder: cliente vazio', () => {
  const r = order.validateOrder({ data: 'x', itens: [{ tipoProduto: 'Fatia' }] });
  assert.equal(r.valid, false);
  assert.ok(r.errors.cliente);
});

test('validateOrder: sem itens', () => {
  const r = order.validateOrder({ data: '2026-08-08', cliente: 'Maria', itens: [] });
  assert.equal(r.valid, false);
  assert.ok(r.errors.itens);
});

test('validateOrder: tipo inválido no item', () => {
  const r = order.validateOrder({
    data: '2026-08-08', cliente: 'Maria',
    itens: [{ tipoProduto: 'X', quantidade: 1, valorUnitario: 5 }],
  });
  assert.equal(r.valid, false);
  assert.ok(r.errors.itens);
});

test('validateOrder: quantidade 0', () => {
  const r = order.validateOrder({
    data: '2026-08-08', cliente: 'Maria',
    itens: [{ tipoProduto: 'Fatia', quantidade: 0, valorUnitario: 5 }],
  });
  assert.equal(r.valid, false);
  assert.ok(r.errors.itens);
});

test('orderTotalValue: desconta valor em reais do subtotal', () => {
  const items = [{ quantidade: 2, valorUnitario: 25 }]; // 50
  assert.equal(order.orderTotalValue(items, 'PIX', 10), 40);
  assert.equal(order.orderTotalValue(items, 'PIX', 15.5), 34.5);
});

test('orderTotalValue: desconto igual ou maior que subtotal resulta em zero', () => {
  const items = [{ quantidade: 1, valorUnitario: 30 }];
  assert.equal(order.orderTotalValue(items, 'PIX', 30), 0);
  assert.equal(order.orderTotalValue(items, 'PIX', 50), 0);
});

test('orderTotalValue: pagamento Cortesia sempre zera mesmo com desconto', () => {
  const items = [{ quantidade: 2, valorUnitario: 20 }];
  assert.equal(order.orderTotalValue(items, 'Cortesia', 10), 0);
});

test('createOrder: persiste desconto informado e calcula valorTotal líquido', () => {
  const p = order.createOrder(
    {
      cliente: 'João',
      data: '2026-11-29',
      itens: [{ tipoProduto: 'Punkitos', quantidade: 3, valorUnitario: 6 }], // 18
      desconto: 5,
    },
    1020
  );
  assert.equal(p.desconto, 5);
  assert.equal(p.valorTotal, 13);
});

test('createOrder: default de desconto é 0 quando omitido', () => {
  const p = order.createOrder(
    {
      cliente: 'João',
      data: '2026-11-29',
      itens: [{ tipoProduto: 'Fatia', quantidade: 1, valorUnitario: 20 }],
    },
    1021
  );
  assert.equal(p.desconto, 0);
  assert.equal(p.valorTotal, 20);
});

test('duplicateOrder: preserva o valor de desconto no novo pedido', () => {
  const original = order.createOrder(
    {
      cliente: 'Ana',
      data: '2026-11-29',
      itens: [{ tipoProduto: 'Docinho', quantidade: 10, valorUnitario: 4 }], // 40
      desconto: 10,
    },
    1022
  );
  const duplicado = order.duplicateOrder(original, 1023);
  assert.equal(duplicado.numero, 1023);
  assert.equal(duplicado.desconto, 10);
  assert.equal(duplicado.valorTotal, 30);
});

test('validateOrder: rejeita desconto negativo', () => {
  const r = order.validateOrder({
    data: '2026-08-08',
    cliente: 'Maria',
    itens: [{ tipoProduto: 'Fatia', quantidade: 1, valorUnitario: 10 }],
    desconto: -5,
  });
  assert.equal(r.valid, false);
  assert.ok(r.errors.desconto);
});

test('validateOrder: aceita desconto válido ou zerado', () => {
  const r = order.validateOrder({
    data: '2026-08-08',
    cliente: 'Maria',
    itens: [{ tipoProduto: 'Fatia', quantidade: 1, valorUnitario: 10 }],
    desconto: 5,
  });
  assert.equal(r.valid, true);
});

test('Modificadores por item: soma adicionais no valorUnitario efetivo e preserva ponto/remoções/obs', () => {
  const p = order.createOrder(
    {
      cliente: 'Carlos',
      data: '2026-12-19',
      itens: [
        {
          tipoProduto: 'Burger',
          sabor: 'Tradicional',
          quantidade: 2,
          valorUnitario: 28,
          pontoCarne: 'Ao ponto',
          remocoes: ['Sem tomate', 'Sem cebola'],
          adicionais: [
            { produtoId: 'add1', titulo: 'Extra Bacon', valor: 5 },
            { produtoId: 'add2', titulo: 'Extra Cheddar', valor: 4.5 },
          ],
          observacaoItem: 'Molho à parte',
        },
      ],
      desconto: 5,
    },
    1050
  );

  // Unitario efetivo = 28 + 5 + 4.5 = 37.50 -> 2x = 75.00 -> menos desconto 5 = 70.00
  assert.equal(order.itemAddonsUnitTotal(p.itens[0]), 9.5);
  assert.equal(order.itemEffectiveUnitPrice(p.itens[0]), 37.5);
  assert.equal(p.valorTotal, 70);
  assert.equal(p.itens[0].pontoCarne, 'Ao ponto');
  assert.deepEqual(p.itens[0].remocoes, ['Sem tomate', 'Sem cebola']);
  assert.equal(p.itens[0].observacaoItem, 'Molho à parte');
});