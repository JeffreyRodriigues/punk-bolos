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

/** Comprime a foto do produto no navegador (até 640px) para manter leve no banco e rápido no cardápio. */
function compressProductPhoto(file, maxDim = 640, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo de imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Arquivo de imagem inválido ou corrompido.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        try {
          const webp = canvas.toDataURL('image/webp', quality);
          if (webp && webp.startsWith('data:image/webp')) {
            return resolve(webp);
          }
        } catch {
          // fallback para JPEG
        }
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/** Atualiza a pré-visualização da foto do produto dentro do modal. */
function updatePhotoPreview(url) {
  const preview = document.getElementById('productPhotoPreview');
  const placeholder = document.getElementById('productPhotoPlaceholder');
  const clearBtn = document.getElementById('btnClearProductPhoto');
  const clean = String(url || '').trim();
  if (preview) {
    if (clean) {
      preview.src = clean;
      preview.hidden = false;
    } else {
      preview.src = '';
      preview.hidden = true;
    }
  }
  if (placeholder) placeholder.hidden = Boolean(clean);
  if (clearBtn) clearBtn.disabled = !clean;
}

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
  const imgUrlInput = document.getElementById('field-imagem-url');
  if (imgUrlInput) imgUrlInput.value = '';
  updatePhotoPreview('');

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
  const imgUrlInput = document.getElementById('field-imagem-url');
  const currentImg = String(productToEdit.imagemUrl || '').trim();
  if (imgUrlInput) imgUrlInput.value = currentImg;
  updatePhotoPreview(currentImg);

  titleEl.textContent = 'Editar Produto';
  openModal();
}

/**
 * Abre o modal pré-preenchido com uma cópia do produto (título com sufixo "(Cópia)" e preço vazio).
 * @param {Object} productToDuplicate - Produto de origem.
 */
export function openDuplicate(productToDuplicate) {
  const draft = product.buildDuplicatedProductDraft(productToDuplicate);
  form.reset();
  clearErrors();

  const idEl = getFieldIdEl();
  if (idEl) idEl.value = '';
  const tituloEl = document.getElementById('field-titulo');
  if (tituloEl) tituloEl.value = draft.titulo;
  populateTipoOptions(draft.tipoProduto);
  updateTamanhoVisibility();
  const tamEl = document.getElementById('field-tamanho-produto');
  if (tamEl && draft.tamanho) {
    tamEl.value = draft.tamanho;
  }
  const valorEl = document.getElementById('field-valor');
  if (valorEl) valorEl.value = '';
  const detalhesEl = document.getElementById('field-detalhes');
  if (detalhesEl) detalhesEl.value = draft.detalhes;
  const imgUrlInput = document.getElementById('field-imagem-url');
  if (imgUrlInput) imgUrlInput.value = draft.imagemUrl;
  updatePhotoPreview(draft.imagemUrl);

  titleEl.textContent = 'Duplicar Produto';
  modal.classList.add('open');
  document.body.classList.add('modal-open');
  setTimeout(() => {
    if (tituloEl) {
      tituloEl.focus();
      tituloEl.select();
    }
  }, 250);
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
  const imgEl = document.getElementById('field-imagem-url');
  return {
    id: idEl ? idEl.value : '',
    titulo: document.getElementById('field-titulo').value,
    tipoProduto: document.getElementById('field-tipo-produto').value,
    tamanho: document.getElementById('field-tamanho-produto').value,
    valor: document.getElementById('field-valor').value,
    detalhes: document.getElementById('field-detalhes').value,
    imagemUrl: imgEl ? imgEl.value.trim() : '',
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
    // EDIÇÃO: atualiza mantendo id e flag controlaEstoque existente
    products[index] = product.createProduct({
      ...data,
      id: data.id,
      controlaEstoque: products[index].controlaEstoque,
    });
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

// Upload, URL e remoção de foto do produto
const photoFileInput = document.getElementById('field-imagem-file');
const photoUrlInput = document.getElementById('field-imagem-url');
const btnClearPhoto = document.getElementById('btnClearProductPhoto');

photoFileInput?.addEventListener('change', async () => {
  const file = photoFileInput.files && photoFileInput.files[0];
  if (!file) return;
  try {
    const dataUrl = await compressProductPhoto(file);
    if (photoUrlInput) photoUrlInput.value = dataUrl;
    updatePhotoPreview(dataUrl);
    showToast('Foto carregada! Clique em Salvar Produto para confirmar.', 'info');
  } catch (err) {
    showToast(err && err.message ? err.message : 'Erro ao processar foto.', 'error');
  } finally {
    photoFileInput.value = '';
  }
});

photoUrlInput?.addEventListener('input', () => {
  updatePhotoPreview(photoUrlInput.value);
});

btnClearPhoto?.addEventListener('click', () => {
  if (photoUrlInput) photoUrlInput.value = '';
  updatePhotoPreview('');
});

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
