import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as brandConfig from '../js/modules/brandConfig.js';

describe('brandConfig.js — White Label, Presets, Categorias e Permissões', () => {
  test('getDefaultBrandSettings: mantém compatibilidade total com Punk Bolos', () => {
    const def = brandConfig.getDefaultBrandSettings();
    assert.equal(def.identidade.nome, 'Punk Bolos');
    assert.equal(def.tema.presetId, 'moderno_pop');
    assert.equal(def.tema.coresClaro.primary, '#e91e63');
    assert.equal(def.categorias.length, 7);
    assert.ok(def.categorias.some((c) => c.nome === 'Punkitos'));
    assert.equal(def.servicos.dashboard, true);
    assert.equal(def.servicos.cardapio, true);
    assert.equal(def.servicos.desconto_pedidos, true);
  });

  test('normalizeBrandSettings: faz merge seguro de dados parciais sem perder defaults', () => {
    const norm = brandConfig.normalizeBrandSettings({
      identidade: { nome: 'Doce Atelier' },
      tema: { presetId: 'gourmet_editorial', coresClaro: { primary: '#123456' } },
      servicos: { compras: false, financeiro: false },
    });
    assert.equal(norm.identidade.nome, 'Doce Atelier');
    assert.equal(norm.identidade.rodapeComanda, 'Obrigado pela preferência!');
    assert.equal(norm.tema.presetId, 'gourmet_editorial');
    assert.equal(norm.tema.coresClaro.primary, '#123456');
    assert.equal(norm.tema.coresClaro.bg, brandConfig.DESIGN_PRESETS.gourmet_editorial.coresClaro.bg);
    assert.equal(norm.servicos.compras, false);
    assert.equal(norm.servicos.financeiro, false);
    assert.equal(norm.servicos.orders, true);
  });

  test('applyDesignPreset: troca paleta, fonte, raio e estilo de card', () => {
    const base = brandConfig.getDefaultBrandSettings();
    const next = brandConfig.applyDesignPreset(base, 'minimalista_clean');
    assert.equal(next.tema.presetId, 'minimalista_clean');
    assert.equal(next.tema.fonte, 'plus-jakarta-sans');
    assert.equal(next.tema.raioBorda, 10);
    assert.equal(next.tema.estiloCard, 'flat');
    assert.equal(next.tema.coresClaro.primary, '#2563eb');
  });

  test('applyServicePlan: aplica presets Essencial, Profissional e Completo', () => {
    const base = brandConfig.getDefaultBrandSettings();
    const essencial = brandConfig.applyServicePlan(base, 'essencial');
    assert.equal(essencial.servicos.orders, true);
    assert.equal(essencial.servicos.financeiro, false);
    assert.equal(essencial.servicos.precificacao, false);

    const completo = brandConfig.applyServicePlan(essencial, 'completo');
    assert.equal(completo.servicos.financeiro, true);
    assert.equal(completo.servicos.leitor_nota_ia, true);
  });

  test('computeColorTokens: gera hover, soft e onPrimary com contraste adequado', () => {
    const light = brandConfig.computeColorTokens('#2563eb', 'light');
    assert.equal(light.primary, '#2563eb');
    assert.equal(light.onPrimary, '#ffffff');
    assert.ok(brandConfig.isValidHex(light.primaryHover));
    assert.ok(brandConfig.isValidHex(light.primarySoft));

    const bright = brandConfig.computeColorTokens('#facc15', 'light');
    assert.equal(bright.onPrimary, '#1c2030');
  });

  test('canPerformAction: respeita matriz de 3 perfis (super_admin, brand_admin, operador)', () => {
    assert.equal(brandConfig.canPerformAction('super_admin', 'edit_services'), true);
    assert.equal(brandConfig.canPerformAction('super_admin', 'manage_all_users'), true);
    assert.equal(brandConfig.canPerformAction('super_admin', 'edit_brand'), true);

    assert.equal(brandConfig.canPerformAction('brand_admin', 'edit_brand'), true);
    assert.equal(brandConfig.canPerformAction('brand_admin', 'edit_design'), true);
    assert.equal(brandConfig.canPerformAction('brand_admin', 'edit_categories'), true);
    assert.equal(brandConfig.canPerformAction('brand_admin', 'manage_operadores'), true);
    assert.equal(brandConfig.canPerformAction('brand_admin', 'edit_services'), false);
    assert.equal(brandConfig.canPerformAction('brand_admin', 'manage_all_users'), false);

    assert.equal(brandConfig.canPerformAction('operador', 'view_configuracoes'), false);
    assert.equal(brandConfig.canPerformAction('operador', 'edit_brand'), false);
    assert.equal(brandConfig.canPerformAction('operador', 'edit_services'), false);
  });

  test('canAccessView: combina perfil RBAC com servicos habilitados', () => {
    const settings = brandConfig.applyServicePlan(brandConfig.getDefaultBrandSettings(), 'essencial');
    // super_admin: pode ver orders (ativo), nao pode ver financeiro (desativado), pode ver configuracoes
    assert.equal(brandConfig.canAccessView('super_admin', settings, 'orders'), true);
    assert.equal(brandConfig.canAccessView('super_admin', settings, 'financeiro'), false);
    assert.equal(brandConfig.canAccessView('super_admin', settings, 'configuracoes'), true);

    // brand_admin: igual ao super_admin em views
    assert.equal(brandConfig.canAccessView('brand_admin', settings, 'dashboard'), true);
    assert.equal(brandConfig.canAccessView('brand_admin', settings, 'compras'), false);
    assert.equal(brandConfig.canAccessView('brand_admin', settings, 'configuracoes'), true);

    // operador: apenas operacao diaria (orders, estoque, produtos)
    assert.equal(brandConfig.canAccessView('operador', settings, 'orders'), true);
    assert.equal(brandConfig.canAccessView('operador', settings, 'estoque'), true);
    assert.equal(brandConfig.canAccessView('operador', settings, 'produtos'), true);
    assert.equal(brandConfig.canAccessView('operador', settings, 'dashboard'), false);
    assert.equal(brandConfig.canAccessView('operador', settings, 'configuracoes'), false);

    // usuario inativo: nenhum acesso
    assert.equal(brandConfig.canAccessView('inativo', settings, 'orders'), false);
    assert.equal(brandConfig.canPerformAction('inativo', 'view_configuracoes'), false);
  });

  test('helpers de categorias dinamicas: filtram ativas, tamanhos e sob encomenda', () => {
    const settings = brandConfig.normalizeBrandSettings({
      categorias: [
        { id: 'c1', nome: 'Brownie', labelPlural: 'Brownies', cor: '#7c2d12', controlaEstoquePadrao: true, sobEncomenda: false, usaTamanho: false, ativo: true },
        { id: 'c2', nome: 'Torta', labelPlural: 'Tortas', cor: '#ca8a04', controlaEstoquePadrao: false, sobEncomenda: true, usaTamanho: true, tamanhos: ['P', 'M', 'G'], ativo: true },
        { id: 'c3', nome: 'Inativa', labelPlural: 'Inativas', cor: '#000000', ativo: false },
      ],
    });
    assert.deepEqual(brandConfig.getCategoryNames(settings), ['Brownie', 'Torta']);
    assert.equal(brandConfig.categoryUsesSize(settings, 'Torta'), true);
    assert.equal(brandConfig.categoryUsesSize(settings, 'Brownie'), false);
    assert.equal(brandConfig.categoryIsSobEncomenda(settings, 'Torta'), true);
    assert.deepEqual(brandConfig.getCategorySizes(settings, 'Torta'), ['P', 'M', 'G']);
  });

  test('validateBrandSettings: rejeita nome vazio ou sem categorias ativas', () => {
    const invalid = brandConfig.getDefaultBrandSettings();
    invalid.identidade.nome = '';
    invalid.categorias = [{ id: 'c1', nome: 'X', ativo: false }];
    const res = brandConfig.validateBrandSettings(invalid);
    assert.equal(res.valid, false);
    assert.ok(res.errors.nome);
    assert.ok(res.errors.categorias);
  });

  test('preset Braseiro Artesanal + brandHasCakeWizard + getDashboardCategories para hamburgueria', () => {
    const pomeo = brandConfig.applyDesignPreset(
      brandConfig.normalizeBrandSettings({
        identidade: { nome: 'Pomeo Burguer' },
        categorias: [
          { id: 'c1', nome: 'Burger', labelPlural: 'Burgers', cor: '#d97706', sobEncomenda: true, ativo: true },
          { id: 'c2', nome: 'Combo', labelPlural: 'Combos', cor: '#c2410c', sobEncomenda: true, ativo: true },
          { id: 'c3', nome: 'Bebida', labelPlural: 'Bebidas', cor: '#0284c7', sobEncomenda: true, ativo: true },
          { id: 'c4', nome: 'Adicional', labelPlural: 'Adicionais', cor: '#64748b', sobEncomenda: true, ativo: true },
        ],
      }),
      'braseiro_artesanal'
    );

    assert.equal(pomeo.tema.presetId, 'braseiro_artesanal');
    assert.equal(pomeo.tema.coresEscuro.primary, '#f59e0b');
    assert.equal(brandConfig.brandHasCakeWizard(pomeo), false);
    assert.equal(brandConfig.brandHasCakeWizard(brandConfig.getDefaultBrandSettings()), true);
    assert.deepEqual(
      brandConfig.getDashboardCategories(pomeo).map((c) => c.nome),
      ['Burger', 'Combo', 'Bebida']
    );
  });

  test('Vertentes (confeitaria vs hamburgueria): capacidades e regras de modificadores', () => {
    const punk = brandConfig.getDefaultBrandSettings();
    assert.equal(brandConfig.getBrandSegment(punk), 'confeitaria');
    assert.equal(brandConfig.getBrandCapabilities(punk).itemModifiers, false);
    assert.equal(brandConfig.categorySupportsModifiers(punk, 'Fatia'), false);

    const pomeo = brandConfig.normalizeBrandSettings({
      identidade: { nome: 'Pomeo Burguer', segmento: 'hamburgueria' },
      categorias: [
        { id: 'c1', nome: 'Burger', labelPlural: 'Burgers', ativo: true },
        { id: 'c2', nome: 'Porção', labelPlural: 'Porções', ativo: true },
        { id: 'c3', nome: 'Bebida', labelPlural: 'Bebidas', ativo: true },
        { id: 'c4', nome: 'Adicional', labelPlural: 'Adicionais', ativo: true },
      ],
    });
    assert.equal(brandConfig.getBrandSegment(pomeo), 'hamburgueria');
    assert.equal(brandConfig.getBrandCapabilities(pomeo).meatDoneness, true);
    assert.equal(brandConfig.categorySupportsModifiers(pomeo, 'Burger'), true);
    assert.equal(brandConfig.categorySupportsModifiers(pomeo, 'Porção'), true);
    assert.equal(brandConfig.categorySupportsModifiers(pomeo, 'Bebida'), false);
    assert.equal(brandConfig.categorySupportsModifiers(pomeo, 'Adicional'), false);
    assert.equal(brandConfig.categorySupportsMeatDoneness(pomeo, 'Burger'), true);
    assert.equal(brandConfig.categorySupportsMeatDoneness(pomeo, 'Porção'), false);
  });
});
