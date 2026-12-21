import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { setDb, resetStorageBetweenTests } from './helpers/storageMock.js';

let product;
const seed = () => ({
  products: [
    { id: 'p1', titulo: 'Chocolate', tipoProduto: 'Fatia', tamanho: '', valor: 5, controlaEstoque: true },
    { id: 'p2', titulo: 'Brigadeiro', tipoProduto: 'Punkitos', tamanho: '', valor: 12, controlaEstoque: false },
    { id: 'p3', titulo: 'Red Velvet', tipoProduto: 'Bolo Inteiro', tamanho: 'P', valor: 45, controlaEstoque: true },
  ],
});

before(async () => {
  await setDb(seed());
  product = await import('../js/modules/product.js');
});
resetStorageBetweenTests();

test('createProduct: normaliza dados padrão', () => {
  const p = product.createProduct({ titulo: '  Bolo de Cenoura  ', valor: '30' });
  assert.equal(p.titulo, 'Bolo de Cenoura');
  assert.equal(p.tipoProduto, 'Fatia');
  assert.equal(p.valor, 30);
  assert.ok(p.id);
});

test('createProduct: tipo inválido vira Fatia, tamanho só em Bolo Inteiro e Bolo Naked', () => {
  const p1 = product.createProduct({ titulo: 'X', tipoProduto: 'Inexistente', valor: 10 });
  assert.equal(p1.tipoProduto, 'Fatia');
  const p2 = product.createProduct({ titulo: 'X', tipoProduto: 'Bolo Inteiro', tamanho: 'GG', valor: 10 });
  assert.equal(p2.tamanho, 'GG');
  const p2Naked = product.createProduct({ titulo: 'X', tipoProduto: 'Bolo Naked', tamanho: 'M', valor: 10 });
  assert.equal(p2Naked.tamanho, 'M');
  const p3 = product.createProduct({ titulo: 'X', tipoProduto: 'Fatia', tamanho: 'P', valor: 10 });
  assert.equal(p3.tamanho, '');
});

test('createProduct: preserva id fornecido', () => {
  const p = product.createProduct({ id: 'custom-1', titulo: 'A', valor: 1 });
  assert.equal(p.id, 'custom-1');
});

test('createProduct: controlaEstoque default false', () => {
  assert.equal(product.createProduct({ titulo: 'A', valor: 1 }).controlaEstoque, false);
  assert.equal(product.createProduct({ titulo: 'A', valor: 1, controlaEstoque: true }).controlaEstoque, true);
});

test('validateProduct: válido', () => {
  const r = product.validateProduct({ titulo: 'Fatia de chocolate', tipoProduto: 'Fatia', valor: '5' });
  assert.equal(r.valid, true);
});

test('validateProduct: título obrigatório', () => {
  const r = product.validateProduct({ tipoProduto: 'Fatia', valor: '5' });
  assert.equal(r.valid, false);
  assert.ok(r.errors.titulo);
});

test('validateProduct: tipo obrigatório', () => {
  const r = product.validateProduct({ titulo: 'X', valor: '5' });
  assert.equal(r.valid, false);
  assert.ok(r.errors['tipo-produto']);
});

test('validateProduct: Bolo Inteiro e Bolo Naked exigem tamanho', () => {
  const r1 = product.validateProduct({ titulo: 'X', tipoProduto: 'Bolo Inteiro', valor: '5' });
  assert.equal(r1.valid, false);
  assert.ok(r1.errors['tamanho-produto']);
  const r2 = product.validateProduct({ titulo: 'X', tipoProduto: 'Bolo Naked', valor: '5' });
  assert.equal(r2.valid, false);
  assert.ok(r2.errors['tamanho-produto']);
});

test('validateProduct: valor negativo inválido', () => {
  const r = product.validateProduct({ titulo: 'X', tipoProduto: 'Fatia', valor: '-1' });
  assert.equal(r.valid, false);
  assert.ok(r.errors.valor);
});

test('findDuplicate: encontra mesmo tipo e título (ignora caixa/espaços)', () => {
  const dup = product.findDuplicate({ titulo: '  CHOCOLATE ', tipoProduto: 'Fatia' });
  assert.equal(dup?.id, 'p1');
});

test('findDuplicate: Bolo Inteiro diferencia tamanho', () => {
  const dupP = product.findDuplicate({ titulo: 'Red Velvet', tipoProduto: 'Bolo Inteiro', tamanho: 'P' });
  assert.equal(dupP.id, 'p3');
  const dupM = product.findDuplicate({ titulo: 'Red Velvet', tipoProduto: 'Bolo Inteiro', tamanho: 'M' });
  assert.equal(dupM, undefined);
});

test('findDuplicate: ignora o próprio id em edição', () => {
  const dup = product.findDuplicate({ id: 'p1', titulo: 'Chocolate', tipoProduto: 'Fatia' }, 'p1');
  assert.equal(dup, undefined);
});

test('matchProduct: casa por tipo+tamanho+valor', () => {
  const item = { tipoProduto: 'Fatia', tamanho: '', valorUnitario: 5 };
  assert.equal(product.matchProduct(item)?.id, 'p1');
  const otraItem = { tipoProduto: 'Bolo Inteiro', tamanho: 'P', valorUnitario: 45 };
  assert.equal(product.matchProduct(otraItem)?.id, 'p3');
});

test('matchProduct: sem casamento devolve undefined', () => {
  assert.equal(product.matchProduct({ tipoProduto: 'Fatia', tamanho: '', valorUnitario: 999 }), undefined);
});

test('matchProduct: desempata pelo título quando há produtos de mesmo valor', async () => {
  await setDb({
    products: [
      { id: 'pA', titulo: 'Fatia A', tipoProduto: 'Fatia', tamanho: '', valor: 10 },
      { id: 'pB', titulo: 'Fatia B', tipoProduto: 'Fatia', tamanho: '', valor: 10 },
    ],
  });
  // SEM o título (sabor) mantém compatibilidade: cai no primeiro com o valor.
  const semTitulo = product.matchProduct({ tipoProduto: 'Fatia', tamanho: '', valorUnitario: 10 });
  assert.ok(['pA', 'pB'].includes(semTitulo?.id));
  // Com o título desanco o produto certo, mesmo com o mesmo preço.
  const comTitulo = product.matchProduct({ tipoProduto: 'Fatia', tamanho: '', sabor: 'Fatia B', valorUnitario: 10 });
  assert.equal(comTitulo?.id, 'pB');
});

test('matchProduct: resolve bolo com nome composto e tamanho descritivo', async () => {
  await setDb({
    products: [
      { id: 'pNakedPink', titulo: 'Pink Lemonade', tipoProduto: 'Bolo Naked', tamanho: 'P', valor: 120 },
      { id: 'pDecorRed', titulo: 'Red Velvet', tipoProduto: 'Bolo Inteiro', tamanho: 'M', valor: 170 },
      { id: 'pGranulado', titulo: 'Granulado Belga', tipoProduto: 'Adicional', tamanho: '', valor: 10 },
    ],
  });

  // Nome composto vindo de pedido legado ou do wizard com adicionais agregados no preço
  const itemNaked = {
    tipoProduto: 'Bolo Naked',
    tamanho: 'Bolo P (15cm)',
    sabor: 'Naked Cake Pink Lemonade (Bolo P (15cm))',
    valorUnitario: 145, // Preço com adicional somado
  };
  const match = product.matchProduct(itemNaked);
  assert.equal(match?.id, 'pNakedPink');

  const itemAdicional = {
    tipoProduto: 'Adicional',
    tamanho: '',
    sabor: 'Granulado Belga',
    valorUnitario: 10,
  };
  const matchAdc = product.matchProduct(itemAdicional);
  assert.equal(matchAdc?.id, 'pGranulado');
});

test('matchProduct: casa Decoração e Adicional de forma flexível (Granulado, Papel Arroz)', async () => {
  await setDb({
    products: [
      { id: 'pPapel', titulo: 'Papel Arroz', tipoProduto: 'Decoração', tamanho: '', valor: 15 },
      { id: 'pConfeitoGranulado', titulo: 'Confeito Granulado Belga Callebaut', tipoProduto: 'Adicional', tamanho: '', valor: 10 },
    ],
  });

  // Decoração Papel Arroz casa com Papel Arroz (tipo Decoração)
  const itemPapel = { tipoProduto: 'Decoração', sabor: 'Decoração Papel Arroz', valorUnitario: 15 };
  assert.equal(product.matchProduct(itemPapel)?.id, 'pPapel');

  // Decoração Granulado casa com Confeito Granulado Belga Callebaut (tipo Adicional)
  const itemGranulado = { tipoProduto: 'Decoração', sabor: 'Decoração Granulado', valorUnitario: 10 };
  assert.equal(product.matchProduct(itemGranulado)?.id, 'pConfeitoGranulado');

  // Sabor Granulado simples
  const itemGranSimples = { tipoProduto: 'Decoração', sabor: 'Granulado', valorUnitario: 10 };
  assert.equal(product.matchProduct(itemGranSimples)?.id, 'pConfeitoGranulado');
});

test('ensureProduct: cria o produto no catálogo se ele não existir', async () => {
  const initialCount = product.getProducts().length;

  const itemBoloNovo = {
    tipoProduto: 'Bolo Inteiro',
    tamanho: 'P',
    sabor: 'Maracujá com Chocolate Branco',
    valorUnitario: 130,
  };

  const createdBolo = product.ensureProduct(itemBoloNovo);
  assert.ok(createdBolo?.id);
  assert.equal(createdBolo.titulo, 'Maracujá com Chocolate Branco');
  assert.equal(createdBolo.tipoProduto, 'Bolo Inteiro');
  assert.equal(createdBolo.tamanho, 'P');
  assert.equal(createdBolo.valor, 130);
  assert.equal(product.getProducts().length, initialCount + 1);

  // Segunda chamada retorna o produto já existente sem duplicar
  const existing = product.ensureProduct(itemBoloNovo);
  assert.equal(existing.id, createdBolo.id);
  assert.equal(product.getProducts().length, initialCount + 1);
});

test('inferProductType: infere corretamente Bolo Inteiro, Bolo Naked e Decoração sem cair em Fatia', () => {
  // Sabor com Bolo ou tamanho presente -> Bolo Inteiro
  assert.equal(product.inferProductType({ sabor: 'Bolo de Cenoura', tamanho: 'M' }), 'Bolo Inteiro');
  assert.equal(product.inferProductType({ sabor: 'Red Velvet', tamanho: 'P' }), 'Bolo Inteiro');
  assert.equal(product.inferProductType({ sabor: 'Bolo Pink Lemonade' }), 'Bolo Inteiro');

  // Sabor com Naked -> Bolo Naked
  assert.equal(product.inferProductType({ sabor: 'Naked Cake Pink Lemonade', tamanho: 'P' }), 'Bolo Naked');
  assert.equal(product.inferProductType({ sabor: 'Bolo Naked Frutas Vermelhas' }), 'Bolo Naked');

  // Confeitos / Decorações
  assert.equal(product.inferProductType({ sabor: 'Papel Arroz' }), 'Decoração');
  assert.equal(product.inferProductType({ sabor: 'Confeito Granulado Belga' }), 'Decoração');
  assert.equal(product.inferProductType({ sabor: 'Decoração Granulado' }), 'Decoração');

  // Fatia real
  assert.equal(product.inferProductType({ sabor: 'Fatia de Chocolate' }), 'Fatia');
  assert.equal(product.inferProductType({ tipoProduto: 'Fatia', sabor: 'Chocolate Tradicional' }), 'Fatia');
});

test('ensureProduct: não herda produtoId de fatia quando o item for Bolo Inteiro ou Bolo Naked', async () => {
  await setDb({
    products: [
      { id: 'pFatiaTiramissu', titulo: 'Tiramissu', tipoProduto: 'Fatia', tamanho: '', valor: 22 },
    ],
  });

  // Item de bolo com ID apontando para a fatia
  const itemBoloTiramissu = {
    produtoId: 'pFatiaTiramissu',
    tipoProduto: 'Bolo Inteiro',
    tamanho: 'P',
    sabor: 'Tiramissu',
    valorUnitario: 120,
  };

  const boloResult = product.ensureProduct(itemBoloTiramissu);
  assert.notEqual(boloResult.id, 'pFatiaTiramissu');
  assert.equal(boloResult.tipoProduto, 'Bolo Inteiro');
  assert.equal(boloResult.tamanho, 'P');
  assert.equal(boloResult.titulo, 'Tiramissu');
  assert.equal(boloResult.valor, 120);
});

test('createProduct e validateProduct com tipo Docinho', () => {
  const p = product.createProduct({ titulo: 'Brigadeiro', tipoProduto: 'Docinho', valor: 4 });
  assert.equal(p.tipoProduto, 'Docinho');
  assert.equal(p.tamanho, '');
  const val = product.validateProduct(p);
  assert.equal(val.valid, true);
});

test('filterProducts e paginateItems: filtra por tipo/busca e pagina corretamente com 12 itens', () => {
  const prods = [
    { id: '1', titulo: 'Fatia Cenoura', tipoProduto: 'Fatia', detalhes: 'Com brigadeiro' },
    { id: '2', titulo: 'Fatia Choc', tipoProduto: 'Fatia', detalhes: '' },
    { id: '3', titulo: 'Brigadeiro', tipoProduto: 'Docinho', detalhes: 'Cacau 100%' },
    { id: '4', titulo: 'Beijinho', tipoProduto: 'Docinho', detalhes: 'Coco' },
    { id: '5', titulo: 'Bolo Vulcão', tipoProduto: 'Bolo Inteiro', tamanho: 'M', detalhes: '' },
  ];

  // Filtro por tipo
  const docinhos = product.filterProducts(prods, 'Docinho', '');
  assert.equal(docinhos.length, 2);
  assert.equal(docinhos[0].titulo, 'Brigadeiro');

  // Filtro por busca textual (case-insensitive)
  const buscaCacau = product.filterProducts(prods, '', 'cacau');
  assert.equal(buscaCacau.length, 1);
  assert.equal(buscaCacau[0].titulo, 'Brigadeiro');

  // Filtro combinado (tipo + busca)
  const combinado = product.filterProducts(prods, 'Fatia', 'cenoura');
  assert.equal(combinado.length, 1);
  assert.equal(combinado[0].titulo, 'Fatia Cenoura');

  // Paginação: 25 itens com pageSize 12 -> 3 páginas
  const muitosItens = Array.from({ length: 25 }, (_, i) => ({ id: `p${i + 1}` }));
  const p1 = product.paginateItems(muitosItens, 1, 12);
  assert.equal(p1.totalItems, 25);
  assert.equal(p1.totalPages, 3);
  assert.equal(p1.currentPage, 1);
  assert.equal(p1.pageItems.length, 12);
  assert.equal(p1.pageItems[0].id, 'p1');
  assert.equal(p1.pageItems[11].id, 'p12');

  const p3 = product.paginateItems(muitosItens, 3, 12);
  assert.equal(p3.currentPage, 3);
  assert.equal(p3.pageItems.length, 1);
  assert.equal(p3.pageItems[0].id, 'p25');

  // Fora dos limites: página 99 vira página 3, página 0 vira página 1
  const pOver = product.paginateItems(muitosItens, 99, 12);
  assert.equal(pOver.currentPage, 3);
  const pZero = product.paginateItems(muitosItens, 0, 12);
  assert.equal(pZero.currentPage, 1);
});

test('createProduct: preserva imagemUrl (URL ou Base64) e assume vazio por padrão', () => {
  const semFoto = product.createProduct({ titulo: 'Clássico', valor: 25 });
  assert.equal(semFoto.imagemUrl, '');

  const comFoto = product.createProduct({
    titulo: 'Pomeo Duplo',
    valor: 34,
    imagemUrl: '  https://cdn.exemplo.com/burger.webp  ',
  });
  assert.equal(comFoto.imagemUrl, 'https://cdn.exemplo.com/burger.webp');
});

test('inferProductType: preserva categorias de hamburgueria sem cair em Fatia ou Bolo Inteiro', () => {
  assert.equal(product.inferProductType({ tipoProduto: 'Burger', sabor: 'Pomeo Clássico' }), 'Burger');
  assert.equal(product.inferProductType({ tipoProduto: 'Bebida', sabor: 'Coca-Cola', tamanho: '350ml' }), 'Bebida');
  assert.equal(product.inferProductType({ tipoProduto: 'Combo', sabor: 'Combo Duplo', tamanho: 'G' }), 'Combo');
});

test('storage.getAllProducts (LocalStorage): preserva categorias e tamanhos de hamburgueria sem converter para Fatia', async () => {
  const storage = await import('../js/modules/storage.js');
  storage.clearAll();
  localStorage.setItem('punkbolos.brand_settings', JSON.stringify({
    identidade: { nome: 'Pomeo Burguer', segmento: 'hamburgueria' },
    categorias: [
      { id: 'cat_burger', nome: 'Burger', ativo: true },
      { id: 'cat_bebida', nome: 'Bebida', ativo: true },
      { id: 'cat_combo', nome: 'Combo', ativo: true },
    ],
  }));
  localStorage.setItem('punkbolos.produtos', JSON.stringify([
    { id: 'h1', titulo: 'Pomeo Duplo', tipoProduto: 'Burger', tamanho: '', valor: 34 },
    { id: 'b1', titulo: 'Coca-Cola Lata', tipoProduto: 'Bebida', tamanho: '350ml', valor: 7 },
    { id: 'c1', titulo: 'Combo Smash', tipoProduto: 'Combo', tamanho: 'Individual', valor: 42 },
  ]));
  const loaded = storage.getAllProducts();
  assert.equal(loaded.length, 3);
  assert.equal(loaded[0].tipoProduto, 'Burger');
  assert.equal(loaded[1].tipoProduto, 'Bebida');
  assert.equal(loaded[1].tamanho, '350ml');
  assert.equal(loaded[2].tipoProduto, 'Combo');
  assert.equal(loaded[2].tamanho, 'Individual');
});

test('buildDuplicatedProductDraft: copia dados com sufixo (Cópia), limpa id/valor e evita duplicar sufixo', () => {
  const original = {
    id: 'prod_1',
    titulo: 'Pomeo Duplo',
    tipoProduto: 'Burger',
    tamanho: '',
    valor: 34.9,
    detalhes: 'Dois blends 150g com cheddar e bacon',
    imagemUrl: 'https://cdn.exemplo.com/duplo.webp',
  };
  const draft = product.buildDuplicatedProductDraft(original);
  assert.equal(draft.id, '');
  assert.equal(draft.titulo, 'Pomeo Duplo (Cópia)');
  assert.equal(draft.tipoProduto, 'Burger');
  assert.equal(draft.valor, '');
  assert.equal(draft.detalhes, original.detalhes);
  assert.equal(draft.imagemUrl, original.imagemUrl);

  const draftAgain = product.buildDuplicatedProductDraft(draft);
  assert.equal(draftAgain.titulo, 'Pomeo Duplo (Cópia)');
});