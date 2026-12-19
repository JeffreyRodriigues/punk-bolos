/* ============================================================
   CARDAPIO.JS — Controlador do Cardápio Digital Público
   ------------------------------------------------------------
   Ponto de entrada de cardapio.html. Gerencia catálogo, carrinho,
   autenticação/perfil do cliente, histórico de pedidos, fidelidade
   e envio do pedido para o WhatsApp.
   ============================================================ */

import * as storage from './modules/storage.js';
import * as menuService from './modules/menuService.js';
import * as orderModule from './modules/order.js';
import * as product from './modules/product.js';
import * as estoque from './modules/estoque.js';
import * as supabase from './modules/supabase.js';
import * as apiClient from './modules/apiClient.js';
import * as brandConfig from './modules/brandConfig.js';
import * as themeEngine from './utils/themeEngine.js';
import { formatItemModifiers } from './utils/describe.js';

// Estado local da página
let cart = [];
let currentCategory = 'todos';
let currentSearch = '';
let currentDeliveryType = 'Retirada';
let currentCustomer = null;
let currentCustomerOrders = [];

// Chave para persistência da sacola no navegador contra abandono
const CART_STORAGE_KEY = 'punk_cart_items';

/**
 * Salva a sacola no localStorage para evitar perda se a página recarregar.
 * @param {Array<Object>} items - Itens atuais do carrinho.
 */
function persistCart(items) {
  try {
    if (!Array.isArray(items) || items.length === 0) {
      localStorage.removeItem(CART_STORAGE_KEY);
    } else {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    }
  } catch (_) {}
}

/**
 * Restaura os itens da sacola salvos no localStorage.
 * @returns {Array<Object>} Itens recuperados ou lista vazia.
 */
function loadSavedCart() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

// Telefone padrão da confeitaria (sobrescrito pelo brand_settings se configurado)
let STORE_PHONE = '11978819005';

/* ---------- Inicialização ---------- */
async function init() {
  const loadingEl = document.getElementById('menuLoadingState');
  if (loadingEl) loadingEl.hidden = false;

  // Aplica imediatamente tema e marca em cache
  const cachedBrand = storage.getBrandSettings();
  themeEngine.applyBrandTheme(cachedBrand);
  themeEngine.applyBrandIdentity(cachedBrand);

  // Carrega sessão existente do cliente no navegador
  currentCustomer = menuService.obterSessaoCliente();

  // Restaura sacola salva anteriormente para evitar abandono de carrinho
  cart = loadSavedCart();

  try {
    const [brand] = await Promise.all([
      storage.initPublicBrand().catch(() => cachedBrand),
      storage.initPublicMenu(),
    ]);
    if (brand) {
      themeEngine.applyBrandTheme(brand);
      themeEngine.applyBrandIdentity(brand);
      applyBrandMenuChrome(brand);
      applyStoreOpenStatus(brand);
      const cleanWa = String(brand.identidade && brand.identidade.whatsapp ? brand.identidade.whatsapp : '').replace(/\D/g, '');
      if (cleanWa.length >= 10) {
        STORE_PHONE = cleanWa;
      }
      if (!brandConfig.isServiceEnabled(brand, 'cardapio')) {
        const mainEl = document.querySelector('main') || document.body;
        mainEl.innerHTML = `<section style="max-width:480px;margin:60px auto;padding:32px;text-align:center;background:var(--color-surface);border-radius:var(--radius);border:1px solid var(--color-border);"><h2 style="margin-bottom:8px;">Cardápio Temporariamente Indisponível</h2><p style="color:var(--color-text-muted);">No momento os pedidos online para <strong>${escapeHtml(brand.identidade.nome || 'esta loja')}</strong> estão desativados.</p></section>`;
        return;
      }
    }
  } catch (err) {
    console.warn('[cardapio] Inicializado com dados locais/cache:', err);
  } finally {
    if (loadingEl) loadingEl.hidden = true;
  }

  // Preenche a data mínima para hoje
  const dateInput = document.getElementById('deliveryDate');
  if (dateInput) {
    dateInput.min = new Date().toISOString().slice(0, 10);
    dateInput.value = new Date().toISOString().slice(0, 10);
  }

  setupEventListeners();
  updateAuthUi();
  renderProducts();
  updateCartUi();

  // Verifica notificação pendente ao inicializar/recarregar
  try {
    const pendingToast = sessionStorage.getItem('punk_order_toast');
    if (pendingToast) {
      sessionStorage.removeItem('punk_order_toast');
      closeCartModal();
      showCardapioToast(pendingToast, 'success', 5000);
    }
  } catch (_) {}
}

/** Indica se a loja está pausada/fechada para novos pedidos no cardápio digital. */
function isStorePaused() {
  const b = storage.getBrandSettings();
  return Boolean(b && b.identidade && b.identidade.lojaPausada);
}

/** Atualiza selo de status (Aberto / Pausado) e banner informativo no Cardápio Digital. */
function applyStoreOpenStatus(brand) {
  const paused = Boolean(brand && brand.identidade && brand.identidade.lojaPausada);
  const badge = document.querySelector('.menu-badge-status');
  if (badge) {
    badge.classList.toggle('menu-badge-status--paused', paused);
    const labelSpan = badge.querySelector('span:last-child');
    if (labelSpan) {
      labelSpan.textContent = paused ? 'Fechado / Pausado no momento' : 'Aberto para Pedidos';
    }
  }

  const mainContainer = document.querySelector('main.menu-container');
  let banner = document.getElementById('menuPausedBanner');
  if (paused && mainContainer) {
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'menuPausedBanner';
      banner.className = 'menu-paused-banner';
      mainContainer.prepend(banner);
    }
    const msg = (brand.identidade && brand.identidade.mensagemPausa) || 'No momento estamos pausados para novos pedidos.';
    const horario = (brand.identidade && brand.identidade.horarioFuncionamento) || '';
    banner.innerHTML = `<strong>Loja pausada no momento</strong><span>${escapeHtml(msg)}${horario ? ` (${escapeHtml(horario)})` : ''}</span>`;
    banner.hidden = false;
  } else if (banner) {
    banner.hidden = true;
  }

  const btnSubmit = document.getElementById('btnSubmitWhatsapp');
  if (btnSubmit && paused) {
    btnSubmit.disabled = true;
  }
}

/* ---------- Sistema de Toasts e Confirmações do Cardápio ---------- */

function showCardapioToast(message, type = 'success', durationMs = 3200) {
  let container = document.getElementById('menuToastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'menuToastContainer';
    container.className = 'menu-toast-container';
    document.body.appendChild(container);
  }

  const icons = {
    success: '✓',
    error: '✕',
    warn: '!',
    info: 'i',
  };

  const toast = document.createElement('div');
  toast.className = `menu-toast toast-${type}`;
  toast.innerHTML = `
    <span class="menu-toast-icon">${icons[type] || '✓'}</span>
    <span class="menu-toast-msg">${message}</span>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('hiding');
    setTimeout(() => {
      try {
        toast.remove();
      } catch (_) {}
    }, 240);
  }, durationMs);
}

let pendingConfirmCallback = null;
let pendingCancelCallback = null;

function showConfirmDialog({ icon = '', title = 'Confirmar', desc = '', okText = 'Sim', cancelText = 'Cancelar', onConfirm, onCancel }) {
  const modal = document.getElementById('confirmDialogModal');
  const iconEl = document.getElementById('confirmDialogIcon');
  const titleEl = document.getElementById('confirmDialogTitle');
  const descEl = document.getElementById('confirmDialogDesc');
  const okBtn = document.getElementById('confirmDialogOk');
  const cancelBtn = document.getElementById('confirmDialogCancel');

  if (!modal) {
    if (confirm(desc || title)) {
      if (typeof onConfirm === 'function') onConfirm();
    } else {
      if (typeof onCancel === 'function') onCancel();
    }
    return;
  }

  if (iconEl) {
    iconEl.textContent = icon;
    iconEl.hidden = !icon;
  }
  if (titleEl) titleEl.textContent = title;
  if (descEl) descEl.textContent = desc;
  if (okBtn) okBtn.textContent = okText;
  if (cancelBtn) cancelBtn.textContent = cancelText;

  pendingConfirmCallback = onConfirm;
  pendingCancelCallback = onCancel;
  modal.removeAttribute('hidden');
  modal.hidden = false;
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
}

function closeConfirmDialog() {
  const modal = document.getElementById('confirmDialogModal');
  if (modal) {
    modal.setAttribute('hidden', '');
    modal.hidden = true;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }
  pendingConfirmCallback = null;
  pendingCancelCallback = null;
}

/* ---------- Gestão de Endereço Estruturado e Autocompletar CEP ---------- */

function getStructuredAddress(prefix) {
  const cep = document.getElementById(`${prefix}Cep`)?.value || '';
  const logradouro = document.getElementById(`${prefix}Street`)?.value || '';
  const numero = document.getElementById(`${prefix}Number`)?.value || '';
  const bairro = document.getElementById(`${prefix}Neighborhood`)?.value || '';
  const complemento = document.getElementById(`${prefix}Complement`)?.value || '';
  const cidadeUf = document.getElementById(`${prefix}City`)?.value || '';
  const referencia = document.getElementById(`${prefix}Reference`)?.value || '';

  const [cidade, uf] = cidadeUf.split('/').map((s) => s.trim());

  return {
    cep,
    logradouro,
    numero,
    complemento,
    bairro,
    cidade: cidade || cidadeUf,
    uf: uf || '',
    referencia,
  };
}

function setStructuredAddress(prefix, endereco) {
  if (!endereco) return;
  const data = typeof endereco === 'object' ? endereco : menuService.decomporEndereco(endereco);

  const cepEl = document.getElementById(`${prefix}Cep`);
  const streetEl = document.getElementById(`${prefix}Street`);
  const numEl = document.getElementById(`${prefix}Number`);
  const neighEl = document.getElementById(`${prefix}Neighborhood`);
  const compEl = document.getElementById(`${prefix}Complement`);
  const cityEl = document.getElementById(`${prefix}City`);
  const refEl = document.getElementById(`${prefix}Reference`);

  if (cepEl && data.cep) cepEl.value = menuService.formatarCep(data.cep);
  if (streetEl && (data.logradouro || data.rua)) streetEl.value = data.logradouro || data.rua;
  if (numEl && data.numero) numEl.value = data.numero;
  if (neighEl && data.bairro) neighEl.value = data.bairro;
  if (compEl && data.complemento) compEl.value = data.complemento;
  if (cityEl) {
    const cid = data.cidade || data.localidade || '';
    const uf = data.uf || '';
    cityEl.value = cid && uf ? `${cid} / ${uf}` : cid;
  }
  if (refEl && data.referencia) refEl.value = data.referencia;
}

function setupCepLookup(prefix) {
  const cepInput = document.getElementById(`${prefix}Cep`);
  const spinnerEl = document.getElementById(`${prefix}CepLoading`);
  const msgEl = document.getElementById(`${prefix}CepMsg`);
  const streetInput = document.getElementById(`${prefix}Street`);
  const numInput = document.getElementById(`${prefix}Number`);
  const neighInput = document.getElementById(`${prefix}Neighborhood`);
  const cityInput = document.getElementById(`${prefix}City`);

  if (!cepInput) return;

  let lastCepConsultado = '';

  const doLookup = async () => {
    const raw = cepInput.value;
    const clean = menuService.sanitizarCep(raw);

    if (clean.length === 8) {
      cepInput.value = menuService.formatarCep(clean);
    }

    if (clean.length !== 8) {
      if (msgEl) {
        msgEl.className = 'field-helper-msg';
        msgEl.textContent = '';
      }
      return;
    }

    if (clean === lastCepConsultado) return;
    lastCepConsultado = clean;

    if (spinnerEl) spinnerEl.hidden = false;
    if (msgEl) {
      msgEl.className = 'field-helper-msg info';
      msgEl.textContent = 'Buscando endereço...';
    }

    try {
      const res = await menuService.consultarCepViaCep(clean);
      if (res.sucesso) {
        if (streetInput && res.logradouro) streetInput.value = res.logradouro;
        if (neighInput && res.bairro) neighInput.value = res.bairro;
        if (cityInput) cityInput.value = `${res.localidade || ''} / ${res.uf || ''}`;

        if (msgEl) {
          msgEl.className = 'field-helper-msg success';
          msgEl.textContent = '✓ Endereço localizado!';
        }

        if (numInput && !numInput.value) {
          numInput.focus();
        }
      } else {
        if (msgEl) {
          msgEl.className = 'field-helper-msg error';
          msgEl.textContent = res.erro || 'CEP não encontrado. Preencha manualmente.';
        }
      }
    } catch {
      if (msgEl) {
        msgEl.className = 'field-helper-msg error';
        msgEl.textContent = 'Erro ao consultar CEP.';
      }
    } finally {
      if (spinnerEl) spinnerEl.hidden = true;
    }
  };

  cepInput.addEventListener('input', (e) => {
    const digits = menuService.sanitizarCep(e.target.value);
    if (digits.length <= 5) {
      e.target.value = digits;
    } else {
      e.target.value = `${digits.slice(0, 5)}-${digits.slice(5, 8)}`;
    }

    if (digits.length === 8) {
      doLookup();
    }
  });

  cepInput.addEventListener('blur', doLookup);
}

/* ---------- Gestão de Endereço Padrão e Atalhos ---------- */

function updateAddressShortcutsUi() {
  const shortcutsEl = document.getElementById('addressShortcuts');
  const btnDefault = document.getElementById('btnUseDefaultAddress');
  const btnLast = document.getElementById('btnUseLastAddress');
  if (!shortcutsEl || !btnDefault || !btnLast) return;

  const defaultEnd = currentCustomer?.endereco;
  const lastEnd = currentCustomer?.ultimoEnderecoEntrega;

  const defaultStr = defaultEnd ? (typeof defaultEnd === 'object' ? menuService.montarEnderecoCompleto(defaultEnd) : String(defaultEnd).trim()) : '';
  const lastStr = lastEnd ? (typeof lastEnd === 'object' ? menuService.montarEnderecoCompleto(lastEnd) : String(lastEnd).trim()) : '';

  if (defaultStr || lastStr) {
    shortcutsEl.hidden = false;
    shortcutsEl.removeAttribute('hidden');

    if (defaultStr && lastStr && defaultStr !== lastStr) {
      btnDefault.hidden = false;
      btnDefault.removeAttribute('hidden');
      btnLast.hidden = false;
      btnLast.removeAttribute('hidden');
    } else {
      btnDefault.hidden = false;
      btnDefault.removeAttribute('hidden');
      btnLast.hidden = true;
      btnLast.setAttribute('hidden', '');
    }
  } else {
    shortcutsEl.hidden = true;
    shortcutsEl.setAttribute('hidden', '');
  }
}

/* ---------- Gestão de Autenticação / Sessão na Interface ---------- */

function updateAuthUi() {
  const btnAuth = document.getElementById('btnUserAuth');
  const userIcon = document.getElementById('userAuthIcon');
  const userLabel = document.getElementById('userAuthLabel');
  const banner = document.getElementById('cartUserSessionBanner');
  const loggedName = document.getElementById('cartLoggedUserName');

  updateAddressShortcutsUi();

  if (currentCustomer && currentCustomer.nome) {
    const firstName = menuService.extrairPrimeiroNome(currentCustomer.nome);
    if (userLabel) userLabel.textContent = `Olá, ${firstName} ▾`;
    if (userIcon) userIcon.textContent = '👤';
    if (btnAuth) btnAuth.classList.add('btn-user-logged');

    if (banner && loggedName) {
      banner.hidden = false;
      banner.removeAttribute('hidden');
      loggedName.textContent = `${currentCustomer.nome} (${menuService.formatarTelefone(currentCustomer.contato)})`;
    }

    // Preenche os campos do checkout se estiverem vazios
    const nameInput = document.getElementById('clientName');
    const phoneInput = document.getElementById('clientPhone');

    if (nameInput && !nameInput.value) nameInput.value = currentCustomer.nome;
    if (phoneInput && !phoneInput.value) phoneInput.value = menuService.formatarTelefone(currentCustomer.contato);
    
    const endToApply = currentCustomer.endereco || currentCustomer.ultimoEnderecoEntrega;
    if (endToApply) {
      setStructuredAddress('client', endToApply);
    }
  } else {
    if (userLabel) userLabel.textContent = 'Entrar / Criar Conta';
    if (userIcon) userIcon.textContent = '👤';
    if (btnAuth) btnAuth.classList.remove('btn-user-logged');
    if (banner) {
      banner.hidden = true;
      banner.setAttribute('hidden', '');
    }
  }
}

function toggleUserDropdown(forceState) {
  const dropdown = document.getElementById('userDropdown');
  const btnAuth = document.getElementById('btnUserAuth');
  if (!dropdown) return;

  const isOpen = forceState !== undefined ? forceState : !dropdown.classList.contains('open');
  if (isOpen) {
    dropdown.classList.add('open');
    if (btnAuth) btnAuth.setAttribute('aria-expanded', 'true');
  } else {
    dropdown.classList.remove('open');
    if (btnAuth) btnAuth.setAttribute('aria-expanded', 'false');
  }
}

function handleUserAuthClick() {
  if (currentCustomer) {
    toggleUserDropdown();
  } else {
    openAuthModal('tabContentRegister');
  }
}

/* ---------- Controle dos Modais (Auth & Account) ---------- */

function openAuthModal(defaultTabId = 'tabContentRegister') {
  toggleUserDropdown(false);
  const modal = document.getElementById('authModal');
  if (!modal) return;

  switchModalTab('authModal', defaultTabId);
  modal.classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeAuthModal() {
  const modal = document.getElementById('authModal');
  if (modal) {
    modal.classList.remove('open');
    document.body.style.overflow = '';
  }
}

async function openAccountModal(defaultTabId = 'tabContentOrders') {
  toggleUserDropdown(false);
  if (!currentCustomer) {
    openAuthModal('tabContentRegister');
    return;
  }

  const modal = document.getElementById('accountModal');
  if (!modal) return;

  const nameEl = document.getElementById('accountCustomerName');
  if (nameEl) {
    nameEl.textContent = currentCustomer.nome || 'Minha Conta';
  }

  switchModalTab('accountModal', defaultTabId);
  modal.classList.add('open');
  document.body.style.overflow = 'hidden';

  // Carrega os pedidos do cliente
  await loadCustomerOrdersAndFidelity();
  prefillProfileForm();
}

function closeAccountModal() {
  const modal = document.getElementById('accountModal');
  if (modal) {
    modal.classList.remove('open');
    document.body.style.overflow = '';
  }
}

function switchModalTab(modalId, targetContentId) {
  const modal = document.getElementById(modalId);
  if (!modal) return;

  const tabs = modal.querySelectorAll('.modal-tab-btn');
  const contents = modal.querySelectorAll('.modal-tab-content');

  tabs.forEach((tab) => {
    if (tab.dataset.target === targetContentId) {
      tab.classList.add('active');
    } else {
      tab.classList.remove('active');
    }
  });

  contents.forEach((content) => {
    if (content.id === targetContentId) {
      content.classList.add('active');
    } else {
      content.classList.remove('active');
    }
  });
}

/* ---------- Operações de Login, Cadastro e Perfil ---------- */

async function handleRegisterSubmit(e) {
  e.preventDefault();
  const nome = document.getElementById('regCustomerName')?.value || '';
  const contato = document.getElementById('regCustomerPhone')?.value || '';
  const enderecoObj = getStructuredAddress('regCustomer');
  const endereco = menuService.montarEnderecoCompleto(enderecoObj);
  const dataNascimento = document.getElementById('regCustomerBirthday')?.value || null;

  const validacao = menuService.validarCadastroCliente({ nome, contato, endereco: enderecoObj });
  if (!validacao.valid) {
    const primeiroErro = Object.values(validacao.errors)[0];
    showCardapioToast(primeiroErro, 'warn');
    return;
  }

  const cleanPhone = menuService.sanitizarTelefone(contato);

  const btn = document.getElementById('btnSubmitRegister');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Verificando...';
  }

  try {
    // 1. Valida se o cliente já existe pelo WhatsApp cadastrado
    let existingCustomer = null;
    if (supabase.isConfigured()) {
      try {
        existingCustomer = await supabase.getCustomerByPhonePublic(cleanPhone);
      } catch (err) {
        console.warn('[cardapio] getCustomerByPhonePublic falhou em register:', err);
      }
    }

    if (!existingCustomer) {
      existingCustomer = storage.getAllCustomers().find(
        (c) => menuService.sanitizarTelefone(c.contato) === cleanPhone
      );
    }

    if (existingCustomer) {
      showCardapioToast('Este WhatsApp já possui cadastro. Acesse pela aba Já Tenho Cadastro.', 'warn', 4500);
      const loginPhone = document.getElementById('loginCustomerPhone');
      if (loginPhone) loginPhone.value = contato;
      switchModalTab('authModal', 'tabContentLogin');
      return;
    }

    if (btn) {
      btn.textContent = 'Salvando dados...';
    }

    let savedCustomer = null;
    if (supabase.isConfigured()) {
      try {
        savedCustomer = await supabase.upsertCustomerProfilePublic({
          nome,
          contato,
          endereco,
          dataNascimento,
        });
      } catch (err) {
        console.warn('[cardapio] Falha ao gravar no Supabase via RPC, usando local:', err);
      }
    }

    if (!savedCustomer) {
      savedCustomer = {
        id: `cli_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        nome: nome.trim(),
        contato: contato.trim(),
        endereco: endereco.trim(),
        dataNascimento: dataNascimento || '',
      };
      storage.saveCustomer(savedCustomer);
    }

    currentCustomer = savedCustomer;
    menuService.salvarSessaoCliente(currentCustomer);
    updateAuthUi();
    closeAuthModal();
    showCardapioToast(`Conta criada com sucesso! Bem-vinda(o), ${menuService.extrairPrimeiroNome(currentCustomer.nome)}!`, 'success');
  } catch (err) {
    showCardapioToast(`Erro ao salvar cadastro: ${err.message || err}`, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Salvar Dados e Continuar';
    }
  }
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  const phone = document.getElementById('loginCustomerPhone')?.value || '';
  const cleanPhone = menuService.sanitizarTelefone(phone);

  if (!cleanPhone || cleanPhone.length < 10) {
    showCardapioToast('Informe um número de WhatsApp válido com DDD.', 'warn');
    return;
  }

  const btn = document.getElementById('btnSubmitLogin');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Verificando...';
  }

  try {
    let found = null;
    if (supabase.isConfigured()) {
      try {
        found = await supabase.getCustomerByPhonePublic(cleanPhone);
      } catch (err) {
        console.warn('[cardapio] getCustomerByPhonePublic falhou, buscando local:', err);
      }
    }

    if (!found) {
      found = storage.getAllCustomers().find(
        (c) => menuService.sanitizarTelefone(c.contato) === cleanPhone
      );
    }

    if (found) {
      currentCustomer = found;
      menuService.salvarSessaoCliente(currentCustomer);
      updateAuthUi();
      closeAuthModal();
      showCardapioToast(`Olá de volta, ${menuService.extrairPrimeiroNome(currentCustomer.nome)}!`, 'success');
    } else {
      showCardapioToast('Telefone não encontrado. Vamos criar sua conta agora.', 'info');
      const regPhone = document.getElementById('regCustomerPhone');
      if (regPhone) regPhone.value = phone;
      switchModalTab('authModal', 'tabContentRegister');
    }
  } catch (err) {
    showCardapioToast(`Erro ao entrar: ${err.message || err}`, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Acessar Minha Conta';
    }
  }
}

function handleLogout() {
  toggleUserDropdown(false);
  menuService.limparSessaoCliente();
  currentCustomer = null;
  currentCustomerOrders = [];

  // Limpa os campos do formulário de checkout
  const nameInput = document.getElementById('clientName');
  const phoneInput = document.getElementById('clientPhone');
  if (nameInput) nameInput.value = '';
  if (phoneInput) phoneInput.value = '';
  setStructuredAddress('client', {
    cep: '',
    logradouro: '',
    numero: '',
    complemento: '',
    bairro: '',
    cidade: '',
    uf: '',
    referencia: '',
  });

  // Limpa os campos do formulário de perfil e histórico
  const profName = document.getElementById('profCustomerName');
  const profPhone = document.getElementById('profCustomerPhone');
  const profBday = document.getElementById('profCustomerBirthday');
  if (profName) profName.value = '';
  if (profPhone) profPhone.value = '';
  if (profBday) profBday.value = '';
  setStructuredAddress('profCustomer', {
    cep: '',
    logradouro: '',
    numero: '',
    complemento: '',
    bairro: '',
    cidade: '',
    uf: '',
    referencia: '',
  });

  const ordersList = document.getElementById('accountOrdersList');
  if (ordersList) ordersList.innerHTML = '';
  const stampsGrid = document.getElementById('loyaltyStampsGrid');
  if (stampsGrid) stampsGrid.innerHTML = '';

  updateAuthUi();
  toggleUserDropdown(false);
  closeAccountModal();
  showCardapioToast('Você saiu da sua conta.', 'info');
}

function prefillProfileForm() {
  if (!currentCustomer) return;
  const nameEl = document.getElementById('profCustomerName');
  const phoneEl = document.getElementById('profCustomerPhone');
  const birthdayEl = document.getElementById('profCustomerBirthday');

  if (nameEl) nameEl.value = currentCustomer.nome || '';
  if (phoneEl) phoneEl.value = menuService.formatarTelefone(currentCustomer.contato);
  if (birthdayEl) birthdayEl.value = currentCustomer.dataNascimento || currentCustomer.data_nascimento || '';

  let addrToFill = currentCustomer.endereco || currentCustomer.ultimoEnderecoEntrega || '';
  if (!addrToFill && Array.isArray(currentCustomerOrders) && currentCustomerOrders.length > 0) {
    const lastDelivery = currentCustomerOrders.find((o) => o.entrega && o.entrega.startsWith('Entrega ('));
    if (lastDelivery) {
      const match = lastDelivery.entrega.match(/^Entrega \((.*)\)$/);
      if (match && match[1]) {
        addrToFill = match[1];
      }
    }
  }

  if (addrToFill) {
    setStructuredAddress('profCustomer', addrToFill);
  }
}

async function handleProfileSave(e) {
  e.preventDefault();
  if (!currentCustomer) return;

  const nome = document.getElementById('profCustomerName')?.value || '';
  const enderecoObj = getStructuredAddress('profCustomer');
  const endereco = menuService.montarEnderecoCompleto(enderecoObj);
  const dataNascimento = document.getElementById('profCustomerBirthday')?.value || null;

  const validacao = menuService.validarCadastroCliente({
    nome,
    contato: currentCustomer.contato,
    endereco: enderecoObj,
  });

  if (!validacao.valid) {
    const primeiroErro = Object.values(validacao.errors)[0];
    showCardapioToast(primeiroErro, 'warn');
    return;
  }

  const btn = document.getElementById('btnSubmitSaveProfile');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Salvando...';
  }

  try {
    let updated = null;
    if (supabase.isConfigured()) {
      try {
        updated = await supabase.upsertCustomerProfilePublic({
          id: currentCustomer.id,
          nome,
          contato: currentCustomer.contato,
          endereco,
          dataNascimento,
        });
      } catch (err) {
        console.warn('[cardapio] updateProfile via RPC falhou:', err);
      }
    }

    if (!updated) {
      updated = {
        ...currentCustomer,
        nome: nome.trim(),
        endereco: endereco.trim(),
        dataNascimento: dataNascimento || '',
      };
      storage.saveCustomer(updated);
    }

    currentCustomer = updated;
    menuService.salvarSessaoCliente(currentCustomer);
    updateAuthUi();

    if (btn) {
      btn.textContent = 'Dados Salvos!';
      btn.style.backgroundColor = '#10b981';
      btn.style.borderColor = '#10b981';
      btn.style.color = '#ffffff';
    }

    showCardapioToast('Seus dados foram atualizados com sucesso.', 'success');

    setTimeout(() => {
      closeAccountModal();
      if (btn) {
        btn.textContent = 'Salvar Alterações';
        btn.style.backgroundColor = '';
        btn.style.borderColor = '';
        btn.style.color = '';
        btn.disabled = false;
      }
    }, 1000);
  } catch (err) {
    showCardapioToast(`Erro ao salvar dados: ${err.message || err}`, 'error');
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Salvar Alterações';
    }
  }
}

/* ---------- Carregamento de Pedidos e Fidelidade ---------- */

async function loadCustomerOrdersAndFidelity() {
  const loadingEl = document.getElementById('accountOrdersLoading');
  const listEl = document.getElementById('accountOrdersList');
  const emptyEl = document.getElementById('accountOrdersEmpty');

  if (!currentCustomer || !currentCustomer.contato) return;

  if (loadingEl) loadingEl.hidden = false;
  if (listEl) listEl.innerHTML = '';
  if (emptyEl) emptyEl.hidden = true;

  const cleanPhone = menuService.sanitizarTelefone(currentCustomer.contato);
  let orders = [];

  try {
    if (supabase.isConfigured()) {
      try {
        orders = await supabase.getCustomerOrdersPublic(cleanPhone);
      } catch (err) {
        console.warn('[cardapio] getCustomerOrdersPublic falhou, lendo local:', err);
      }
    }

    if (!Array.isArray(orders) || orders.length === 0) {
      const allOrders = storage.getAll();
      orders = allOrders.filter((o) => menuService.sanitizarTelefone(o.contato) === cleanPhone);
    }
  } catch (err) {
    console.error('[cardapio] Erro ao carregar histórico:', err);
  } finally {
    if (loadingEl) loadingEl.hidden = true;
  }

  currentCustomerOrders = orders || [];
  renderCustomerOrders(currentCustomerOrders);
  renderCustomerLoyalty(currentCustomerOrders);
}

function renderCustomerOrders(orders = []) {
  const listEl = document.getElementById('accountOrdersList');
  const emptyEl = document.getElementById('accountOrdersEmpty');
  if (!listEl) return;

  if (orders.length === 0) {
    listEl.innerHTML = '';
    if (emptyEl) emptyEl.hidden = false;
    return;
  }

  if (emptyEl) emptyEl.hidden = true;
  listEl.innerHTML = '';

  // Ordena os pedidos mais recentes primeiro (por número decrescente e data)
  const sortedOrders = [...orders].sort((a, b) => {
    const numA = Number(a.numero) || 0;
    const numB = Number(b.numero) || 0;
    if (numA && numB) return numB - numA;
    const dateA = new Date(a.data || a.created_at || 0).getTime();
    const dateB = new Date(b.data || b.created_at || 0).getTime();
    return dateB - dateA;
  });

  sortedOrders.forEach((order) => {
    const card = document.createElement('div');
    card.className = 'order-history-card';

    const statusBadgeClass = getStatusBadgeClass(order.status);
    const dateFormatted = formatDateBr(order.data || order.created_at);
    const totalVal = order.valor_total !== undefined ? Number(order.valor_total) : Number(order.valorTotal) || 0;
    const orderNum = order.numero ? `#${order.numero}` : 'Pedido';

    const items = Array.isArray(order.itens) ? order.itens : [];
    const itemsHtml = items.map((item) => {
      const nome = item.sabor || item.titulo || item.tipoProduto || 'Produto';
      const tam = item.tamanho ? ` (${item.tamanho})` : '';
      const qtd = item.quantidade || 1;
      const unitVal = item.valorUnitario !== undefined ? Number(item.valorUnitario) : Number(item.valor) || 0;
      const itemSubtotal = qtd * unitVal;
      return `
        <div class="order-history-item-line">
          <span>${qtd}x ${escapeHtml(nome)}${escapeHtml(tam)}</span>
          <strong>${menuService.formatarMoeda(itemSubtotal)}</strong>
        </div>
      `;
    }).join('');

    card.innerHTML = `
      <div class="order-history-header">
        <div>
          <span class="order-history-number">${orderNum}</span>
          <span class="order-history-date">• ${dateFormatted}</span>
        </div>
        <span class="order-status-badge ${statusBadgeClass}">${escapeHtml(order.status || 'Pendente')}</span>
      </div>
      <div class="order-history-items">
        ${itemsHtml || '<p style="margin:0;color:var(--menu-text-muted);">Itens do pedido</p>'}
      </div>
      <div class="order-history-footer">
        <span class="order-history-total">Total: ${menuService.formatarMoeda(totalVal)}</span>
        <button type="button" class="btn-repeat-order" data-id="${order.id}">
          <span>🔁</span> Repetir Pedido
        </button>
      </div>
    `;

    card.querySelector('.btn-repeat-order')?.addEventListener('click', () => {
      repeatOrder(order);
    });

    listEl.appendChild(card);
  });
}

function renderCustomerLoyalty(orders = []) {
  const countBadge = document.getElementById('loyaltyStampsCount');
  const gridEl = document.getElementById('loyaltyStampsGrid');
  const msgEl = document.getElementById('loyaltyProgressMsg');
  if (!gridEl) return;

  const fidelidade = menuService.calcularFidelidadeCliente(orders);

  if (countBadge) {
    countBadge.textContent = `${fidelidade.selos} / 10`;
  }

  if (msgEl) {
    if (fidelidade.selos === 0 && fidelidade.totalPedidos === 0) {
      msgEl.textContent = 'Faça seu primeiro pedido para começar a acumular selos e ganhar recompensas!';
    } else if (fidelidade.selosRestantes === 0 || fidelidade.selos === 10) {
      msgEl.innerHTML = '🎉 <strong>Parabéns!</strong> Você completou 10 selos e ganhou 1 recompensa deliciosa no seu próximo pedido!';
    } else {
      msgEl.textContent = `Você tem ${fidelidade.selos} selo${fidelidade.selos > 1 ? 's' : ''}. Faltam apenas ${fidelidade.selosRestantes} pedido${fidelidade.selosRestantes > 1 ? 's' : ''} para sua próxima recompensa! 🎁`;
    }
  }

  gridEl.innerHTML = '';
  for (let i = 1; i <= 10; i++) {
    const slot = document.createElement('div');
    const isStamped = i <= fidelidade.selos;
    const isRewardSlot = i === 10;

    slot.className = `loyalty-stamp-slot${isRewardSlot ? ' reward-slot' : ''}${isStamped ? ' stamped' : ''}`;

    if (isStamped) {
      slot.textContent = isRewardSlot ? '🎁' : '🧁';
      slot.title = `Selo ${i} conquistado!`;
    } else {
      slot.textContent = isRewardSlot ? '10 🎁' : String(i);
      slot.title = `Selo ${i}`;
    }

    gridEl.appendChild(slot);
  }
}

function repeatOrder(order) {
  const items = Array.isArray(order.itens) ? order.itens : [];
  if (items.length === 0) {
    showCardapioToast('Este pedido não contém itens para repetir.', 'warn');
    return;
  }

  const allProducts = storage.getAllProducts() || [];
  let newCart = [];
  const itemsNaoDisponiveis = [];

  items.forEach((item) => {
    // 1. Tenta encontrar pelo ID exato do produto se existir
    let prod = item.produtoId ? allProducts.find((p) => p.id === item.produtoId) : null;

    // 2. Se não encontrou por ID, casa estritamente por Tipo + Sabor + Tamanho
    if (!prod) {
      const itemTipo = String(item.tipoProduto || '').trim().toLowerCase();
      const itemSabor = String(item.sabor || item.titulo || '').trim().toLowerCase();
      const itemTamanho = String(item.tamanho || '').trim().toLowerCase();

      prod = allProducts.find((p) => {
        const pTipo = String(p.tipoProduto || '').trim().toLowerCase();
        const pTitulo = String(p.titulo || '').trim().toLowerCase();
        const pTamanho = String(p.tamanho || '').trim().toLowerCase();

        const matchTipo = pTipo === itemTipo;
        const matchTitulo = pTitulo === itemSabor;
        const matchTamanho = pTipo !== 'bolo inteiro' || pTamanho === itemTamanho;

        return matchTipo && matchTitulo && matchTamanho;
      });
    }

    // 3. Fallback inteligente por Tipo + Tamanho + Valor
    if (!prod) {
      prod = allProducts.find((p) =>
        p.tipoProduto === item.tipoProduto &&
        (p.tamanho || '') === (item.tamanho || '') &&
        Number(p.valor) === Number(item.valorUnitario || item.valor)
      );
    }

    // 4. Se o produto não existe mais no catálogo, monta o item preservando todos os atributos originais
    if (!prod) {
      prod = {
        id: item.produtoId || `prod_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        titulo: item.sabor || item.titulo || item.tipoProduto,
        tipoProduto: item.tipoProduto || brandConfig.getCategoryNames(storage.getBrandSettings())[0] || 'Produto',
        tamanho: item.tamanho || '',
        valor: item.valorUnitario || item.valor || 0,
      };
    }

    const saldoEstoque = prod.estoqueDisponivel !== undefined ? prod.estoqueDisponivel : estoque.disponivel(prod);
    const disp = menuService.verificarDisponibilidadeCardapio(prod, saldoEstoque);

    if (disp.disponivel) {
      const qtdToAdd = Math.min(item.quantidade || 1, disp.estoqueMax || 99);
      newCart = menuService.adicionarItemCarrinho(newCart, prod, qtdToAdd, disp.estoqueMax);
    } else {
      itemsNaoDisponiveis.push(`${prod.tipoProduto} (${prod.titulo})`);
    }
  });

  if (newCart.length === 0 && itemsNaoDisponiveis.length > 0) {
    showCardapioToast(`Itens indisponíveis no momento: ${itemsNaoDisponiveis.join(', ')}`, 'warn', 5000);
    return;
  }

  cart = newCart;
  updateCartUi();
  renderProducts();
  closeAccountModal();
  bindItemModifiersModalEvents();
  openCartModal();

  if (itemsNaoDisponiveis.length > 0) {
    showCardapioToast(`Pedido carregado! Alguns itens estavam esgotados: ${itemsNaoDisponiveis.join(', ')}`, 'warn', 5000);
  } else {
    showCardapioToast('Itens do pedido carregados na sua sacola.', 'success');
  }
}

function getStatusBadgeClass(status) {
  const s = String(status || '').toLowerCase();
  if (s.includes('produ') || s.includes('preparo')) return 'badge-status-producao';
  if (s.includes('pronto')) return 'badge-status-pronto';
  if (s.includes('entregue') || s.includes('concl')) return 'badge-status-entregue';
  if (s.includes('cancel')) return 'badge-status-cancelado';
  return 'badge-status-pendente';
}

function formatDateBr(dateStr) {
  if (!dateStr) return '';
  const parts = String(dateStr).slice(0, 10).split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

/* ---------- Renderização do Catálogo ---------- */
/**
 * Adapta categorias, banner de boas-vindas e placeholder do cardápio para a brand ativa.
 * Mantém o visual original na Punk Bolos e adapta automaticamente para outros nichos (ex.: hamburgueria).
 */
function applyBrandMenuChrome(brand) {
  const hasCake = brandConfig.brandHasCakeWizard(brand);
  const catsWrap = document.querySelector('.menu-categories');
  if (catsWrap) {
    const cats = brandConfig.getDashboardCategories(brand);
    catsWrap.innerHTML = '';

    const makeBtn = (catVal, label) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `menu-cat-btn${currentCategory === catVal ? ' active' : ''}`;
      btn.dataset.category = catVal;
      btn.textContent = label;
      btn.addEventListener('click', () => {
        currentCategory = catVal;
        catsWrap.querySelectorAll('.menu-cat-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderProducts();
      });
      return btn;
    };

    catsWrap.appendChild(makeBtn('todos', 'Todos'));
    cats.forEach((c) => {
      catsWrap.appendChild(makeBtn(c.nome, c.labelPlural || c.nome));
    });
  }

  if (!hasCake) {
    const banner = document.querySelector('.menu-notice-banner');
    if (banner) {
      const welcome = (brand.identidade && brand.identidade.textoBoasVindasCardapio) ||
        `Bem-vindo ao cardápio digital da ${brand.identidade.nome || 'nossa loja'}! Escolha seus itens e finalize pelo WhatsApp.`;
      const horario = brand.identidade && brand.identidade.horarioFuncionamento
        ? `<br><strong>Horário:</strong> ${escapeHtml(brand.identidade.horarioFuncionamento)}`
        : '';
      banner.innerHTML = `<span>${escapeHtml(welcome)}${horario}</span>`;
    }
    const searchInput = document.getElementById('menuSearch');
    if (searchInput) {
      searchInput.placeholder = 'Buscar item no cardápio...';
    }
    const retiradaBtn = document.getElementById('btnOptRetirada');
    if (retiradaBtn) {
      retiradaBtn.textContent = 'Retirar no Balcão';
    }
  }
}

function renderProducts() {
  const grid = document.getElementById('menuProductsGrid');
  const emptyState = document.getElementById('menuEmptyState');
  if (!grid) return;

  const brand = storage.getBrandSettings();
  const hasCakeWizard = brandConfig.brandHasCakeWizard(brand);
  const allProducts = storage.getAllProducts() || [];

  // Filtragem por busca e categoria (ignora adicionais/decoração na listagem principal)
  const q = currentSearch.trim().toLowerCase();

  // Produtos regulares
  const regularProducts = allProducts.filter((p) => {
    if (p.tipoProduto === 'Adicional' || p.tipoProduto === 'Decoração') return false;
    if (hasCakeWizard && (p.tipoProduto === 'Bolo Inteiro' || p.tipoProduto === 'Bolo Naked')) return false;

    // Busca
    const matchSearch = !q ||
      String(p.titulo || '').toLowerCase().includes(q) ||
      String(p.tipoProduto || '').toLowerCase().includes(q) ||
      String(p.detalhes || '').toLowerCase().includes(q);

    if (!matchSearch) return false;

    // Categoria
    if (currentCategory === 'todos') return true;
    return p.tipoProduto === currentCategory;
  });

  // Verifica se o card unificado "Monte seu Bolo" deve ser exibido (apenas em brands com categorias de bolo)
  const boloProducts = hasCakeWizard ? allProducts.filter((p) => p.tipoProduto === 'Bolo Inteiro' || p.tipoProduto === 'Bolo Naked') : [];
  const shouldShowBoloWizardCard = hasCakeWizard &&
    (currentCategory === 'todos' || currentCategory === 'Bolo Inteiro' || currentCategory === 'Bolo Naked') &&
    (!q || 'monte seu bolo'.includes(q) || 'bolo inteiro'.includes(q) || 'bolo naked'.includes(q) || 'naked cake'.includes(q) || 'bolo'.includes(q) || boloProducts.some((p) => String(p.titulo || '').toLowerCase().includes(q) || String(p.detalhes || '').toLowerCase().includes(q)));

  if (regularProducts.length === 0 && !shouldShowBoloWizardCard) {
    grid.innerHTML = '';
    if (emptyState) emptyState.hidden = false;
    return;
  }

  if (emptyState) emptyState.hidden = true;
  grid.innerHTML = '';

  // 1. Card unificado "Monte seu Bolo"
  if (shouldShowBoloWizardCard) {
    let startingPrice = 65;
    if (boloProducts.length > 0) {
      const prices = boloProducts.map((p) => Number(p.valor)).filter((v) => !isNaN(v) && v > 0);
      if (prices.length > 0) startingPrice = Math.min(...prices);
    }

    const cakeCard = document.createElement('div');
    cakeCard.className = 'menu-product-card';
    cakeCard.innerHTML = `
      <div class="menu-product-info">
        <div class="menu-badges-row">
          <span class="menu-product-badge">Bolo • Personalizado</span>
          <span class="status-badge status-encomenda">Sob Encomenda</span>
        </div>
        <h3 class="menu-product-title">Monte seu Bolo</h3>
        <p class="menu-product-details">Escolha o tamanho ideal para sua comemoração, estilo (Naked ou Decorado), sabor artesanal e agende sua retirada.</p>
        <span class="menu-product-price">A partir de ${menuService.formatarMoeda(startingPrice)}</span>
      </div>
      <div class="menu-product-action">
        <button type="button" class="btn-add-item btn-add-cake">
          <span>＋</span> Adicionar
        </button>
      </div>
    `;

    cakeCard.querySelector('.btn-add-cake')?.addEventListener('click', () => {
      openCakeWizard();
    });

    grid.appendChild(cakeCard);
  }

  // 2. Demais produtos do cardápio
  regularProducts.forEach((p) => {
    const card = document.createElement('div');
    const saldoEstoque = p.estoqueDisponivel !== undefined ? p.estoqueDisponivel : estoque.disponivel(p);
    const catCfg = brandConfig.getCategoryByName(brand, p.tipoProduto);
    const disp = menuService.verificarDisponibilidadeCardapio(p, saldoEstoque, catCfg);
    const inCart = cart.find((item) => item.id === p.id || item.produtoId === p.id);

    const paused = isStorePaused();
    card.className = `menu-product-card${!disp.disponivel ? ' esgotado' : ''}${p.imagemUrl ? ' has-photo' : ''}`;

    const photoHtml = p.imagemUrl
      ? `<div class="menu-product-media"><img class="menu-product-img" src="${escapeHtml(p.imagemUrl)}" alt="${escapeHtml(p.titulo)}" loading="lazy"></div>`
      : '';

    card.innerHTML = `
      ${photoHtml}
      <div class="menu-product-info">
        <div class="menu-badges-row">
          <span class="menu-product-badge">${escapeHtml(p.tipoProduto)}</span>
          <span class="status-badge ${disp.statusClass}">${escapeHtml(disp.statusTexto)}</span>
        </div>
        <h3 class="menu-product-title">${escapeHtml(p.titulo)}</h3>
        ${p.detalhes ? `<p class="menu-product-details">${escapeHtml(p.detalhes)}</p>` : ''}
        <span class="menu-product-price">${menuService.formatarMoeda(p.valor)}</span>
      </div>
      <div class="menu-product-action">
        ${
          paused
            ? `<button type="button" class="btn-add-item" disabled>Fechado</button>`
            : !disp.disponivel
              ? `<button type="button" class="btn-add-item" disabled>Esgotado</button>`
              : brandConfig.categorySupportsModifiers(storage.getBrandSettings(), p.tipoProduto)
                ? `<button type="button" class="btn-add-item btn-add-standard btn-customize-item" data-id="${p.id}">
                    <span>＋</span> Personalizar
                  </button>`
                : inCart
                  ? `<div class="menu-qty-control">
                      <button type="button" class="btn-qty btn-minus" data-id="${p.id}" aria-label="Diminuir">－</button>
                      <span class="qty-val">${inCart.quantidade}</span>
                      <button type="button" class="btn-qty btn-plus" data-id="${p.id}" aria-label="Aumentar" ${inCart.quantidade >= disp.estoqueMax ? 'disabled title="Limite máximo disponível"' : ''}>＋</button>
                    </div>`
                  : `<button type="button" class="btn-add-item btn-add-standard" data-id="${p.id}">
                      <span>＋</span> Adicionar
                    </button>`
        }
      </div>
    `;

    const btnAdd = card.querySelector('.btn-add-standard');
    if (btnAdd) {
      btnAdd.addEventListener('click', () => {
        if (brandConfig.categorySupportsModifiers(storage.getBrandSettings(), p.tipoProduto)) {
          openItemModifiersModal(p, disp.estoqueMax);
          return;
        }
        cart = menuService.adicionarItemCarrinho(cart, p, 1, disp.estoqueMax);
        updateCartUi();
        renderProducts();
      });
    }

    const btnMinus = card.querySelector('.btn-minus');
    if (btnMinus) {
      btnMinus.addEventListener('click', () => {
        const item = cart.find((i) => i.id === p.id || i.produtoId === p.id);
        if (item) {
          cart = menuService.alterarQuantidadeCarrinho(cart, item.id, item.quantidade - 1, disp.estoqueMax);
          updateCartUi();
          renderProducts();
        }
      });
    }

    const btnPlus = card.querySelector('.btn-plus:not(:disabled)');
    if (btnPlus) {
      btnPlus.addEventListener('click', () => {
        const item = cart.find((i) => i.id === p.id || i.produtoId === p.id);
        if (item) {
          cart = menuService.alterarQuantidadeCarrinho(cart, item.id, item.quantidade + 1, disp.estoqueMax);
          updateCartUi();
          renderProducts();
        }
      });
    }

    grid.appendChild(card);
  });
}

/* ============================================================
   WIZARD DE PERSONALIZAÇÃO DE BOLO (7 ETAPAS)
   ============================================================ */

let wizardState = {
  currentStep: 1,
  availableSizes: [],
  availableFlavors: [],
  availableAdicionais: [],
  selectedSize: null,
  selectedFlavor: null,
  selectedDecorStyle: 'Decorado',
  selectedAdicionais: [],
  selectedDate: '',
  selectedTimeSlot: '15:00 - 17:00',
  customTime: '',
  termsAccepted: false,
  observacao: '',
};

function getFlavorsForStyle(style) {
  const allProducts = storage.getAllProducts() || [];
  let availableFlavors = [];
  const seenFlavors = new Set();

  if (style === 'Naked Cake') {
    const nakedProds = allProducts.filter((p) => p.tipoProduto === 'Bolo Naked');
    nakedProds.forEach((p) => {
      let flavorName = p.titulo.replace(/^(Bolo Naked|Naked Cake|Naked|Bolo)\s*(de\s*)?/i, '').trim();
      if (!flavorName) flavorName = p.titulo;
      if (!seenFlavors.has(flavorName.toLowerCase())) {
        seenFlavors.add(flavorName.toLowerCase());
        availableFlavors.push({
          id: p.id,
          titulo: flavorName,
          detalhes: p.detalhes || 'Massa artesanal aparente com recheio cremoso e acabamento rústico',
        });
      }
    });

    if (availableFlavors.length === 0) {
      availableFlavors = [
        { id: 'flav_naked_pink', titulo: 'Pink Lemonade', detalhes: 'Massa leve com toque de limão siciliano e recheio refrescante de frutas vermelhas.' },
        { id: 'flav_naked_frutas', titulo: 'Frutas Vermelhas com Cream Cheese', detalhes: 'Massa fofinha com coulis artesanal de frutas vermelhas e cream cheese.' },
        { id: 'flav_naked_maracuja', titulo: 'Maracujá com Chocolate Branco', detalhes: 'Massa suave amanteigada com geleia de maracujá e ganache branca artesanal.' },
      ];
    }
  } else {
    // Bolo Decorado
    const cakeFlavors = allProducts.filter((p) => p.tipoProduto === 'Bolo Inteiro' || p.tipoProduto === 'Fatia');
    cakeFlavors.forEach((p) => {
      let flavorName = p.titulo.replace(/^(Fatia|Bolo Inteiro|Bolo)\s*(de\s*)?/i, '').trim();
      if (!flavorName) flavorName = p.titulo;
      if (!seenFlavors.has(flavorName.toLowerCase())) {
        seenFlavors.add(flavorName.toLowerCase());
        availableFlavors.push({
          id: p.id,
          titulo: flavorName,
          detalhes: p.detalhes || 'Massa artesanal fofinha e recheio cremoso especial',
        });
      }
    });

    if (availableFlavors.length === 0) {
      availableFlavors = [
        { id: 'flav_1', titulo: 'Red Velvet', detalhes: 'Massa aveludada vermelha com recheio especial de cream cheese artesanal.' },
        { id: 'flav_2', titulo: 'Cenoura com Brigadeiro Belga', detalhes: 'Massa fofinha de cenoura com cobertura e recheio de brigadeiro gourmet.' },
        { id: 'flav_3', titulo: 'Chocolate Supremo', detalhes: 'Massa intensa de cacau 100% com recheio duplo de brigadeiro belga.' },
        { id: 'flav_4', titulo: 'Doce de Leite com Nozes', detalhes: 'Massa amanteigada de baunilha com doce de leite artesanal e nozes crocantes.' },
        { id: 'flav_5', titulo: 'Ninho com Nutella', detalhes: 'Massa suave de baunilha com brigadeiro cremoso de Ninho e pura Nutella.' },
      ];
    }
  }

  return availableFlavors;
}

function openCakeWizard(initialProduct = null) {
  const modal = document.getElementById('modalBoloWizard');
  if (!modal) return;

  modal.removeAttribute('hidden');
  modal.hidden = false;

  const allProducts = storage.getAllProducts() || [];
  const boloProducts = allProducts.filter((p) => p.tipoProduto === 'Bolo Inteiro' || p.tipoProduto === 'Bolo Naked');

  const CAKE_SIZE_SPECS = [
    { key: 'Mini', label: 'Bolo Mini', rendimento: 'Serve 4 a 6 fatias (~600g)', defaultPrice: 65 },
    { key: 'PP', label: 'Bolo PP', rendimento: 'Serve 6 a 8 fatias (~1kg)', defaultPrice: 90 },
    { key: 'P', label: 'Bolo P (15cm)', rendimento: 'Serve 10 a 12 fatias (~1,5kg)', defaultPrice: 120 },
    { key: 'M', label: 'Bolo M (20cm)', rendimento: 'Serve 18 a 22 fatias (~2,5kg)', defaultPrice: 170 },
    { key: 'G', label: 'Bolo G (25cm)', rendimento: 'Serve 28 a 35 fatias (~3,8kg)', defaultPrice: 240 },
    { key: 'GG', label: 'Bolo GG', rendimento: 'Serve 40 a 50 fatias (~5kg)', defaultPrice: 320 },
    { key: 'Bento Cake', label: 'Bento Cake', rendimento: 'Serve 1 a 2 pessoas (~400g)', defaultPrice: 50 },
    { key: 'Coração', label: 'Bolo Coração', rendimento: 'Serve 10 a 12 fatias (~1,5kg)', defaultPrice: 130 },
  ];

  // Determina tamanhos disponíveis
  let availableSizes = [];
  const seenSizeKeys = new Set();

  if (boloProducts.length > 0) {
    boloProducts.forEach((p) => {
      const sizeKey = p.tamanho || 'P';
      if (!seenSizeKeys.has(sizeKey)) {
        seenSizeKeys.add(sizeKey);
        const spec = CAKE_SIZE_SPECS.find((s) => s.key === sizeKey) || {
          key: sizeKey,
          label: `Bolo ${sizeKey}`,
          rendimento: p.detalhes || 'Sob encomenda artesanal',
          defaultPrice: Number(p.valor) || 120,
        };
        availableSizes.push({
          id: `size_${sizeKey}`,
          key: sizeKey,
          tamanho: spec.label,
          rendimento: spec.rendimento,
          valor: Number(p.valor) || spec.defaultPrice,
        });
      }
    });
  }

  if (availableSizes.length === 0) {
    availableSizes = [
      { id: 'size_P', key: 'P', tamanho: 'Bolo P (15cm)', rendimento: 'Serve 10 a 12 fatias (~1,5kg)', valor: 120 },
      { id: 'size_M', key: 'M', tamanho: 'Bolo M (20cm)', rendimento: 'Serve 18 a 22 fatias (~2,5kg)', valor: 170 },
      { id: 'size_G', key: 'G', tamanho: 'Bolo G (25cm)', rendimento: 'Serve 28 a 35 fatias (~3,8kg)', valor: 240 },
    ];
  }

  const sizeOrder = ['Mini', 'PP', 'P', 'M', 'G', 'GG', 'Bento Cake', 'Coração'];
  availableSizes.sort((a, b) => {
    const idxA = sizeOrder.indexOf(a.key);
    const idxB = sizeOrder.indexOf(b.key);
    return (idxA !== -1 ? idxA : 99) - (idxB !== -1 ? idxB : 99);
  });

  // Define tamanho inicial
  let defaultSize = availableSizes[0];
  if (initialProduct && initialProduct.tamanho) {
    const match = availableSizes.find(
      (s) => s.key === initialProduct.tamanho || s.tamanho.includes(initialProduct.tamanho)
    );
    if (match) defaultSize = match;
  }

  // Define estilo inicial
  let initialDecorStyle = 'Decorado';
  if (initialProduct && (initialProduct.tipoProduto === 'Bolo Naked' || initialProduct.titulo?.toLowerCase().includes('naked'))) {
    initialDecorStyle = 'Naked Cake';
  }

  // Determina sabores com base no estilo
  let availableFlavors = getFlavorsForStyle(initialDecorStyle);
  let defaultFlavor = availableFlavors[0] || null;

  if (initialProduct && initialProduct.titulo) {
    const cleanInit = initialProduct.titulo.replace(/^(Fatia|Bolo Inteiro|Bolo Naked|Naked Cake|Bolo)\s*(de\s*)?/i, '').trim().toLowerCase();
    const matchF = availableFlavors.find(
      (f) => f.titulo.toLowerCase().includes(cleanInit) || cleanInit.includes(f.titulo.toLowerCase())
    );
    if (matchF) defaultFlavor = matchF;
  }

  // Determina adicionais de decoração cadastrados (tipoProduto === 'Adicional' ou 'Decoração')
  const dbAdicionais = allProducts.filter((p) => p.tipoProduto === 'Adicional' || p.tipoProduto === 'Decoração');
  let availableAdicionais = [];
  if (dbAdicionais.length > 0) {
    availableAdicionais = dbAdicionais.map((a) => ({
      id: a.id,
      titulo: a.titulo,
      valor: Number(a.valor) || 0,
      detalhes: a.detalhes || '',
    }));
  } else {
    availableAdicionais = [
      { id: 'adc_belga', titulo: 'Confeito Granulado Belga Callebaut', valor: 10, detalhes: 'Granulado nobre de chocolate ao leite' },
      { id: 'adc_morangos', titulo: 'Morangos Frescos no Topo', valor: 15, detalhes: 'Frutas frescas selecionadas' },
      { id: 'adc_glitter', titulo: 'Glitter Comestível & Brilho Dourado', valor: 12, detalhes: 'Acabamento luminoso glamouroso' },
    ];
  }

  // Data mínima: amanhã
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const minDateStr = tomorrow.toISOString().slice(0, 10);

  // Reseta estado do Wizard
  wizardState = {
    currentStep: 1,
    availableSizes,
    availableFlavors,
    availableAdicionais,
    selectedSize: defaultSize,
    selectedFlavor: defaultFlavor,
    selectedDecorStyle: initialDecorStyle,
    selectedAdicionais: [],
    selectedDate: minDateStr,
    selectedTimeSlot: '15:00 - 17:00',
    customTime: '',
    termsAccepted: false,
    observacao: '',
  };

  // Renderiza opções nos elementos DOM do Wizard
  renderWizardSizeStep();
  renderWizardDecorStep();
  renderWizardFlavorStep();

  const dateInput = document.getElementById('wizardDateInput');
  if (dateInput) {
    dateInput.min = minDateStr;
    dateInput.value = minDateStr;
  }

  const termsCheck = document.getElementById('wizardTermsCheck');
  if (termsCheck) termsCheck.checked = false;

  const obsInput = document.getElementById('wizardObsInput');
  if (obsInput) obsInput.value = '';

  const customTimeWrap = document.getElementById('wizardCustomTimeWrap');
  if (customTimeWrap) customTimeWrap.hidden = true;

  // Atualiza botões de estilo
  const styleNaked = document.getElementById('styleCardNaked');
  const styleDecorado = document.getElementById('styleCardDecorado');
  const decorExtrasWrap = document.getElementById('wizardDecorExtrasWrap');

  if (styleNaked && styleDecorado) {
    if (initialDecorStyle === 'Naked Cake') {
      styleNaked.classList.add('active');
      styleDecorado.classList.remove('active');
      if (decorExtrasWrap) decorExtrasWrap.style.display = 'none';
    } else {
      styleDecorado.classList.add('active');
      styleNaked.classList.remove('active');
      if (decorExtrasWrap) decorExtrasWrap.style.display = 'flex';
    }
  }

  goToWizardStep(1);
  modal.classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeCakeWizard() {
  const modal = document.getElementById('modalBoloWizard');
  if (modal) {
    modal.classList.remove('open');
    document.body.style.overflow = '';
  }
}

function renderWizardSizeStep() {
  const container = document.getElementById('wizardSizesGrid') || document.getElementById('wizardSizeGrid');
  if (!container) return;
  container.innerHTML = '';

  wizardState.availableSizes.forEach((s) => {
    const isSelected = wizardState.selectedSize && wizardState.selectedSize.id === s.id;
    const card = document.createElement('label');
    card.className = `wizard-size-card${isSelected ? ' active' : ''}`;

    card.innerHTML = `
      <input type="radio" name="wizardSizeRadio" value="${s.id}" ${isSelected ? 'checked' : ''}>
      <div class="size-card-info">
        <span class="size-card-name">${escapeHtml(s.tamanho)}</span>
        <span class="size-card-serves">${escapeHtml(s.rendimento)}</span>
      </div>
      <div class="size-card-right">
        <span class="size-card-price">${menuService.formatarMoeda(s.valor)}</span>
        <div class="card-radio-indicator" aria-hidden="true"></div>
      </div>
    `;

    card.addEventListener('click', () => {
      wizardState.selectedSize = s;
      container.querySelectorAll('.wizard-size-card').forEach((c) => c.classList.remove('active'));
      card.classList.add('active');
      updateWizardLivePrice();
    });

    container.appendChild(card);
  });
}

function renderWizardFlavorStep() {
  const container = document.getElementById('wizardFlavorsList') || document.getElementById('wizardFlavorGrid');
  const stepDesc = document.getElementById('wizardFlavorStepDesc');
  if (!container) return;
  container.innerHTML = '';

  if (stepDesc) {
    stepDesc.textContent = wizardState.selectedDecorStyle === 'Naked Cake'
      ? 'Sabores especiais disponíveis para o Naked Cake (com acabamento rústico):'
      : 'Sabores nobres com massa artesanal e recheios generosos:';
  }

  wizardState.availableFlavors.forEach((f) => {
    const isSelected = wizardState.selectedFlavor && wizardState.selectedFlavor.id === f.id;
    const card = document.createElement('label');
    card.className = `wizard-flavor-card${isSelected ? ' active' : ''}`;

    card.innerHTML = `
      <input type="radio" name="wizardFlavorRadio" value="${f.id}" ${isSelected ? 'checked' : ''}>
      <div class="flavor-card-content">
        <span class="flavor-card-name">${escapeHtml(f.titulo)}</span>
        ${f.detalhes ? `<p class="flavor-card-desc">${escapeHtml(f.detalhes)}</p>` : ''}
      </div>
      <div class="card-radio-indicator" aria-hidden="true"></div>
    `;

    card.addEventListener('click', () => {
      wizardState.selectedFlavor = f;
      container.querySelectorAll('.wizard-flavor-card').forEach((c) => c.classList.remove('active'));
      card.classList.add('active');
    });

    container.appendChild(card);
  });
}

function renderWizardDecorStep() {
  const container = document.getElementById('wizardDecorList');
  if (!container) return;
  container.innerHTML = '';

  wizardState.availableAdicionais.forEach((a) => {
    const isChecked = wizardState.selectedAdicionais.some((item) => item.id === a.id);
    const card = document.createElement('label');
    card.className = `wizard-decor-card${isChecked ? ' active' : ''}`;
    card.innerHTML = `
      <div class="decor-card-info">
        <input type="checkbox" value="${a.id}" ${isChecked ? 'checked' : ''}>
        <div class="decor-card-text">
          <span class="decor-card-name">${escapeHtml(a.titulo)}</span>
          ${a.detalhes ? `<p class="decor-card-desc">${escapeHtml(a.detalhes)}</p>` : ''}
        </div>
      </div>
      <span class="decor-card-price">+${menuService.formatarMoeda(a.valor)}</span>
    `;

    const checkInput = card.querySelector('input[type="checkbox"]');
    checkInput.addEventListener('change', (e) => {
      if (e.target.checked) {
        card.classList.add('active');
        if (!wizardState.selectedAdicionais.some((item) => item.id === a.id)) {
          wizardState.selectedAdicionais.push(a);
        }
      } else {
        card.classList.remove('active');
        wizardState.selectedAdicionais = wizardState.selectedAdicionais.filter((item) => item.id !== a.id);
      }
      updateWizardLivePrice();
    });

    container.appendChild(card);
  });
}

function setupWizardQuickDates() {
  const dateInput = document.getElementById('wizardDateInput');
  const quickContainer = document.getElementById('wizardQuickDates');
  if (!quickContainer || !dateInput) return;

  quickContainer.querySelectorAll('.btn-quick-date').forEach((btn) => {
    btn.onclick = () => {
      const now = new Date();
      let target = new Date();

      const days = btn.getAttribute('data-days');
      const type = btn.getAttribute('data-type');

      if (days) {
        target.setDate(now.getDate() + Number(days));
      } else if (type === 'saturday') {
        const dayOfWeek = now.getDay();
        const dist = (6 - dayOfWeek + 7) % 7 || 7;
        target.setDate(now.getDate() + dist);
      } else if (type === 'sunday') {
        const dayOfWeek = now.getDay();
        const dist = (7 - dayOfWeek + 7) % 7 || 7;
        target.setDate(now.getDate() + dist);
      }

      const iso = target.toISOString().slice(0, 10);
      dateInput.value = iso;
      wizardState.selectedDate = iso;
    };
  });
}

function updateWizardLivePrice() {
  const basePrice = wizardState.selectedSize ? Number(wizardState.selectedSize.valor) || 0 : 0;
  const extrasPrice = (wizardState.selectedDecorStyle === 'Decorado' ? wizardState.selectedAdicionais : [])
    .reduce((sum, a) => sum + (Number(a.valor) || 0), 0);
  const total = basePrice + extrasPrice;

  const priceEl = document.getElementById('wizardLivePrice');
  if (priceEl) priceEl.textContent = menuService.formatarMoeda(total);

  const summaryTotalEl = document.getElementById('summaryTotalPrice');
  if (summaryTotalEl) summaryTotalEl.textContent = menuService.formatarMoeda(total);
}

function updateWizardSummary() {
  const sizeVal = document.getElementById('summarySizeVal');
  const flavorVal = document.getElementById('summaryFlavorVal');
  const decorVal = document.getElementById('summaryDecorVal');
  const adicionaisRow = document.getElementById('summaryAdicionaisRow');
  const adicionaisVal = document.getElementById('summaryAdicionaisVal');
  const schedVal = document.getElementById('summaryScheduleVal');

  if (sizeVal && wizardState.selectedSize) {
    sizeVal.textContent = `${wizardState.selectedSize.tamanho} (${wizardState.selectedSize.rendimento})`;
  }

  if (flavorVal && wizardState.selectedFlavor) {
    flavorVal.textContent = wizardState.selectedFlavor.titulo;
  }

  if (decorVal) {
    decorVal.textContent = wizardState.selectedDecorStyle === 'Naked Cake' ? 'Naked Cake (Rústico)' : 'Bolo Decorado (Chantininho)';
  }

  if (adicionaisRow && adicionaisVal) {
    if (wizardState.selectedDecorStyle === 'Decorado' && wizardState.selectedAdicionais.length > 0) {
      adicionaisRow.hidden = false;
      adicionaisRow.removeAttribute('hidden');
      adicionaisVal.textContent = wizardState.selectedAdicionais.map((a) => `${a.titulo} (+${menuService.formatarMoeda(a.valor)})`).join(', ');
    } else {
      adicionaisRow.hidden = true;
      adicionaisRow.setAttribute('hidden', '');
    }
  }

  if (schedVal) {
    const formattedDate = formatDateBr(wizardState.selectedDate);
    const timeSlot = wizardState.selectedTimeSlot === 'outro' ? wizardState.customTime : wizardState.selectedTimeSlot;
    schedVal.textContent = `${formattedDate || 'Data a definir'}${timeSlot ? ` às ${timeSlot}` : ''}`;
  }

  updateWizardLivePrice();
}

function goToWizardStep(stepNumber) {
  if (stepNumber < 1) stepNumber = 1;
  if (stepNumber > 7) stepNumber = 7;

  wizardState.currentStep = stepNumber;

  // Atualiza barra de progresso
  const progressFill = document.getElementById('wizardProgressFill');
  if (progressFill) {
    const pct = (stepNumber / 7) * 100;
    progressFill.style.width = `${pct}%`;
  }

  // Atualiza stepper dots
  const dots = document.querySelectorAll('.wizard-steps-indicator .step-dot');
  dots.forEach((dot) => {
    const dotStep = Number(dot.getAttribute('data-step'));
    dot.classList.remove('active', 'completed');
    if (dotStep < stepNumber) {
      dot.classList.add('completed');
      dot.textContent = '✓';
    } else if (dotStep === stepNumber) {
      dot.classList.add('active');
      dot.textContent = dotStep;
    } else {
      dot.textContent = dotStep;
    }

    // Permite navegar clicando nas etapas
    dot.onclick = () => {
      if (dotStep < stepNumber) {
        goToWizardStep(dotStep);
      } else if (dotStep === stepNumber + 1) {
        handleWizardNext();
      }
    };
  });

  // Alterna classes nos passos
  for (let i = 1; i <= 7; i++) {
    const stepEl = document.getElementById(`wizardStep${i}`);
    if (stepEl) {
      if (i === stepNumber) {
        stepEl.classList.add('active');
      } else {
        stepEl.classList.remove('active');
      }
    }
  }

  // Atualiza botões
  const btnPrev = document.getElementById('btnWizardPrev');
  const btnNext = document.getElementById('btnWizardNext');

  if (btnPrev) {
    btnPrev.disabled = stepNumber === 1;
  }

  if (btnNext) {
    if (stepNumber === 7) {
      btnNext.innerHTML = `<span>Adicionar à Sacola 🛍️</span>`;
    } else {
      btnNext.innerHTML = `<span>Avançar →</span>`;
    }
  }

  if (stepNumber === 4) {
    setupWizardQuickDates();
  }

  if (stepNumber === 7) {
    updateWizardSummary();
  }

  // Scroll to top do modal
  const body = document.querySelector('.wizard-body');
  if (body) body.scrollTop = 0;
}

function handleWizardNext() {
  const current = wizardState.currentStep;

  if (current === 1) {
    if (!wizardState.selectedSize) {
      showCardapioToast('Por favor, selecione o tamanho do bolo.', 'warn');
      return;
    }
    goToWizardStep(2);
    return;
  }

  if (current === 2) {
    if (!wizardState.selectedDecorStyle) {
      showCardapioToast('Por favor, selecione o estilo do bolo.', 'warn');
      return;
    }
    // Garante que os sabores da Etapa 3 estão atualizados para o estilo selecionado
    wizardState.availableFlavors = getFlavorsForStyle(wizardState.selectedDecorStyle);
    if (!wizardState.selectedFlavor || !wizardState.availableFlavors.some((f) => f.id === wizardState.selectedFlavor.id)) {
      wizardState.selectedFlavor = wizardState.availableFlavors[0] || null;
    }
    renderWizardFlavorStep();
    goToWizardStep(3);
    return;
  }

  if (current === 3) {
    if (!wizardState.selectedFlavor) {
      showCardapioToast('Por favor, selecione o sabor do bolo.', 'warn');
      return;
    }
    goToWizardStep(4);
    return;
  }

  if (current === 4) {
    const dateInput = document.getElementById('wizardDateInput');
    const dateVal = dateInput?.value || '';
    if (!dateVal) {
      showCardapioToast('Por favor, selecione a data desejada.', 'warn');
      dateInput?.focus();
      return;
    }
    wizardState.selectedDate = dateVal;
    goToWizardStep(5);
    return;
  }

  if (current === 5) {
    if (wizardState.selectedTimeSlot === 'outro') {
      const customTimeInput = document.getElementById('wizardCustomTimeInput');
      const customVal = customTimeInput?.value || '';
      if (!customVal) {
        showCardapioToast('Por favor, informe o horário desejado.', 'warn');
        customTimeInput?.focus();
        return;
      }
      wizardState.customTime = customVal;
    }
    goToWizardStep(6);
    return;
  }

  if (current === 6) {
    const termsCheck = document.getElementById('wizardTermsCheck');
    if (!termsCheck || !termsCheck.checked) {
      showCardapioToast('Você precisa marcar a caixa concordando com as regras para continuar.', 'warn', 4000);
      termsCheck?.focus();
      return;
    }
    wizardState.termsAccepted = true;
    goToWizardStep(7);
    return;
  }

  if (current === 7) {
    // Finalização e adição ao carrinho
    const obsInput = document.getElementById('wizardObsInput');
    wizardState.observacao = obsInput ? obsInput.value.trim() : '';

    const basePrice = wizardState.selectedSize ? Number(wizardState.selectedSize.valor) || 0 : 0;
    const extrasPrice = (wizardState.selectedDecorStyle === 'Decorado' ? wizardState.selectedAdicionais : [])
      .reduce((sum, a) => sum + (Number(a.valor) || 0), 0);
    const totalUnit = basePrice + extrasPrice;

    const tipoProdutoFinal = wizardState.selectedDecorStyle === 'Naked Cake' ? 'Bolo Naked' : 'Bolo Inteiro';
    const tituloPrefixo = wizardState.selectedDecorStyle === 'Naked Cake' ? 'Naked Cake' : 'Bolo';
    const cleanFlavor = wizardState.selectedFlavor ? wizardState.selectedFlavor.titulo : '';
    const sizeKey = wizardState.selectedSize ? (wizardState.selectedSize.key || wizardState.selectedSize.tamanho) : 'P';

    const customCakeItem = {
      id: `bolo_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      produtoId: '',
      tipoProduto: tipoProdutoFinal,
      titulo: `${tituloPrefixo} ${cleanFlavor} (${sizeKey})`,
      tamanho: sizeKey,
      sabor: cleanFlavor,
      valorBase: basePrice,
      estiloDecoracao: wizardState.selectedDecorStyle,
      adicionais: wizardState.selectedDecorStyle === 'Decorado' ? [...wizardState.selectedAdicionais] : [],
      dataEntrega: wizardState.selectedDate,
      horarioEntrega: wizardState.selectedTimeSlot === 'outro' ? wizardState.customTime : wizardState.selectedTimeSlot,
      observacao: wizardState.observacao,
      termosAceitos: wizardState.termsAccepted,
      quantidade: 1,
      valor: totalUnit,
    };

    cart.push(customCakeItem);
    updateCartUi();
    renderProducts();
    closeCakeWizard();

    showCardapioToast('Bolo personalizado adicionado à sua sacola! 🎂', 'success', 3500);
    bindItemModifiersModalEvents();
  openCartModal();
  }
}

function handleWizardPrev() {
  if (wizardState.currentStep > 1) {
    goToWizardStep(wizardState.currentStep - 1);
  }
}

function setupCakeWizardEvents() {
  // Fechar
  document.getElementById('btnWizardClose')?.addEventListener('click', closeCakeWizard);
  document.getElementById('wizardBackdrop')?.addEventListener('click', closeCakeWizard);

  // Navegação
  document.getElementById('btnWizardPrev')?.addEventListener('click', handleWizardPrev);
  document.getElementById('btnWizardNext')?.addEventListener('click', handleWizardNext);

  // Estilo de Decoração (Naked vs Decorado)
  const styleNaked = document.getElementById('styleCardNaked');
  const styleDecorado = document.getElementById('styleCardDecorado');
  const decorExtrasWrap = document.getElementById('wizardDecorExtrasWrap');

  if (styleNaked && styleDecorado) {
    styleNaked.addEventListener('click', () => {
      styleNaked.classList.add('active');
      styleDecorado.classList.remove('active');
      wizardState.selectedDecorStyle = 'Naked Cake';
      if (decorExtrasWrap) {
        decorExtrasWrap.style.display = 'none';
      }
      wizardState.availableFlavors = getFlavorsForStyle('Naked Cake');
      if (!wizardState.selectedFlavor || !wizardState.availableFlavors.some((f) => f.id === wizardState.selectedFlavor.id)) {
        wizardState.selectedFlavor = wizardState.availableFlavors[0] || null;
      }
      renderWizardFlavorStep();
      updateWizardLivePrice();
    });

    styleDecorado.addEventListener('click', () => {
      styleDecorado.classList.add('active');
      styleNaked.classList.remove('active');
      wizardState.selectedDecorStyle = 'Decorado';
      if (decorExtrasWrap) {
        decorExtrasWrap.style.display = 'flex';
      }
      wizardState.availableFlavors = getFlavorsForStyle('Decorado');
      if (!wizardState.selectedFlavor || !wizardState.availableFlavors.some((f) => f.id === wizardState.selectedFlavor.id)) {
        wizardState.selectedFlavor = wizardState.availableFlavors[0] || null;
      }
      renderWizardFlavorStep();
      updateWizardLivePrice();
    });
  }

  // Horários
  const timeCards = document.querySelectorAll('.wizard-time-card');
  const customTimeWrap = document.getElementById('wizardCustomTimeWrap');

  timeCards.forEach((card) => {
    card.addEventListener('click', () => {
      timeCards.forEach((c) => c.classList.remove('active'));
      card.classList.add('active');
      const input = card.querySelector('input[type="radio"]');
      if (input) {
        input.checked = true;
        wizardState.selectedTimeSlot = input.value;
        if (input.value === 'outro') {
          if (customTimeWrap) customTimeWrap.hidden = false;
        } else {
          if (customTimeWrap) customTimeWrap.hidden = true;
        }
      }
    });
  });
}

/* ---------- Atualização da Interface do Carrinho ---------- */
function updateCartUi() {
  persistCart(cart);
  const totais = menuService.calcularTotaisCarrinho(cart);

  // Barra Flutuante
  const floatingBar = document.getElementById('floatingCartBar');
  const countBadge = document.getElementById('cartCountBadge');
  const totalAmount = document.getElementById('cartTotalAmount');

  if (floatingBar) {
    if (totais.totalItens > 0) {
      floatingBar.hidden = false;
      if (countBadge) countBadge.textContent = totais.totalItens;
      if (totalAmount) totalAmount.textContent = menuService.formatarMoeda(totais.totalValor);
    } else {
      floatingBar.hidden = true;
    }
  }

  // Gaveta / Modal do Carrinho
  const modalTotal = document.getElementById('modalCartTotal');
  if (modalTotal) modalTotal.textContent = menuService.formatarMoeda(totais.totalValor);

  renderCartDrawerItems();
}

function renderCartDrawerItems() {
  const container = document.getElementById('cartItemsContainer');
  const emptyEl = document.getElementById('cartDrawerEmpty');
  const formSection = document.getElementById('cartFormSection');
  const btnSubmit = document.getElementById('btnSubmitWhatsapp');
  if (!container) return;

  if (cart.length === 0) {
    container.innerHTML = '';
    if (emptyEl) emptyEl.hidden = false;
    if (formSection) formSection.style.display = 'none';
    if (btnSubmit) btnSubmit.disabled = true;
    return;
  }

  if (emptyEl) emptyEl.hidden = true;
  if (formSection) formSection.style.display = 'block';
  if (btnSubmit) btnSubmit.disabled = false;
  container.innerHTML = '';

  const allProducts = storage.getAllProducts() || [];

  cart.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'cart-item-row';

    const prod = allProducts.find((p) => p.id === item.id) || item;
    const saldoEstoque = prod.estoqueDisponivel !== undefined ? prod.estoqueDisponivel : estoque.disponivel(prod);
    const disp = menuService.verificarDisponibilidadeCardapio(prod, saldoEstoque);

    const itemTotal = (Number(item.quantidade) || 1) * (Number(item.valor) || 0);
    let desc = item.tamanho ? `${item.tipoProduto} (${item.tamanho})` : item.tipoProduto;
    const itemModsText = formatItemModifiers(item);
    if ((item.tipoProduto === 'Bolo Inteiro' || item.tipoProduto === 'Bolo Naked') && (item.estiloDecoracao || item.dataEntrega)) {
      const parts = [];
      if (item.estiloDecoracao) parts.push(item.estiloDecoracao);
      if (item.adicionais && item.adicionais.length > 0) {
        parts.push(`+ ${item.adicionais.map((a) => a.titulo).join(', ')}`);
      }
      if (item.dataEntrega) {
        const formattedDate = formatDateBr(item.dataEntrega);
        parts.push(`📅 ${formattedDate}${item.horarioEntrega ? ` às ${item.horarioEntrega}` : ''}`);
      }
      desc = parts.join(' • ');
    } else if (itemModsText) {
      desc = `${desc} • ${itemModsText}`;
    }

    row.innerHTML = `
      <div class="cart-item-info">
        <h4 class="cart-item-name">${escapeHtml(item.titulo)}</h4>
        <p class="cart-item-desc">${escapeHtml(desc)} • <span class="status-badge ${disp.statusClass}" style="font-size:0.68rem;">${escapeHtml(disp.statusTexto)}</span></p>
      </div>
      <div class="cart-item-controls">
        <div class="menu-qty-control">
          <button type="button" class="btn-qty btn-drawer-minus" data-id="${item.id}" aria-label="Diminuir">－</button>
          <span class="qty-val">${item.quantidade}</span>
          <button type="button" class="btn-qty btn-drawer-plus" data-id="${item.id}" aria-label="Aumentar" ${item.quantidade >= disp.estoqueMax ? 'disabled title="Limite máximo disponível"' : ''}>＋</button>
        </div>
        <span class="cart-item-price">${menuService.formatarMoeda(itemTotal)}</span>
      </div>
    `;

    row.querySelector('.btn-drawer-minus')?.addEventListener('click', () => {
      cart = menuService.alterarQuantidadeCarrinho(cart, item.id, item.quantidade - 1, disp.estoqueMax);
      updateCartUi();
      renderProducts();
    });

    row.querySelector('.btn-drawer-plus:not(:disabled)')?.addEventListener('click', () => {
      cart = menuService.alterarQuantidadeCarrinho(cart, item.id, item.quantidade + 1, disp.estoqueMax);
      updateCartUi();
      renderProducts();
    });

    container.appendChild(row);
  });
}

/* ---------- Modal de Personalização de Item (Hamburgueria / Delivery) ---------- */
let currentModProduct = null;
let currentModMaxStock = 99;
let currentModState = { pontoCarne: '', remocoes: [], adicionais: [], observacaoItem: '', quantidade: 1 };

function closeItemModifiersModal() {
  const modal = document.getElementById('itemModifiersModal');
  if (!modal) return;
  modal.hidden = true;
  modal.setAttribute('aria-hidden', 'true');
  modal.classList.remove('open');
  document.body.style.overflow = '';
  currentModProduct = null;
}

function updateItemModifiersModalTotal() {
  if (!currentModProduct) return;
  const base = Number(currentModProduct.valor) || 0;
  const addons = orderModule.itemAddonsUnitTotal(currentModState);
  const total = (base + addons) * (Number(currentModState.quantidade) || 1);
  const btn = document.getElementById('btnConfirmItemModifiers');
  if (btn) {
    btn.textContent = `Adicionar à Sacola · ${menuService.formatarMoeda(total)}`;
  }
  const qtyEl = document.getElementById('itemModQtyVal');
  if (qtyEl) qtyEl.textContent = String(currentModState.quantidade);
}

function openItemModifiersModal(prod, maxStock = 99) {
  const modal = document.getElementById('itemModifiersModal');
  const body = document.getElementById('itemModifiersBody');
  const titleEl = document.getElementById('itemModifiersTitle');
  const subEl = document.getElementById('itemModifiersSub');
  if (!modal || !body) {
    cart = menuService.adicionarItemCarrinho(cart, prod, 1, maxStock);
    updateCartUi();
    renderProducts();
    return;
  }

  const brand = storage.getBrandSettings();
  bindItemModifiersModalEvents();
  const caps = brandConfig.getBrandCapabilities(brand);
  const supportsDoneness = brandConfig.categorySupportsMeatDoneness(brand, prod.tipoProduto);

  currentModProduct = prod;
  currentModMaxStock = maxStock || 99;
  currentModState = {
    pontoCarne: supportsDoneness && caps.donenessOptions.includes('Ao ponto') ? 'Ao ponto' : '',
    remocoes: [],
    adicionais: [],
    observacaoItem: '',
    quantidade: 1,
  };

  if (titleEl) titleEl.textContent = prod.titulo;
  if (subEl) subEl.textContent = `${prod.detalhes || prod.tipoProduto} · Base: ${menuService.formatarMoeda(prod.valor)}`;

  body.innerHTML = '';

  if (prod.imagemUrl) {
    const hero = document.createElement('div');
    hero.className = 'menu-mod-hero';
    hero.innerHTML = `<img src="${escapeHtml(prod.imagemUrl)}" alt="${escapeHtml(prod.titulo)}">`;
    body.appendChild(hero);
  }

  // 1. Ponto da carne
  if (supportsDoneness && caps.donenessOptions.length > 0) {
    const sec = document.createElement('div');
    sec.className = 'menu-mod-section';
    sec.innerHTML = `<h4 class="menu-mod-heading">Ponto da carne</h4><div class="menu-mod-pills"></div>`;
    const pills = sec.querySelector('.menu-mod-pills');
    caps.donenessOptions.forEach((opt) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'menu-mod-pill' + (currentModState.pontoCarne === opt ? ' active' : '');
      b.textContent = opt;
      b.addEventListener('click', () => {
        currentModState.pontoCarne = currentModState.pontoCarne === opt ? '' : opt;
        pills.querySelectorAll('.menu-mod-pill').forEach((el) => {
          el.classList.toggle('active', el.textContent === currentModState.pontoCarne);
        });
      });
      pills.appendChild(b);
    });
    body.appendChild(sec);
  }

  // 2. Adicionais pagos do catálogo
  const addons = (storage.getAllProducts() || []).filter(
    (item) => String(item.tipoProduto || '').toLowerCase() === 'adicional'
  );
  if (caps.itemAddons && addons.length > 0) {
    const sec = document.createElement('div');
    sec.className = 'menu-mod-section';
    sec.innerHTML = `<h4 class="menu-mod-heading">Turbinar com adicionais</h4><div class="menu-mod-addons"></div>`;
    const list = sec.querySelector('.menu-mod-addons');
    addons.forEach((ap) => {
      const label = document.createElement('label');
      label.className = 'menu-mod-addon-row';
      label.innerHTML = `
        <input type="checkbox" value="${escapeHtml(ap.id)}">
        <span class="menu-mod-addon-name">${escapeHtml(ap.titulo)}</span>
        <span class="menu-mod-addon-price">+ ${menuService.formatarMoeda(ap.valor)}</span>
      `;
      const cb = label.querySelector('input');
      cb.addEventListener('change', () => {
        if (cb.checked) {
          currentModState.adicionais.push({ produtoId: ap.id, titulo: ap.titulo, valor: Number(ap.valor) || 0 });
        } else {
          currentModState.adicionais = currentModState.adicionais.filter((a) => a.produtoId !== ap.id);
        }
        updateItemModifiersModalTotal();
      });
      list.appendChild(label);
    });
    body.appendChild(sec);
  }

  // 3. Retirar ingredientes
  if (caps.itemRemovals && caps.quickRemovalTags.length > 0) {
    const sec = document.createElement('div');
    sec.className = 'menu-mod-section';
    sec.innerHTML = `<h4 class="menu-mod-heading">Retirar ingredientes</h4><div class="menu-mod-pills"></div>`;
    const pills = sec.querySelector('.menu-mod-pills');
    caps.quickRemovalTags.forEach((tag) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'menu-mod-pill menu-mod-pill--removal';
      b.textContent = tag;
      b.addEventListener('click', () => {
        if (currentModState.remocoes.includes(tag)) {
          currentModState.remocoes = currentModState.remocoes.filter((r) => r !== tag);
        } else {
          currentModState.remocoes.push(tag);
        }
        b.classList.toggle('active', currentModState.remocoes.includes(tag));
      });
      pills.appendChild(b);
    });
    body.appendChild(sec);
  }

  // 4. Observação
  const obsSec = document.createElement('div');
  obsSec.className = 'menu-mod-section';
  obsSec.innerHTML = `
    <h4 class="menu-mod-heading">Alguma observação?</h4>
    <input type="text" id="itemModObsInput" class="menu-mod-input" placeholder="Ex.: molho à parte, bem quentinho...">
  `;
  obsSec.querySelector('#itemModObsInput').addEventListener('input', (e) => {
    currentModState.observacaoItem = e.target.value.trim();
  });
  body.appendChild(obsSec);

  updateItemModifiersModalTotal();

  modal.hidden = false;
  modal.removeAttribute('hidden');
  modal.setAttribute('aria-hidden', 'false');
  modal.classList.add('open');
  document.body.style.overflow = 'hidden';
}

function bindItemModifiersModalEvents() {
  const modal = document.getElementById('itemModifiersModal');
  if (!modal || modal.dataset.bound === '1') return;
  modal.dataset.bound = '1';

  document.getElementById('itemModifiersBackdrop')?.addEventListener('click', closeItemModifiersModal);
  document.getElementById('btnCloseItemModifiers')?.addEventListener('click', closeItemModifiersModal);
  document.getElementById('itemModQtyMinus')?.addEventListener('click', () => {
    currentModState.quantidade = Math.max(1, currentModState.quantidade - 1);
    updateItemModifiersModalTotal();
  });
  document.getElementById('itemModQtyPlus')?.addEventListener('click', () => {
    currentModState.quantidade = Math.min(currentModMaxStock, currentModState.quantidade + 1);
    updateItemModifiersModalTotal();
  });
  document.getElementById('btnConfirmItemModifiers')?.addEventListener('click', () => {
    if (!currentModProduct) return;
    const base = Number(currentModProduct.valor) || 0;
    const addonsVal = orderModule.itemAddonsUnitTotal(currentModState);
    const hasMods = Boolean(
      currentModState.pontoCarne ||
      currentModState.remocoes.length > 0 ||
      currentModState.adicionais.length > 0 ||
      currentModState.observacaoItem
    );

    if (!hasMods) {
      cart = menuService.adicionarItemCarrinho(cart, currentModProduct, currentModState.quantidade, currentModMaxStock);
    } else {
      cart.push({
        id: `mod_${currentModProduct.id}_${Date.now()}`,
        produtoId: currentModProduct.id,
        titulo: currentModProduct.titulo,
        tipoProduto: currentModProduct.tipoProduto,
        tamanho: currentModProduct.tamanho || '',
        valorBase: base,
        valor: Math.round((base + addonsVal) * 100) / 100,
        quantidade: currentModState.quantidade,
        pontoCarne: currentModState.pontoCarne,
        remocoes: [...currentModState.remocoes],
        adicionais: currentModState.adicionais.map((a) => ({ ...a })),
        observacaoItem: currentModState.observacaoItem,
      });
    }

    closeItemModifiersModal();
    updateCartUi();
    renderProducts();
    showCardapioToast(`${currentModProduct.titulo} adicionado à sacola!`, 'success');
  });
}

/* ---------- Controle do Modal de Sacola ---------- */
function openCartModal() {
  const modal = document.getElementById('cartModal');
  if (modal) {
    updateAuthUi();
    const addressWrap = document.getElementById('fieldAddressWrap');
    if (addressWrap) {
      addressWrap.hidden = currentDeliveryType !== 'Entrega';
    }
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
  }
}

function closeCartModal() {
  const modal = document.getElementById('cartModal');
  if (modal) {
    modal.classList.remove('open');
    document.body.style.overflow = '';
  }
}

/* ---------- Envio do Pedido via WhatsApp ---------- */
async function handleCheckout() {
  if (isStorePaused()) {
    const b = storage.getBrandSettings();
    const pauseMsg = (b.identidade && b.identidade.mensagemPausa) || 'No momento estamos pausados para novos pedidos.';
    showCardapioToast(pauseMsg, 'warn', 4500);
    return;
  }
  const nome = document.getElementById('clientName')?.value || '';
  const whatsapp = document.getElementById('clientPhone')?.value || '';
  const enderecoObj = currentDeliveryType === 'Entrega' ? getStructuredAddress('client') : null;
  const endereco = enderecoObj ? menuService.montarEnderecoCompleto(enderecoObj) : '';
  const dataDesejada = document.getElementById('deliveryDate')?.value || '';
  const periodo = document.getElementById('deliveryPeriod')?.value || '';
  const pagamento = document.getElementById('paymentMethod')?.value || 'PIX';
  const observacoes = document.getElementById('orderNotes')?.value || '';

  const dadosCliente = {
    nome,
    whatsapp,
    tipoEntrega: currentDeliveryType,
    endereco: enderecoObj || endereco,
    dataDesejada,
    periodo,
    pagamento,
    observacoes,
  };

  const validacao = menuService.validarCheckout(dadosCliente, cart);
  if (!validacao.valid) {
    const primeiroErro = Object.values(validacao.errors)[0];
    showCardapioToast(primeiroErro, 'warn');
    return;
  }

  const totais = menuService.calcularTotaisCarrinho(cart);
  const brandCfg = storage.getBrandSettings();
  const brandNome = (brandCfg.identidade && brandCfg.identidade.nome) || 'Punk Bolos';
  const msg = menuService.gerarMensagemPedidoWhatsapp(
    { ...dadosCliente, endereco },
    cart,
    totais.totalValor,
    brandNome,
    { segmento: brandConfig.getBrandSegment(brandCfg) }
  );

  // Grava o pedido no banco/storage interno como "Pendente"
  try {
    const orders = storage.getAll();
    const numero = orderModule.nextOrderNumber(orders);
    const orderItems = [];
    const cakeNotes = [];

    cart.forEach((c) => {
      if (c.id && String(c.id).startsWith('bolo_custom_')) {
        // Item principal: Bolo
        const boloItem = {
          produtoId: c.produtoId || '',
          tipoProduto: c.tipoProduto || 'Bolo Inteiro',
          sabor: c.sabor || c.titulo,
          tamanho: c.tamanho || '',
          quantidade: c.quantidade || 1,
          valorUnitario: c.valorBase || c.valor,
        };
        const ensuredBolo = product.ensureProduct(boloItem);
        if (ensuredBolo) {
          boloItem.produtoId = ensuredBolo.id;
          boloItem.sabor = ensuredBolo.titulo;
        }
        orderItems.push(boloItem);

        // Adicionais e Decorações como itens individuais
        if (Array.isArray(c.adicionais) && c.adicionais.length > 0) {
          c.adicionais.forEach((ad) => {
            const adcItem = {
              produtoId: ad.id || '',
              tipoProduto: ad.tipoProduto || 'Adicional',
              sabor: ad.titulo || ad.sabor || 'Adicional',
              tamanho: '',
              quantidade: c.quantidade || 1,
              valorUnitario: Number(ad.valor) || 0,
            };
            const ensuredAdc = product.ensureProduct(adcItem);
            if (ensuredAdc) {
              adcItem.produtoId = ensuredAdc.id;
              adcItem.sabor = ensuredAdc.titulo;
            }
            orderItems.push(adcItem);
          });
        }

        // Detalhes da montagem para as observações
        const extrasStr = (c.adicionais && c.adicionais.length > 0)
          ? c.adicionais.map((a) => a.titulo).join(', ')
          : 'Sem adicionais';
        let detail = `[Bolo: ${c.sabor || c.titulo} (${c.tamanho || 'P'}) | Estilo: ${c.estiloDecoracao || 'Padrão'} | Adicionais: ${extrasStr}`;
        if (c.dataEntrega) detail += ` | Data: ${formatDateBr(c.dataEntrega)}`;
        if (c.horarioEntrega) detail += ` ${c.horarioEntrega}`;
        if (c.observacao) detail += ` | Obs: ${c.observacao}`;
        detail += `]`;
        cakeNotes.push(detail);
      } else {
        const standardItem = {
          produtoId: c.produtoId || c.id || '',
          tipoProduto: c.tipoProduto,
          sabor: c.titulo,
          tamanho: c.tamanho || '',
          quantidade: c.quantidade,
          valorUnitario: c.valorBase != null ? Number(c.valorBase) : Number(c.valor) || 0,
        };
        if (c.pontoCarne) standardItem.pontoCarne = c.pontoCarne;
        if (Array.isArray(c.remocoes) && c.remocoes.length > 0) standardItem.remocoes = [...c.remocoes];
        if (Array.isArray(c.adicionais) && c.adicionais.length > 0) standardItem.adicionais = c.adicionais.map((a) => ({ ...a }));
        if (c.observacaoItem) standardItem.observacaoItem = c.observacaoItem;
        const ensured = product.ensureProduct(standardItem);
        if (ensured) {
          standardItem.produtoId = ensured.id;
        }
        orderItems.push(standardItem);
      }
    });

    const obsArray = [];
    if (observacoes && observacoes.trim()) obsArray.push(observacoes.trim());
    if (cakeNotes.length > 0) obsArray.push(cakeNotes.join('\n'));
    const finalObs = obsArray.join('\n\n');

    const totalQty = orderItems.reduce((acc, it) => acc + (Number(it.quantidade) || 0), 0);
    const totalVal = orderItems.reduce((acc, it) => acc + (Number(it.quantidade) || 0) * orderModule.itemEffectiveUnitPrice(it), 0);

    const novoPedido = {
      id: `ped_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      numero,
      data: dataDesejada || new Date().toISOString().slice(0, 10),
      cliente: nome.trim(),
      contato: whatsapp.trim(),
      itens: orderItems,
      valorTotal: totalVal || totais.totalValor,
      quantidadeTotal: totalQty || totais.totalItens,
      status: 'Pendente',
      pagamento,
      entrega: currentDeliveryType === 'Entrega' ? `Entrega (${endereco.trim()})` : 'Retirada',
      observacoes: finalObs,
      consomeEstoque: true,
    };

    // Envia o pedido via backend Fastify (/api/v1/public/orders) para validar loja aberta,
    // preços autoritativos do catálogo e estoque no servidor (com fallback direto ao Supabase)
    if (supabase.isConfigured()) {
      try {
        const apiRes = await apiClient.createPublicOrder(novoPedido);
        if (apiRes && (apiRes.numero || (apiRes.order && apiRes.order.numero))) {
          novoPedido.numero = Number(apiRes.numero || apiRes.order.numero);
          novoPedido.id = (apiRes.order && apiRes.order.id) || novoPedido.id;
          if (apiRes.valorTotal != null) novoPedido.valorTotal = Number(apiRes.valorTotal);
        }
      } catch (apiErr) {
        if (apiErr && [400, 403, 409, 423].includes(apiErr.status)) {
          showCardapioToast(apiErr.message || 'Não foi possível concluir o pedido agora.', 'warn', 5000);
          return;
        }
        try {
          const dbResult = await supabase.createPublicOrder(novoPedido);
          if (dbResult && dbResult.numero) {
            novoPedido.numero = Number(dbResult.numero);
            novoPedido.id = dbResult.id || novoPedido.id;
          }
        } catch (err) {
          console.warn('[cardapio] Falha ao enviar pedido para o Supabase:', err);
        }
      }
    }

    orders.push(novoPedido);
    storage.save(orders);

    // Atualiza o endereço padrão (se não tiver) e o último endereço de entrega no perfil do cliente
    if (currentCustomer) {
      if (currentDeliveryType === 'Entrega' && (enderecoObj || endereco)) {
        currentCustomer.ultimoEnderecoEntrega = enderecoObj || endereco;
        if (!currentCustomer.endereco) {
          currentCustomer.endereco = enderecoObj || endereco;
        }
      }
      currentCustomer.nome = nome.trim();
      currentCustomer.contato = whatsapp.trim();
      storage.saveCustomer(currentCustomer);
      menuService.salvarSessaoCliente(currentCustomer);

      if (supabase.isConfigured()) {
        supabase.upsertCustomerProfilePublic(currentCustomer).catch((e) =>
          console.warn('[cardapio] upsertCustomerProfilePublic falhou em checkout:', e)
        );
      }
      updateAuthUi();
    } else {
      const cleanPhone = menuService.sanitizarTelefone(whatsapp);
      const allCust = storage.getAllCustomers();
      let matchCust = allCust.find((c) => menuService.sanitizarTelefone(c.contato) === cleanPhone);

      if (!matchCust) {
        matchCust = {
          id: `cli_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          nome: nome.trim(),
          contato: whatsapp.trim(),
          endereco: currentDeliveryType === 'Entrega' ? (enderecoObj || endereco.trim()) : '',
          ultimoEnderecoEntrega: currentDeliveryType === 'Entrega' ? (enderecoObj || endereco.trim()) : '',
          dataNascimento: '',
          observacoes: observacoes.trim(),
        };
        storage.saveCustomer(matchCust);

        if (supabase.isConfigured()) {
          supabase.upsertCustomerProfilePublic(matchCust).catch((e) =>
            console.warn('[cardapio] upsertCustomerProfilePublic falhou em checkout:', e)
          );
        }
      } else {
        if (currentDeliveryType === 'Entrega' && (enderecoObj || endereco)) {
          matchCust.ultimoEnderecoEntrega = enderecoObj || endereco;
          if (!matchCust.endereco) {
            matchCust.endereco = enderecoObj || endereco;
          }
          storage.saveCustomer(matchCust);
        }
      }
      currentCustomer = matchCust;
      menuService.salvarSessaoCliente(currentCustomer);
      updateAuthUi();
    }
  } catch (e) {
    console.error('[cardapio] Erro ao salvar pedido interno:', e);
  }

  // Salva notificação pendente para reexibir quando o cliente retornar do WhatsApp
  try {
    sessionStorage.setItem('punk_order_toast', 'Pedido registrado com sucesso! Aguarde nosso retorno no WhatsApp.');
  } catch (_) {}

  // Limpa o carrinho e reseta a interface para a tela principal
  cart = [];
  persistCart([]);
  updateCartUi();
  renderProducts();
  closeCartModal();
  window.scrollTo({ top: 0, behavior: 'smooth' });

  // Reseta estado de entrega para Retirada padrão
  currentDeliveryType = 'Retirada';
  const btnRet = document.getElementById('btnOptRetirada');
  const btnEnt = document.getElementById('btnOptEntrega');
  const addrWrap = document.getElementById('fieldAddressWrap');
  if (btnRet) btnRet.classList.add('active');
  if (btnEnt) btnEnt.classList.remove('active');
  if (addrWrap) addrWrap.hidden = true;

  // Limpa campos específicos do pedido mantendo dados do cliente
  const notesEl = document.getElementById('orderNotes');
  if (notesEl) notesEl.value = '';

  // Notifica o cliente com toast de sucesso
  showCardapioToast('Pedido registrado com sucesso! Aguarde nosso retorno no WhatsApp.', 'success', 6000);

  // Redireciona para o WhatsApp de forma nativa e blindada contra bloqueadores de popup
  const waLink = menuService.formatarLinkWhatsapp(STORE_PHONE, msg);
  if (waLink) {
    const isMobile = /Android|iPhone|iPad|iPod|Opera Mini|IEMobile|WPDesktop/i.test(navigator.userAgent);
    if (isMobile) {
      setTimeout(() => {
        window.location.href = waLink;
      }, 100);
    } else {
      const win = window.open(waLink, '_blank');
      if (!win || win.closed || typeof win.closed === 'undefined') {
        window.location.href = waLink;
      }
    }
  }
}

/* ---------- Listeners de Eventos ---------- */
function setupEventListeners() {
  // Exibe toast de confirmação quando o cliente retorna do WhatsApp
  const checkPendingOrderToast = () => {
    try {
      const pendingToast = sessionStorage.getItem('punk_order_toast');
      if (pendingToast) {
        sessionStorage.removeItem('punk_order_toast');
        closeCartModal();
        showCardapioToast(pendingToast, 'success', 5000);
      }
    } catch (_) {}
  };

  window.addEventListener('pageshow', checkPendingOrderToast);
  window.addEventListener('focus', checkPendingOrderToast);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkPendingOrderToast();
    }
  });

  // Inicializa a escuta de CEP com auto-complete nos 3 formulários
  setupCepLookup('client');
  setupCepLookup('regCustomer');
  setupCepLookup('profCustomer');

  // Inicializa eventos do Wizard de Bolos
  setupCakeWizardEvents();

  // Busca
  const searchInput = document.getElementById('menuSearch');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      currentSearch = e.target.value;
      renderProducts();
    });
  }

  // Categorias
  const catButtons = document.querySelectorAll('.menu-cat-btn');
  catButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      catButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      currentCategory = btn.dataset.category || 'todos';
      renderProducts();
    });
  });

  // Autenticação & Dropdown
  document.getElementById('btnUserAuth')?.addEventListener('click', handleUserAuthClick);
  document.getElementById('btnNavOrders')?.addEventListener('click', () => openAccountModal('tabContentOrders'));
  document.getElementById('btnNavLoyalty')?.addEventListener('click', () => openAccountModal('tabContentLoyalty'));
  document.getElementById('btnNavProfile')?.addEventListener('click', () => openAccountModal('tabContentProfile'));
  document.getElementById('btnLogoutCustomer')?.addEventListener('click', handleLogout);

  // Fecha dropdown ao clicar fora
  document.addEventListener('click', (e) => {
    const btnAuth = document.getElementById('btnUserAuth');
    const dropdown = document.getElementById('userDropdown');
    if (dropdown && btnAuth && !btnAuth.contains(e.target) && !dropdown.contains(e.target)) {
      toggleUserDropdown(false);
    }
  });

  // Modais de Auth & Conta
  document.getElementById('btnAuthClose')?.addEventListener('click', closeAuthModal);
  document.getElementById('authBackdrop')?.addEventListener('click', closeAuthModal);
  document.getElementById('btnAccountClose')?.addEventListener('click', closeAccountModal);
  document.getElementById('accountBackdrop')?.addEventListener('click', closeAccountModal);

  // Abas do Modal Auth
  document.getElementById('tabBtnRegister')?.addEventListener('click', () => switchModalTab('authModal', 'tabContentRegister'));
  document.getElementById('tabBtnLogin')?.addEventListener('click', () => switchModalTab('authModal', 'tabContentLogin'));

  // Abas do Modal Account
  document.getElementById('tabBtnAccountOrders')?.addEventListener('click', () => switchModalTab('accountModal', 'tabContentOrders'));
  document.getElementById('tabBtnAccountLoyalty')?.addEventListener('click', () => switchModalTab('accountModal', 'tabContentLoyalty'));
  document.getElementById('tabBtnAccountProfile')?.addEventListener('click', () => switchModalTab('accountModal', 'tabContentProfile'));

  // Formulários
  document.getElementById('customerRegisterForm')?.addEventListener('submit', handleRegisterSubmit);
  document.getElementById('customerLoginForm')?.addEventListener('submit', handleLoginSubmit);
  document.getElementById('customerProfileForm')?.addEventListener('submit', handleProfileSave);

  // Trocar usuário no carrinho
  document.getElementById('btnCartSwitchUser')?.addEventListener('click', () => {
    closeCartModal();
    openAuthModal('tabContentRegister');
  });

  // Barra flutuante
  document.getElementById('floatingCartBar')?.addEventListener('click', openCartModal);

  // Fechar modal do carrinho
  document.getElementById('btnCartClose')?.addEventListener('click', closeCartModal);
  document.getElementById('cartBackdrop')?.addEventListener('click', closeCartModal);

  // Tipo de Entrega (Retirada vs Entrega)
  const btnRetirada = document.getElementById('btnOptRetirada');
  const btnEntrega = document.getElementById('btnOptEntrega');
  const addressWrap = document.getElementById('fieldAddressWrap');

  if (btnRetirada && btnEntrega) {
    btnRetirada.addEventListener('click', () => {
      btnRetirada.classList.add('active');
      btnEntrega.classList.remove('active');
      currentDeliveryType = 'Retirada';
      if (addressWrap) {
        addressWrap.hidden = true;
        addressWrap.setAttribute('hidden', '');
      }
    });

    btnEntrega.addEventListener('click', () => {
      btnEntrega.classList.add('active');
      btnRetirada.classList.remove('active');
      currentDeliveryType = 'Entrega';
      if (addressWrap) {
        addressWrap.hidden = false;
        addressWrap.removeAttribute('hidden');
      }

      if (currentCustomer) {
        updateAddressShortcutsUi();
        const streetVal = document.getElementById('clientStreet')?.value;
        if (!streetVal) {
          const endToApply = currentCustomer.endereco || currentCustomer.ultimoEnderecoEntrega;
          if (endToApply) {
            setStructuredAddress('client', endToApply);
          }
        }
      }
    });
  }

  // Atalhos de Endereço no Checkout
  document.getElementById('btnUseDefaultAddress')?.addEventListener('click', () => {
    if (currentCustomer?.endereco) {
      setStructuredAddress('client', currentCustomer.endereco);
      document.getElementById('btnUseDefaultAddress')?.classList.add('active');
      document.getElementById('btnUseLastAddress')?.classList.remove('active');
      showCardapioToast('Endereço padrão aplicado.', 'success');
    }
  });

  document.getElementById('btnUseLastAddress')?.addEventListener('click', () => {
    if (currentCustomer?.ultimoEnderecoEntrega) {
      setStructuredAddress('client', currentCustomer.ultimoEnderecoEntrega);
      document.getElementById('btnUseLastAddress')?.classList.add('active');
      document.getElementById('btnUseDefaultAddress')?.classList.remove('active');
      showCardapioToast('Último endereço aplicado.', 'success');
    }
  });

  // Verificação em tempo real ao preencher o telefone no cadastro
  const regPhoneInput = document.getElementById('regCustomerPhone');
  if (regPhoneInput) {
    regPhoneInput.addEventListener('blur', async () => {
      const cleanPhone = menuService.sanitizarTelefone(regPhoneInput.value);
      if (cleanPhone && cleanPhone.length >= 10) {
        let existing = null;
        if (supabase.isConfigured()) {
          try {
            existing = await supabase.getCustomerByPhonePublic(cleanPhone);
          } catch (_) {}
        }
        if (!existing) {
          existing = storage.getAllCustomers().find(
            (c) => menuService.sanitizarTelefone(c.contato) === cleanPhone
          );
        }
        if (existing) {
          showCardapioToast('Este WhatsApp já possui cadastro. Acesse pela aba Já Tenho Cadastro.', 'info', 4000);
        }
      }
    });
  }

  // Botão Sair da Conta dentro da aba Meus Dados
  document.getElementById('btnLogoutFromProfile')?.addEventListener('click', handleLogout);

  // Botão Enviar Pedido
  document.getElementById('btnSubmitWhatsapp')?.addEventListener('click', handleCheckout);

  // Modal de Confirmação Customizado
  document.getElementById('confirmDialogCancel')?.addEventListener('click', () => {
    const cb = pendingCancelCallback;
    closeConfirmDialog();
    if (typeof cb === 'function') {
      cb();
    }
  });
  document.getElementById('confirmDialogBackdrop')?.addEventListener('click', () => {
    const cb = pendingCancelCallback;
    closeConfirmDialog();
    if (typeof cb === 'function') {
      cb();
    }
  });
  document.getElementById('confirmDialogOk')?.addEventListener('click', () => {
    const cb = pendingConfirmCallback;
    closeConfirmDialog();
    if (typeof cb === 'function') {
      cb();
    }
  });
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Inicializa quando o DOM estiver pronto
document.addEventListener('DOMContentLoaded', init);
