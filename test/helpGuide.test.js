import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as helpGuide from '../js/modules/helpGuide.js';
import * as brandConfig from '../js/modules/brandConfig.js';

describe('helpGuide.js — Central de Ajuda e Exportação PDF White Label', () => {
  test('getVisibleSections: Super Admin com plano completo vê todas as 12 seções', () => {
    const settings = brandConfig.getDefaultBrandSettings();
    const visible = helpGuide.getVisibleSections(settings, 'super_admin');
    assert.equal(visible.length, helpGuide.GUIDE_SECTIONS.length);
    assert.ok(visible.some((s) => s.id === 'configuracoes'));
    assert.ok(visible.some((s) => s.id === 'cardapio'));
  });

  test('getVisibleSections: Operador vê apenas Primeiros Passos, operação diária e Cardápio (se ativo)', () => {
    const settings = brandConfig.getDefaultBrandSettings();
    const visible = helpGuide.getVisibleSections(settings, 'operador');
    const ids = visible.map((s) => s.id);
    assert.ok(ids.includes('inicio'));
    assert.ok(ids.includes('orders'));
    assert.ok(ids.includes('estoque'));
    assert.ok(ids.includes('produtos'));
    assert.equal(ids.includes('financeiro'), false);
    assert.equal(ids.includes('configuracoes'), false);
    assert.equal(ids.includes('dashboard'), false);
  });

  test('getVisibleSections: oculta módulos desativados nos serviços da brand', () => {
    const settings = brandConfig.applyServicePlan(brandConfig.getDefaultBrandSettings(), 'essencial');
    settings.servicos.cardapio = false;
    const visible = helpGuide.getVisibleSections(settings, 'brand_admin');
    const ids = visible.map((s) => s.id);
    assert.ok(ids.includes('orders'));
    assert.equal(ids.includes('financeiro'), false);
    assert.equal(ids.includes('compras'), false);
    assert.equal(ids.includes('cardapio'), false);
  });

  test('getVisibleSections: usuário inativo não vê nenhuma seção', () => {
    const settings = brandConfig.getDefaultBrandSettings();
    assert.deepEqual(helpGuide.getVisibleSections(settings, 'inativo'), []);
  });

  test('filterSections: busca sem acento e case-insensitive encontra tópicos por palavra-chave', () => {
    const all = helpGuide.GUIDE_SECTIONS;
    const resDre = helpGuide.filterSections(all, 'equilibrio');
    assert.ok(resDre.some((s) => s.id === 'financeiro'));

    const resDesc = helpGuide.filterSections(all, 'DESCONTO');
    assert.ok(resDesc.some((s) => s.id === 'orders'));
  });

  test('buildPrintableManualHtml: gera HTML personalizado com nome da brand e seções permitidas', () => {
    const pomeo = brandConfig.normalizeBrandSettings({
      identidade: { nome: 'Pomeo Burguer', slogan: 'Hamburgueria Artesanal' },
      servicos: { financeiro: false },
    });
    const html = helpGuide.buildPrintableManualHtml(pomeo, 'brand_admin', new Date('2026-12-15T12:00:00Z'));
    assert.ok(html.includes('Pomeo Burguer'));
    assert.ok(html.includes('Hamburgueria Artesanal'));
    assert.ok(html.includes('Admin da Brand'));
    assert.ok(html.includes('Pedidos &amp; Esteira da Cozinha'));
    assert.equal(html.includes('Financeiro, Metas &amp; DRE'), false);
  });
});
