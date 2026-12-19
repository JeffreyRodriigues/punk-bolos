import test from 'node:test';
import assert from 'node:assert/strict';
import * as customerService from '../js/modules/customerService.js';

test('sanitizarTelefone — remove caracteres não numéricos e formata', () => {
  assert.equal(customerService.sanitizarTelefone('(11) 98765-4321'), '11987654321');
  assert.equal(customerService.sanitizarTelefone('+55 11 98765-4321'), '11987654321');
  assert.equal(customerService.sanitizarTelefone(''), '');
  assert.equal(customerService.sanitizarTelefone(null), '');
});

test('formatarWhatsappLink — gera URL wa.me com DDD e mensagem codificada', () => {
  const link = customerService.formatarWhatsappLink('(11) 98765-4321', 'Olá Maria!');
  assert.ok(link.startsWith('https://wa.me/5511987654321?text='));
  assert.ok(link.includes('Ol%C3%A1%20Maria!'));

  // Retorna vazio se telefone for inválido
  assert.equal(customerService.formatarWhatsappLink('', 'Olá'), '');
});

test('diasParaAniversario — calcula dias restantes considerando mesmo ano e virada de ano', () => {
  // Mesmo dia
  const ref = new Date(2026, 8, 15); // 15 de Setembro de 2026
  assert.equal(customerService.diasParaAniversario('1990-09-15', ref), 0);

  // 5 dias no futuro
  assert.equal(customerService.diasParaAniversario('1995-09-20', ref), 5);

  // Já passou neste ano (10 de Setembro) -> calcula para o próximo ano (360 dias)
  const passou = customerService.diasParaAniversario('1992-09-10', ref);
  assert.ok(passou > 300);

  // Virada de ano: ref em 20 de Dezembro, aniversário em 5 de Janeiro -> 16 dias
  const refDez = new Date(2026, 11, 20); // 20 de Dezembro
  assert.equal(customerService.diasParaAniversario('1988-01-05', refDez), 16);

  // Data inválida
  assert.equal(customerService.diasParaAniversario('', ref), null);
  assert.equal(customerService.diasParaAniversario(null, ref), null);
});

test('aniversariantesProximos — filtra e ordena clientes na janela de dias', () => {
  const ref = new Date(2026, 8, 10); // 10 de Setembro
  const customers = [
    { id: 'c1', nome: 'Ana', dataNascimento: '1992-09-12' }, // 2 dias
    { id: 'c2', nome: 'Bruno', dataNascimento: '1985-09-22' }, // 12 dias
    { id: 'c3', nome: 'Carlos', dataNascimento: '1990-10-15' }, // 35 dias (fora da janela de 15)
    { id: 'c4', nome: 'Diana', dataNascimento: '' }, // sem aniversário
  ];
  const orders = [
    {
      cliente: 'Ana',
      status: 'Concluído',
      itens: [{ tipoProduto: 'Bolo Inteiro', sabor: 'Cenoura com Chocolate', quantidade: 1 }],
    },
  ];

  const proximos = customerService.aniversariantesProximos(customers, orders, 15, ref);
  assert.equal(proximos.length, 2);
  assert.equal(proximos[0].id, 'c1');
  assert.equal(proximos[0].diasRestantes, 2);
  assert.equal(proximos[0].ultimoSabor, 'Cenoura com Chocolate');
  assert.equal(proximos[1].id, 'c2');
  assert.equal(proximos[1].diasRestantes, 12);
});

test('clientesComMetricas — calcula LTV, contagem de pedidos, último pedido e status VIP', () => {
  const customers = [
    { id: 'c1', nome: 'Maria Silva', contato: '11999991111' },
    { id: 'c2', nome: 'João Souza', contato: '11999992222' },
  ];
  const orders = [
    { cliente: 'Maria Silva', status: 'Concluído', valorTotal: 120, data: '2026-08-01', itens: [{ sabor: 'Ninho' }] },
    { cliente: 'Maria Silva', status: 'Concluído', valorTotal: 150, data: '2026-09-01', itens: [{ sabor: 'Nutella' }] },
    { cliente: 'Maria Silva', status: 'Cancelado', valorTotal: 200, data: '2026-09-05', itens: [] }, // não deve somar
    { cliente: 'João Souza', status: 'Concluído', valorTotal: 60, data: '2026-05-01', itens: [{ sabor: 'Cenoura' }] },
  ];

  const metricas = customerService.clientesComMetricas(customers, orders, new Date(2026, 8, 11));
  const maria = metricas.find((c) => c.id === 'c1');
  const joao = metricas.find((c) => c.id === 'c2');

  assert.equal(maria.totalGasto, 270);
  assert.equal(maria.totalPedidos, 2);
  assert.equal(maria.ultimoPedidoData, '2026-09-01');
  assert.equal(maria.isVIP, true); // >= 250 ou >= 3 pedidos
  assert.equal(maria.isInativo, false);

  assert.equal(joao.totalGasto, 60);
  assert.equal(joao.totalPedidos, 1);
  assert.equal(joao.isVIP, false);
  assert.equal(joao.isInativo, true); // mais de 60 dias desde maio até setembro
});

test('metricasClientes — calcula indicadores gerais do dashboard', () => {
  const customers = [
    { id: 'c1', nome: 'Maria', dataNascimento: '1990-09-12' },
    { id: 'c2', nome: 'João', dataNascimento: '1985-05-20' },
  ];
  const orders = [
    { cliente: 'Maria', status: 'Concluído', valorTotal: 300, data: '2026-09-01' },
    { cliente: 'João', status: 'Concluído', valorTotal: 50, data: '2026-06-01' },
  ];

  const ref = new Date(2026, 8, 10);
  const dashboard = customerService.metricasClientes(customers, orders, ref);

  assert.equal(dashboard.totalClientes, 2);
  assert.equal(dashboard.aniversariantesProximos, 1);
  assert.equal(dashboard.totalVips, 1);
  assert.equal(dashboard.totalInativos, 1);
  assert.equal(dashboard.ticketMedioLtv, 175); // (300 + 50) / 2
});

test('gerarMensagemAniversario — cria texto amigável citando último sabor e preferências quando disponíveis', () => {
  const msgComSaborEObs = customerService.gerarMensagemAniversario(
    { nome: 'Priscila', observacoes: 'Gosto de bolo bem molhadinho e frutado' },
    'Bolo de Morango'
  );
  assert.ok(msgComSaborEObs.includes('Priscila'));
  assert.ok(msgComSaborEObs.includes('Bolo de Morango'));
  assert.ok(msgComSaborEObs.includes('Gosto de bolo bem molhadinho e frutado'));

  const msgSemSabor = customerService.gerarMensagemAniversario({ nome: 'Carlos' }, null);
  assert.ok(msgSemSabor.includes('Carlos'));
  assert.ok(!msgSemSabor.includes('undefined'));
});

test('gerarMensagemPedido — gera resumo completo de itens, valor total e pedido de confirmação', () => {
  const order = {
    numero: 1092,
    cliente: 'Jeffrey Rodrigues',
    contato: '11999998888',
    valorTotal: 145.5,
    pagamento: 'PIX',
    entrega: 'Retirada',
    itens: [
      { tipoProduto: 'Fatia', sabor: 'Red Velvet', quantidade: 2, valorUnitario: 20 },
      { tipoProduto: 'Bolo Inteiro', tamanho: 'M', sabor: 'Chocolate Belga', quantidade: 1, valorUnitario: 105.5 },
    ],
  };

  const msg = customerService.gerarMensagemPedido(order);
  assert.ok(msg.includes('Jeffrey'));
  assert.ok(msg.includes('#1092'));
  assert.ok(msg.includes('2 x Fatias Red Velvet - 40,00'));
  assert.ok(msg.includes('1 x Bolo Inteiro(M) Chocolate Belga - 105,50'));
  assert.ok(msg.includes('Total 145,50'));
  assert.ok(msg.includes('Retirada'));
  assert.ok(msg.includes('PIX'));
  assert.ok(msg.includes('Você confirma os itens do seu pedido?'));
});

test('gerarMensagemPedido — inclui subtotal e desconto quando desconto > 0', () => {
  const orderComDesconto = {
    numero: 1093,
    cliente: 'Ana Clara',
    valorTotal: 85.0,
    desconto: 15.0,
    pagamento: 'PIX',
    itens: [{ tipoProduto: 'Fatia', sabor: 'Cenoura', quantidade: 5, valorUnitario: 20 }],
  };
  const msg = customerService.gerarMensagemPedido(orderComDesconto);
  assert.ok(msg.includes('Subtotal: 100,00'));
  assert.ok(msg.includes('Desconto: - 15,00'));
  assert.ok(msg.includes('Total 85,00'));
});

test('obterHistoricoCliente e extrairSaborFavorito — agrega pedidos, LTV, ticket médio e sabor favorito', () => {
  const orders = [
    {
      numero: 1001,
      cliente: 'Maria Silva',
      status: 'Concluído',
      data: '2026-07-10',
      valorTotal: 50,
      itens: [{ tipoProduto: 'Fatia', sabor: 'Ninho', quantidade: 2 }],
    },
    {
      numero: 1005,
      cliente: 'Maria Silva',
      status: 'Concluído',
      data: '2026-08-15',
      valorTotal: 150,
      itens: [{ tipoProduto: 'Bolo Inteiro', sabor: 'Ninho', quantidade: 1 }],
    },
    {
      numero: 1008,
      cliente: 'Maria Silva',
      status: 'Cancelado',
      data: '2026-09-01',
      valorTotal: 200,
      itens: [{ tipoProduto: 'Bolo Inteiro', sabor: 'Chocolate', quantidade: 2 }],
    },
    {
      numero: 1010,
      cliente: 'Outro Cliente',
      status: 'Concluído',
      data: '2026-09-02',
      valorTotal: 80,
      itens: [{ tipoProduto: 'Fatia', sabor: 'Cenoura', quantidade: 4 }],
    },
  ];

  const hist = customerService.obterHistoricoCliente('maria silva', orders, new Date(2026, 8, 13));
  assert.equal(hist.totalPedidos, 2); // ignora o cancelado e de outro cliente
  assert.equal(hist.totalGasto, 200); // 50 + 150
  assert.equal(hist.ticketMedio, 100); // 200 / 2
  assert.equal(hist.primeiroPedidoData, '2026-07-10');
  assert.equal(hist.ultimoPedidoData, '2026-08-15');
  assert.equal(hist.saborFavorito, 'Ninho'); // 2 + 1 = 3 unidades de Ninho
  assert.equal(hist.pedidos.length, 3); // inclui o cancelado na listagem de timeline
});

test('gerarMensagemResgateInativo — cria mensagem amigável citando último sabor e preferências', () => {
  const msg = customerService.gerarMensagemResgateInativo(
    { nome: 'Camila Santos', observacoes: 'Gosto de bolo bem molhadinho' },
    'Bolo de Cenoura'
  );

  assert.ok(msg.includes('Camila'));
  assert.ok(msg.includes('Bolo de Cenoura'));
  assert.ok(msg.includes('Gosto de bolo bem molhadinho'));
  assert.ok(msg.includes('Faz um tempinho que não te vemos por aqui'));
  assert.ok(msg.includes('Posso te mandar o nosso cardápio atualizado?'));
});

test('clientesInativosDestaque — filtra inativos e ordena por maior gasto no passado (LTV)', () => {
  const customers = [
    { id: 'c1', nome: 'Cliente Antigo Top', contato: '11999991111' },
    { id: 'c2', nome: 'Cliente Recente', contato: '11999992222' },
    { id: 'c3', nome: 'Cliente Antigo Médio', contato: '11999993333' },
  ];
  const orders = [
    { cliente: 'Cliente Antigo Top', status: 'Concluído', valorTotal: 500, data: '2026-05-01', itens: [{ sabor: 'Nutella' }] },
    { cliente: 'Cliente Recente', status: 'Concluído', valorTotal: 100, data: '2026-09-01', itens: [{ sabor: 'Ninho' }] },
    { cliente: 'Cliente Antigo Médio', status: 'Concluído', valorTotal: 150, data: '2026-05-10', itens: [{ sabor: 'Cenoura' }] },
  ];

  const inativos = customerService.clientesInativosDestaque(customers, orders, new Date(2026, 8, 13));
  assert.equal(inativos.length, 2);
  assert.equal(inativos[0].id, 'c1');
  assert.equal(inativos[0].totalGasto, 500);
  assert.equal(inativos[0].ultimoSabor, 'Nutella');
  assert.equal(inativos[1].id, 'c3');
  assert.equal(inativos[1].totalGasto, 150);
  assert.equal(inativos[1].ultimoSabor, 'Cenoura');
});

test('calcularFidelidade — calcula selos, faltantes, ciclos e recompensa liberada', () => {
  // 0 pedidos
  const f0 = customerService.calcularFidelidade(0, 10);
  assert.equal(f0.totalPedidos, 0);
  assert.equal(f0.selosPreenchidos, 0);
  assert.equal(f0.faltam, 10);
  assert.equal(f0.ciclosCompletados, 0);
  assert.equal(f0.temRecompensaDisponivel, false);
  assert.equal(f0.faltaApenasUm, false);
  assert.equal(f0.progressoPct, 0);

  // 7 pedidos (7/10)
  const f7 = customerService.calcularFidelidade(7, 10);
  assert.equal(f7.selosPreenchidos, 7);
  assert.equal(f7.faltam, 3);
  assert.equal(f7.temRecompensaDisponivel, false);
  assert.equal(f7.faltaApenasUm, false);
  assert.equal(f7.progressoPct, 70);

  // 9 pedidos (9/10, falta 1)
  const f9 = customerService.calcularFidelidade(9, 10);
  assert.equal(f9.selosPreenchidos, 9);
  assert.equal(f9.faltam, 1);
  assert.equal(f9.temRecompensaDisponivel, false);
  assert.equal(f9.faltaApenasUm, true);
  assert.equal(f9.progressoPct, 90);

  // 10 pedidos (10/10, recompensa disponível)
  const f10 = customerService.calcularFidelidade(10, 10);
  assert.equal(f10.selosPreenchidos, 10);
  assert.equal(f10.faltam, 0);
  assert.equal(f10.ciclosCompletados, 1);
  assert.equal(f10.temRecompensaDisponivel, true);
  assert.equal(f10.progressoPct, 100);

  // 23 pedidos (3 no ciclo atual, 2 ciclos completados)
  const f23 = customerService.calcularFidelidade(23, 10);
  assert.equal(f23.selosPreenchidos, 3);
  assert.equal(f23.faltam, 7);
  assert.equal(f23.ciclosCompletados, 2);
  assert.equal(f23.temRecompensaDisponivel, false);
  assert.equal(f23.progressoPct, 30);
});

test('gerarMensagemFidelidade — cria mensagem personalizada sem emojis para WhatsApp', () => {
  const c = { nome: 'Juliana Paes' };

  // Recompensa pronta
  const f10 = customerService.calcularFidelidade(10, 10);
  const msg10 = customerService.gerarMensagemFidelidade(c, f10);
  assert.ok(msg10.includes('Juliana'));
  assert.ok(msg10.includes('completou seu Cartao Fidelidade'));
  assert.ok(msg10.includes('10 pedidos acumulados'));

  // Falta 1 pedido
  const f9 = customerService.calcularFidelidade(9, 10);
  const msg9 = customerService.gerarMensagemFidelidade(c, f9);
  assert.ok(msg9.includes('falta apenas 1 pedido'));

  // Em progresso regular
  const f4 = customerService.calcularFidelidade(4, 10);
  const msg4 = customerService.gerarMensagemFidelidade(c, f4);
  assert.ok(msg4.includes('4 de 10 pedidos'));
  assert.ok(msg4.includes('Faltam apenas 6 pedidos'));
});

test('White Label (hamburgueria) — mensagens de aniversário, resgate e fidelidade usam a marca sem citar Punk Bolos ou bolo/fatia', () => {
  const cliente = { nome: 'Lucas Silva' };

  const niver = customerService.gerarMensagemAniversario(cliente, null, 'Pomeo Burguer', 'hamburgueria');
  assert.ok(niver.includes('Pomeo Burguer'));
  assert.ok(!/punk bolos|bolo|fatia/i.test(niver));

  const resgate = customerService.gerarMensagemResgateInativo(cliente, null, 'Pomeo Burguer', 'hamburgueria');
  assert.ok(resgate.includes('Pomeo Burguer'));
  assert.ok(!/punk bolos|bolo|fatia/i.test(resgate));

  const fid = customerService.calcularFidelidade(10, 10);
  const msgFid = customerService.gerarMensagemFidelidade(cliente, fid, 'Pomeo Burguer');
  assert.ok(msgFid.includes('Pomeo Burguer'));
  assert.ok(!/punk bolos/i.test(msgFid));
});





