/* ============================================================
   PRODUCTFORM.JS — Modal de cadastro/edição de produto
   ------------------------------------------------------------
   Campos: Título, Tipo de produto, Valor e Detalhes.
   - abrir/fechar o modal (novo ou edição)
   - validar e salvar via storage
   - notificar o restante do app (onChange) após cada mudança
   ============================================================ */

import * as storage from './storage.js';
import * as product from './product.js';
import * as brandConfig from './brandConfig.js';
import { showToast } from './toast.js';

/* ---------- Elementos do DOM (resolvidos uma única vez) ---------- */
const modal = document.getElementById('productModal');
const form = document.getElementById('productForm');
const titleEl = document.getElementById('productModalTitle');
const tamanhoWrap = document.getElementById('field-tamanho-wrap');

/** Callback disparado após salvar/excluir (setado por app.js). */
let onChange = () => {};

/**
 * Registra o callback de notificação de mudanças.
 * @param {Function} cb - Função chamada após salvar/excluir.
 */
export function setChangeListener(cb) {
  onChange = cb;
}

function getFieldIdEl() {
  return document.getElementById('field-product-id') || document.getElementById('field-id');
}

/* ---------- Visibilidade do tamanho ---------- */

/**
 * Sincroniza as opções do seletor de Tipo de Produto com as categorias ativas da brand.
 * @param {string} [selectedValue] - Valor atual para preservar (inclusive legado em edição).
 */
function populateTipoOptions(selectedValue = '') {
  const select = document.getElementById('field-tipo-produto');
  if (!select) return;
  const activeNames = brandConfig.getCategoryNames(storage.getBrandSettings());
  const list = [...activeNames];
  if (selectedValue && !list.includes(selectedValue)) {
    list.push(selectedValue);
  }
  select.innerHTML = list.map((name) => `<option value="${name}">${name}</option>`).join('');
  if (selectedValue) {
    select.value = selectedValue;
  } else if (list.length > 0) {
    select.value = list[0];
  }
}

/**
 * Tamanho só é exibido para categorias configuradas com usaTamanho = true.
 */
function updateTamanhoVisibility() {
  const tipo = document.getElementById('field-tipo-produto').value;
  const settings = storage.getBrandSettings();
  const usesSize = brandConfig.getCategoryByName(settings, tipo)
    ? brandConfig.categoryUsesSize(settings, tipo)
    : (tipo === 'Bolo Inteiro' || tipo === 'Bolo Naked');
  if (tamanhoWrap) {
    tamanhoWrap.hidden = !usesSize;
  }
  if (usesSize) {
    const tamSelect = document.getElementById('field-tamanho-produto');
    const sizes = brandConfig.getCategorySizes(settings, tipo);
    if (tamSelect && sizes.length > 0) {
      const currentVal = tamSelect.value;
      tamSelect.innerHTML = sizes.map((sz) => `<option value="${sz}">${sz}</option>`).join('');
      tamSelect.value = sizes.includes(currentVal) ? currentVal : sizes[0];
    }
  }
}

/* ---------- Abertura / fechamento ---------- */

/**
 * Abre o modal para criar um novo produto.
 */
export function openNew() {
  form.reset();
  clearErrors();
  const idEl = getFieldIdEl();
  if (idEl) idEl.value = '';
  populateTipoOptions();
  updateTamanhoVisibility();

  titleEl.textContent = 'Novo Produto';
  openModal();
}

/**
 * Abre o modal para editar um produto existente.
 * @param {Object} productToEdit - Produto a ser editado.
 */
export function openEdit(productToEdit) {
  form.reset();
  clearErrors();

  const idEl = getFieldIdEl();
  if (idEl) idEl.value = productToEdit.id || '';
  document.getElementById('field-titulo').value = productToEdit.titulo || '';
  populateTipoOptions(productToEdit.tipoProduto || '');
  updateTamanhoVisibility();
  const tamEl = document.getElementById('field-tamanho-produto');
  if (tamEl && productToEdit.tamanho) {
    tamEl.value = productToEdit.tamanho;
  }
  document.getElementById('field-valor').value = productToEdit.valor != null ? productToEdit.valor : '';
  document.getElementById('field-detalhes').value = productToEdit.detalhes || '';

  titleEl.textContent = 'Editar Produto';
  openModal();
}

/**
 * Fecha o modal (via botão, backdrop ou tecla Esc).
 */
export function closeModal() {
  modal.classList.remove('open');
  document.body.classList.remove('modal-open');
}

/**
 * Abre o modal e impede o scroll do fundo.
 */
function openModal() {
  modal.classList.add('open');
  document.body.classList.add('modal-open');
  setTimeout(() => document.getElementById('field-titulo').focus(), 250);
}

/* ---------- Validação ---------- */

/**
 * Limpa mensagens de erro e a classe "invalid" dos campos.
 */
function clearErrors() {
  form.querySelectorAll('.invalid').forEach((field) => field.classList.remove('invalid'));
  form.querySelectorAll('.error-hint').forEach((hint) => { hint.textContent = ''; });
}

/**
 * Aplica as mensagens de erro retornadas pela validação.
 * @param {Object} errors - Mapa campo -> mensagem.
 */
function showErrors(errors) {
  Object.entries(errors).forEach(([field, message]) => {
    const control = document.getElementById(`field-${field}`);
    const wrap = control ? control.closest('.form-field') : null;
    if (wrap) {
      wrap.classList.add('invalid');
      const hint = wrap.querySelector('.error-hint');
      if (hint) {
        hint.textContent = message;
      }
    }
  });
}

/* ---------- Submit ---------- */

/**
 * Lê os valores do formulário para um objeto de dados.
 * @returns {Object} Dados brutos do formulário.
 */
function readFormData() {
  const idEl = getFieldIdEl();
  return {
    id: idEl ? idEl.value : '',
    titulo: document.getElementById('field-titulo').value,
    tipoProduto: document.getElementById('field-tipo-produto').value,
    tamanho: document.getElementById('field-tamanho-produto').value,
    valor: document.getElementById('field-valor').value,
    detalhes: document.getElementById('field-detalhes').value,
  };
}

/**
 * Salva o produto (cria se não tem id, atualiza se tem).
 * @returns {boolean} true se salvou com sucesso.
 */
function handleSubmit(event) {
  event.preventDefault();

  const data = readFormData();
  const validation = product.validateProduct(data);

  if (!validation.valid) {
    showErrors(validation.errors);
    return false;
  }

  // Bloqueia duplicidade: mesmo tipo + mesmo título (e tamanho em Bolo Inteiro)
  const duplicate = product.findDuplicate(data, data.id);
  if (duplicate) {
    const ref = duplicate.tipoProduto === 'Bolo Inteiro' && duplicate.tamanho
      ? `"${duplicate.titulo}" (${duplicate.tamanho})`
      : `"${duplicate.titulo}"`;
    showErrors({
      titulo: `Já existe ${ref} no tipo ${duplicate.tipoProduto}.`,
    });
    showToast(`Produto ${ref} já existe no catálogo.`, 'error');
    return false;
  }

  const products = product.getProducts();
  const index = products.findIndex((p) => p.id === data.id);

  if (index !== -1) {
    // EDIÇÃO: atualiza mantendo id
    products[index] = product.createProduct({ ...data, id: data.id });
  } else {
    // CRIAÇÃO: novo produto
    products.push(product.createProduct(data));
  }

  storage.saveProducts(products);
  closeModal();
  showToast('Produto salvo!');
  onChange();
  return true;
}

/* ---------- Eventos ---------- */

// Tamanho só para Bolo Inteiro
document.getElementById('field-tipo-produto').addEventListener('change', updateTamanhoVisibility);

// Submit do formulário
form.addEventListener('submit', handleSubmit);

// Fechar ao clicar no backdrop ou no botão ✕
modal.querySelectorAll('[data-close-modal]').forEach((el) => {
  el.addEventListener('click', closeModal);
});

// Fechar com a tecla Esc
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && modal.classList.contains('open')) {
    closeModal();
  }
});
