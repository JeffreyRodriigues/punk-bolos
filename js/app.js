/* ============================================================
   APP.JS — Integração principal (ponto de entrada do app)
   ------------------------------------------------------------
   Liga os módulos:
   - theme.js   -> alternância de tema (dark/light)
   - storage    -> camada de dados (Supabase na nuvem / LocalStorage)
   - orderForm  -> modal de novo/edição de pedido
   - orderList  -> lista de pedidos com busca, filtros e ações
   - dashboard  -> cards de resumo da tela inicial
   - toast      -> notificações

   Responsabilidades:
   - carregar os dados da nuvem (storage.init) com sincronização em background
   - navegação entre telas com lazy rendering e invalidação seletiva (dirty flags)
   - botão flutuante (FAB) abre o modal "Novo Pedido"
   - ações de status (Concluir / Cancelar) com atualização otimizada
   - botão "Atualizar" recarrega os dados compartilhados
   ============================================================ */

import * as theme from './utils/theme.js';
import * as storage from './modules/storage.js';
import * as auth from './modules/auth.js';
import * as orderForm from './modules/orderForm.js';
import * as orderList from './modules/orderList.js';
import * as dashboard from './modules/dashboard.js';
import * as dateFilter from './modules/dateFilter.js';
import * as productForm from './modules/productForm.js';
import * as productList from './modules/productList.js';
import * as estoque from './modules/estoque.js';
import * as estoqueView from './modules/estoqueView.js';
import * as inventoryFlow from './modules/inventoryFlow.js';
import * as systemInfo from './modules/systemInfo.js';
import * as realtime from './modules/realtime.js';
import * as brandConfig from './modules/brandConfig.js';
import * as themeEngine from './utils/themeEngine.js';
import { showToast } from './modules/toast.js';

/* ---------- Carregamento sob demanda (Lazy Modules) ---------- */
const lazyModules = {};

async function loadInventoryModule() {
  if (!lazyModules.inventory) {
    lazyModules.inventory = Promise.all([
      import('./modules/inventoryView.js'),
      import('./modules/shoppingList.js'),
    ]).then(([inv, shop]) => {
      inv.setChangeListener(() => invalidateViews(['inventario', 'precificacao']));
      shop.init();
      return inv;
    });
  }
  return lazyModules.inventory;
}

async function loadPricingModule() {
  if (!lazyModules.pricing) {
    lazyModules.pricing = Promise.all([
      import('./modules/pricingView.js'),
      import('./modules/excelModal.js'),
    ]).then(([pr, excel]) => {
      pr.setOpenFinancialHandler(() => navigate('financeiro'));
      pr.setChangeListener(() => invalidateViews(['precificacao', 'produtos', 'orders', 'dashboard']));
      excel.initExcelModal();
      return pr;
    });
  }
  return lazyModules.pricing;
}

async function loadPurchasesModule() {
  if (!lazyModules.purchases) {
    lazyModules.purchases = import('./modules/purchasesView.js').then((mod) => {
      mod.initPurchasesEvents();
      mod.setChangeListener(() => invalidateViews(['compras', 'inventario', 'precificacao']));
      return mod;
    });
  }
  return lazyModules.purchases;
}

async function loadFinancialModule() {
  if (!lazyModules.financial) {
    lazyModules.financial = import('./modules/financialView.js').then((mod) => {
      mod.init();
      mod.setChangeListener(() => invalidateViews(['precificacao', 'produtos', 'dashboard']));
      return mod;
    });
  }
  return lazyModules.financial;
}

async function loadCustomersModule() {
  if (!lazyModules.customers) {
    lazyModules.customers = Promise.all([
      import('./modules/customerForm.js'),
      import('./modules/customerView.js'),
    ]).then(([cForm, cView]) => {
      cForm.init();
      cView.init();
      cView.setChangeListener(() => {
        invalidateViews(['clientes']);
        orderForm.updateCustomersDatalist();
      });
      return cView;
    });
  }
  return lazyModules.customers;
}

async function loadSettingsModule() {
  if (!lazyModules.settings) {
    lazyModules.settings = import('./modules/settingsView.js').then((mod) => {
      mod.setChangeListener(() => {
        const s = storage.getBrandSettings();
        const r = storage.getCurrentUserRole();
        themeEngine.applyAllBrandSettings(s, r);
        renderStoreStatusToggle();
        const current = getActiveTarget();
        if (!brandConfig.canAccessView(r, s, current)) {
          navigate(brandConfig.getFirstAccessibleView(r, s));
        }
        invalidateViews(ALL_VIEW_KEYS);
      });
      return mod;
    });
  }
  return lazyModules.settings;
}

async function loadImportExportModule() {
  if (!lazyModules.importExport) {
    lazyModules.importExport = import('./modules/importExport.js');
  }
  return lazyModules.importExport;
}

/* ---------- Renderização Lazy & Controle de Views Sujas (Dirty Flags) ---------- */

/** Telas Inventário/Precificação/Financeiro/Compras ficam ocultas no mobile (abaixo de 768px). */
const isMobile = () => window.matchMedia('(max-width: 768px)').matches;

/** Mapa central de renderizadores por view (abas secundárias carregadas sob demanda). */
const VIEW_RENDERERS = {
  dashboard: () => dashboard.render(),
  orders: () => orderList.render(),
  produtos: () => productList.render(),
  estoque: () => estoqueView.render(),
  clientes: () => loadCustomersModule().then((m) => m.render()),
  inventario: () => { if (!isMobile()) loadInventoryModule().then((m) => m.render()); },
  precificacao: () => { if (!isMobile()) loadPricingModule().then((m) => m.render()); },
  compras: () => { if (!isMobile()) loadPurchasesModule().then((m) => m.render()); },
  financeiro: () => { if (!isMobile()) loadFinancialModule().then((m) => m.render()); },
  configuracoes: () => loadSettingsModule().then((m) => m.render()),
};

const ALL_VIEW_KEYS = Object.keys(VIEW_RENDERERS);

/** Conjunto de telas que tiveram dados alterados e precisam de re-renderização. */
const dirtyViews = new Set(ALL_VIEW_KEYS);

/**
 * Obtém o identificador da view atualmente visível no app.
 * @returns {string} Id da view ativa ('dashboard', 'orders', etc.)
 */
function getActiveTarget() {
  const activeView = document.querySelector('.view.active');
  return activeView ? activeView.id.replace('view-', '') : 'dashboard';
}

/**
 * Garante a renderização da view solicitada caso ela esteja marcada como desatualizada (dirty).
 * @param {string} target - Id da view.
 */
function ensureViewRendered(target) {
  if (dirtyViews.has(target) && typeof VIEW_RENDERERS[target] === 'function') {
    dirtyViews.delete(target);
    VIEW_RENDERERS[target]();
  }
}

/**
 * Invalida uma ou mais views marcando-as como 'dirty'.
 * Se a view ativa estiver entre as afetadas, renderiza-a imediatamente.
 * As demais permanecem marcadas e serão renderizadas sob demanda ao serem acessadas.
 * @param {Array<string>|string} targets - Views a invalidar.
 */
function invalidateViews(targets) {
  const list = Array.isArray(targets) ? targets : [targets];
  const current = getActiveTarget();

  list.forEach((t) => {
    dirtyViews.add(t);
  });

  if (dirtyViews.has(current)) {
    ensureViewRendered(current);
  }
}

/* ---------- Navegação entre telas ---------- */

/**
 * Alterna a tela visível e renderiza o conteúdo sob demanda (lazy).
 * @param {string} target - Id da view de destino.
 */
function navigate(target) {
  const settings = storage.getBrandSettings();
  const role = storage.getCurrentUserRole();
  const resolvedTarget = brandConfig.canAccessView(role, settings, target)
    ? target
    : brandConfig.getFirstAccessibleView(role, settings);

  document.querySelectorAll('.view').forEach((view) => {
    view.classList.toggle('active', view.id === `view-${resolvedTarget}`);
  });
  document.querySelectorAll('.nav-tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.viewTarget === resolvedTarget);
  });

  // Filtro de período só faz sentido em Dashboard/Pedidos/Produção
  const hasPeriodFilter = resolvedTarget === 'dashboard' || resolvedTarget === 'orders' || resolvedTarget === 'estoque';
  const filterEl = document.querySelector('.date-filter');
  if (filterEl) filterEl.hidden = !hasPeriodFilter;

  const fab = document.getElementById('fabNewOrder');
  if (fab) fab.hidden = resolvedTarget !== 'orders';

  // Renderiza a tela sob demanda se estiver pendente
  ensureViewRendered(resolvedTarget);
}

/* ---------- Ações de status ---------- */

/**
 * Atualiza o status de um pedido e invalida as telas dependentes.
 * Ao CONCLUIR, valida o estoque (bloqueia a conclusão se não houver
 * produto disponível para a venda).
 * @param {Object} orderToUpdate - Pedido a alterar.
 * @param {string} newStatus - Novo status.
 * @param {string} successMessage - Mensagem de confirmação.
 */
function updateStatus(orderToUpdate, newStatus, successMessage) {
  const orders = storage.getAll();
  const index = orders.findIndex((o) => o.id === orderToUpdate.id);
  if (index === -1) return;

  // Ao concluir, garante que ainda há estoque para os itens do pedido.
  if (newStatus === 'Concluído') {
    const stockErrors = estoque.validateItens(orderToUpdate.itens, { excludeOrderId: orderToUpdate.id });
    if (stockErrors.length > 0) {
      const detail = stockErrors.map((e) => estoque.describeErro(e)).join('; ');
      showToast(`Não é possível concluir — produto sem produção: ${detail}`, 'error');
      return;
    }
  }

  const prevStatus = orders[index].status;
  orders[index].status = newStatus;
  storage.save(orders);

  let shortageNotice = '';
  let inventoryDeducted = false;
  if (prevStatus !== 'Concluído' && newStatus === 'Concluído') {
    const res = inventoryFlow.deductForOrder(orders[index]);
    inventoryDeducted = Boolean(res && res.applied);
    if (res && res.shortages && res.shortages.length > 0) {
      shortageNotice = inventoryFlow.formatShortageNotice(res.shortages);
    }
  } else if (prevStatus === 'Concluído' && newStatus !== 'Concluído') {
    inventoryFlow.revertForOrder(orders[index]);
  }

  updatePendingOrdersBadge();
  invalidateViews(['orders', 'dashboard', 'estoque', 'produtos', 'inventario']);
  showToast(successMessage);
  if (shortageNotice) {
    showToast(shortageNotice, 'warning');
  } else if (inventoryDeducted) {
    showToast('Inventário atualizado pela Ficha Técnica.');
  }
}

/**
 * Atualiza o indicador numérico (badge) de pedidos com status Pendente na aba Pedidos.
 */
export function updatePendingOrdersBadge() {
  const badge = document.getElementById('pendingOrdersBadge');
  if (!badge) return;
  const orders = storage.getAll();
  const pendingCount = orders.filter((o) => o.status === 'Pendente').length;
  if (pendingCount > 0) {
    badge.textContent = pendingCount;
    badge.hidden = false;
    badge.removeAttribute('hidden');
  } else {
    badge.hidden = true;
    badge.setAttribute('hidden', '');
  }
}

/** Gera iniciais (até 2 letras) para o avatar do usuário logado. */
function getUserInitials(nome, email) {
  const src = String(nome || email || '').trim();
  if (!src) return '--';
  const parts = src.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return src.slice(0, 2).toUpperCase();
}

/** Formata o horário de início da sessão atual para exibição no popover. */
function formatSessionAccessTime() {
  let iso = '';
  try {
    iso = sessionStorage.getItem('punkbolos.session_started_at') || '';
    if (!iso) {
      iso = new Date().toISOString();
      sessionStorage.setItem('punkbolos.session_started_at', iso);
    }
  } catch {
    iso = new Date().toISOString();
  }
  try {
    const dt = new Date(iso);
    const hora = dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const dia = dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    return `Acesso atual: ${dia} às ${hora}`;
  } catch {
    return 'Sessão ativa';
  }
}

/** Atualiza o badge de usuário conectado no cabeçalho e seu popover detalhado. */
function renderHeaderUserBadge() {
  const profile = storage.getCurrentUserProfile();
  const avatarEl = document.getElementById('headerUserAvatar');
  const nameEl = document.getElementById('headerUserName');
  const roleEl = document.getElementById('headerUserRole');
  const popName = document.getElementById('headerUserPopName');
  const popEmail = document.getElementById('headerUserPopEmail');
  const popRole = document.getElementById('headerUserPopRole');
  const popTime = document.getElementById('headerUserPopTime');
  const btnLogs = document.getElementById('btnHeaderAccessLogs');

  if (avatarEl) avatarEl.textContent = getUserInitials(profile.nome, profile.email);
  if (nameEl) nameEl.textContent = profile.nome || profile.email || 'Usuário';
  if (roleEl) roleEl.textContent = profile.roleLabel || '';
  if (popName) popName.textContent = profile.nome || 'Usuário';
  if (popEmail) popEmail.textContent = profile.email || 'Modo offline';
  if (popRole) {
    popRole.textContent = profile.roleLabel || '';
    popRole.className = `role-badge role-badge--${profile.role || 'operador'}`;
  }
  if (popTime) popTime.textContent = formatSessionAccessTime();
  if (btnLogs) {
    const canSeeLogs = profile.role === 'super_admin' || profile.role === 'brand_admin';
    btnLogs.hidden = !canSeeLogs;
  }
}

/** Configura abertura/fechamento do popover do usuário no cabeçalho. */
function initHeaderUserMenu() {
  const btn = document.getElementById('headerUserBtn');
  const pop = document.getElementById('headerUserPopover');
  const btnLogs = document.getElementById('btnHeaderAccessLogs');
  if (!btn || !pop) return;

  const setOpen = (open) => {
    pop.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
  };

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    setOpen(pop.hidden);
  });

  document.addEventListener('click', (e) => {
    if (!pop.hidden && !pop.contains(e.target) && !btn.contains(e.target)) {
      setOpen(false);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !pop.hidden) {
      setOpen(false);
    }
  });

  if (btnLogs) {
    btnLogs.addEventListener('click', () => {
      setOpen(false);
      navigate('configuracoes');
      loadSettingsModule().then((m) => m.openSubtab('usuarios'));
    });
  }
}

/** Atualiza o botão rápido "Cardápio: Aberto / Pausado" no cabeçalho. */
function renderStoreStatusToggle() {
  const group = document.getElementById('headerStoreGroup');
  const btn = document.getElementById('btnToggleStoreStatus');
  const txt = document.getElementById('headerStoreStatusText');
  if (!btn) return;
  const settings = storage.getBrandSettings();
  const role = storage.getCurrentUserRole();
  const cardapioEnabled = brandConfig.isServiceEnabled(settings, 'cardapio');
  if (group) group.hidden = !cardapioEnabled;
  const canToggle =
    cardapioEnabled &&
    brandConfig.canPerformAction(role, 'edit_brand');
  btn.hidden = !canToggle;
  if (!canToggle) return;

  const paused = Boolean(settings.identidade && settings.identidade.lojaPausada);
  btn.classList.toggle('is-paused', paused);
  btn.classList.toggle('is-open', !paused);
  btn.title = paused
    ? 'Cardápio Digital pausado — clique para reabrir pedidos'
    : 'Cardápio Digital aberto — clique para pausar pedidos';
  if (txt) txt.textContent = paused ? 'Pausado' : 'Aberto';
}

function initStoreStatusToggle() {
  const btn = document.getElementById('btnToggleStoreStatus');
  if (!btn || btn.dataset.bound === '1') return;
  btn.dataset.bound = '1';
  btn.addEventListener('click', async () => {
    const current = storage.getBrandSettings();
    const nextPaused = !Boolean(current.identidade && current.identidade.lojaPausada);
    btn.disabled = true;
    try {
      const updated = {
        ...current,
        identidade: {
          ...current.identidade,
          lojaPausada: nextPaused,
        },
      };
      await storage.saveBrandSettings(updated);
      renderStoreStatusToggle();
      invalidateViews(['configuracoes']);
      showToast(
        nextPaused
          ? 'Cardápio Digital pausado. Clientes não poderão enviar novos pedidos.'
          : 'Cardápio Digital reaberto para pedidos!'
      );
    } catch (err) {
      showToast(err && err.message ? err.message : 'Falha ao atualizar status do cardápio.', 'error');
    } finally {
      btn.disabled = false;
    }
  });
}

/* ---------- Inicialização ---------- */

function init() {
  // Tema salvo/preferido do sistema + configurações da brand em cache
  theme.initTheme();
  themeEngine.applyAllBrandSettings(storage.getBrandSettings(), storage.getCurrentUserRole());
  renderHeaderUserBadge();
  initHeaderUserMenu();
  renderStoreStatusToggle();
  initStoreStatusToggle();
  updatePendingOrdersBadge();

  // Erros de sincronização com a nuvem ficam visíveis ao usuário
  storage.setErrorHandler((message) => showToast(message, 'error'));
  storage.setSecondarySyncHandler(() => {
    orderForm.updateCustomersDatalist();
    invalidateViews(['clientes', 'inventario', 'precificacao', 'compras', 'dashboard', 'produtos']);
  });

  // Filtro por período (Dashboard + Pedidos + Produção)
  dateFilter.init();
  dateFilter.subscribe(() => {
    invalidateViews(['dashboard', 'orders', 'estoque']);
  });

  // Alternância do tema pelo botão do header
  document.getElementById('themeToggle').addEventListener('click', () => {
    theme.toggleTheme();
    // Gráficos usam cores do tema: invalida dashboard para recriar se necessário
    invalidateViews(['dashboard']);
  });

  // Atualizar dados compartilhados (nuvem)
  document.getElementById('refreshBtn').addEventListener('click', () => {
    const pop = document.getElementById('headerUserPopover');
    const userBtn = document.getElementById('headerUserBtn');
    if (pop) pop.hidden = true;
    if (userBtn) userBtn.setAttribute('aria-expanded', 'false');
    storage.init()
      .then(() => {
        themeEngine.applyAllBrandSettings(storage.getBrandSettings(), storage.getCurrentUserRole());
        updatePendingOrdersBadge();
        orderForm.updateCustomersDatalist();
        invalidateViews(ALL_VIEW_KEYS);
        showToast('Dados atualizados!');
      })
      .catch(() => {
        showToast('Falha ao atualizar os dados.');
      });
  });

  // Sair do sistema: encerra a sessão e volta para o login
  document.getElementById('logoutBtn').addEventListener('click', () => {
    auth.logout();
    location.replace('login.html');
  });

  // Controle da Barra Lateral (Sidebar no Desktop)
  const SIDEBAR_STORAGE_KEY = 'punkbolos.sidebar.collapsed';
  const sidebarToggle = document.getElementById('sidebarToggle');
  const isSidebarCollapsed = localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';

  if (isSidebarCollapsed && !isMobile()) {
    document.body.classList.add('sidebar-collapsed');
  }

  if (sidebarToggle) {
    sidebarToggle.addEventListener('click', () => {
      const collapsed = document.body.classList.toggle('sidebar-collapsed');
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
    });
  }

  // Navegação pelas abas
  document.querySelectorAll('.nav-tab').forEach((tab) => {
    tab.addEventListener('click', () => navigate(tab.dataset.viewTarget));
  });

  // Estado inicial de visibilidade (FAB só na tela de Pedidos)
  const activeView = document.querySelector('.view.active');
  const activeTarget = activeView ? activeView.id.replace('view-', '') : 'dashboard';
  navigate(activeTarget);

  // Botão flutuante: abre novo pedido (ou novo produto na view Produtos)
  document.getElementById('fabNewOrder').addEventListener('click', () => {
    const active = document.querySelector('.view.active');
    if (active && active.id === 'view-produtos') {
      productForm.openNew();
    } else {
      orderForm.openNew();
    }
  });

  // Botão "Novo produto" da view Produtos
  document.getElementById('btnAddProduct').addEventListener('click', () => {
    productForm.openNew();
  });

  // Ações dos cards da lista
  orderList.setActionHandlers({
    edit: (o) => orderForm.openEdit(o),
    complete: (o) => updateStatus(o, 'Concluído', `Pedido #${o.numero} concluído!`),
    advance: (o, nextStatus, msg) => updateStatus(o, nextStatus, msg),
    cancel: (o) => updateStatus(o, 'Cancelado', `Pedido #${o.numero} cancelado`),
  });

  // Atalho direto de precificação no card de produtos (carrega precificação sob demanda)
  productList.setPricingHandler((p) => {
    navigate('precificacao');
    loadPricingModule().then((m) => m.selectProduto(p.id));
  });

  // Ao duplicar ou excluir pedidos na lista, atualiza as telas dependentes
  orderList.setChangeListener(() => {
    invalidateViews(['orders', 'dashboard', 'estoque', 'produtos', 'inventario']);
  });

  // Após salvar/editar no modal, atualiza todas as telas dependentes
  orderForm.setChangeListener(() => {
    invalidateViews(['orders', 'dashboard', 'estoque', 'produtos', 'clientes', 'inventario']);
  });

  // Atalho "cadastrar produto" dentro do modal de pedido:
  // preserva o pedido em andamento, navega para Produtos e abre o formulário
  orderForm.setCreateProductHandler(() => {
    orderForm.prepareLeave();
    navigate('produtos');
    productForm.openNew();
  });

  // Catálogo de produtos: edição/duplicação abre o modal e qualquer mudança re-renderiza
  productList.setEditHandler((p) => productForm.openEdit(p));
  productList.setDuplicateHandler((p) => productForm.openDuplicate(p));
  productList.setChangeListener(() => {
    invalidateViews(['produtos', 'orders', 'dashboard', 'estoque']);
  });
  productForm.setChangeListener(() => {
    invalidateViews(['produtos', 'orders', 'dashboard', 'estoque']);
    // Se o cadastro veio do modal de pedido, volta ao pedido preservado
    if (orderForm.restorePending()) {
      navigate('orders');
    }
  });

  // Produção (estoque): após registrar/excluir, reflete o estoque no catálogo e inventário
  estoqueView.setChangeListener(() => {
    invalidateViews(['estoque', 'produtos', 'orders', 'inventario']);
  });

  // Importar / exportar planilha (CSV) — módulo carregado sob demanda
  document.getElementById('btnModeloCsv').addEventListener('click', async () => {
    const mod = await loadImportExportModule();
    mod.downloadTemplate();
  });
  document.getElementById('btnExportOrders').addEventListener('click', async () => {
    const mod = await loadImportExportModule();
    mod.exportOrders();
  });
  const fileInput = document.getElementById('orderImportFile');
  document.getElementById('btnImportOrders').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    try {
      const [text, mod] = await Promise.all([file.text(), loadImportExportModule()]);
      const result = mod.importCsv(text);
      if (result.ok) {
        invalidateViews(['orders', 'dashboard', 'clientes']);
        const aviso = result.erros.length > 0 ? ` (${result.erros.length} linha(s) ignorada(s))` : '';
        showToast(`Importados ${result.pedidos} pedido(s) e ${result.itens} item(ns).${aviso}`);
        if (result.produtosCriados > 0) {
          showToast(`Produtos criados no catálogo: ${result.produtos.join('; ')}`);
        }
        if (result.erros.length > 0) {
          showToast(result.erros[0], 'error');
        }
      } else {
        showToast(result.message || 'Falha ao importar.', 'error');
      }
    } catch (e) {
      showToast(`Falha ao ler o arquivo: ${e.message}`, 'error');
    } finally {
      fileInput.value = '';
    }
  });

  // Inicializa indicador de versão/novidades e carrega Central de Ajuda sob demanda no 1º clique
  systemInfo.init();
  const btnHelp = document.getElementById('btnHelpGuide');
  if (btnHelp) {
    btnHelp.addEventListener(
      'click',
      async () => {
        const mod = await import('./modules/helpView.js');
        mod.init();
        mod.openHelpGuide();
      },
      { once: true }
    );
  }

  // Atalho do Inventário: Registrar Compras
  const btnInvRegistrarCompra = document.getElementById('btnInvRegistrarCompra');
  if (btnInvRegistrarCompra) {
    btnInvRegistrarCompra.addEventListener('click', () => navigate('compras'));
  }

  // Inicializa sincronização em tempo real (Supabase WebSockets) e alerta sonoro se habilitado
  if (brandConfig.isServiceEnabled(storage.getBrandSettings(), 'realtime')) {
    realtime.init();
  }
  realtime.setRealtimeListeners({
    onOrderReceived: (newOrder) => {
      updatePendingOrdersBadge();
      if (newOrder && newOrder.id) {
        orderList.highlightOrder(newOrder.id);
      }
      invalidateViews(['orders', 'dashboard', 'estoque']);
    },
    onOrderUpdated: () => {
      updatePendingOrdersBadge();
      invalidateViews(['orders', 'dashboard', 'estoque']);
    },
  });

  // Botão de controle de som da cozinha
  const btnKitchenAudio = document.getElementById('btnToggleKitchenAudio');
  if (btnKitchenAudio) {
    const updateAudioBtnUI = () => {
      const active = realtime.isSoundEnabled();
      btnKitchenAudio.textContent = active ? 'Som: Ativado' : 'Som: Desativado';
      btnKitchenAudio.classList.toggle('muted', !active);
    };
    updateAudioBtnUI();
    btnKitchenAudio.addEventListener('click', () => {
      const active = realtime.toggleSound();
      updateAudioBtnUI();
      showToast(active ? 'Alerta sonoro da cozinha ativado' : 'Alerta sonoro da cozinha desativado', 'info');
    });
  }

  // 1. Render inicial INSTANTÂNEO (0ms): renderiza apenas a tela ativa inicial
  dirtyViews.clear();
  ALL_VIEW_KEYS.forEach((k) => dirtyViews.add(k));
  ensureViewRendered(activeTarget);

  // 2. Em segundo plano, busca os dados atualizados da nuvem (Supabase) e invalida as telas
  storage.init().then(() => {
    const brandSettings = storage.getBrandSettings();
    const userRole = storage.getCurrentUserRole();
    if (userRole === 'inativo') {
      showToast('Seu acesso está inativo. Contate o administrador.', 'error');
      auth.logout();
      setTimeout(() => location.replace('login.html'), 1200);
      return;
    }
    themeEngine.applyAllBrandSettings(brandSettings, userRole);
    renderHeaderUserBadge();
    renderStoreStatusToggle();

    // Registra abertura de sessão salva uma única vez por aba/sessão do navegador
    try {
      if (!sessionStorage.getItem('punkbolos.access_logged')) {
        sessionStorage.setItem('punkbolos.access_logged', '1');
        sessionStorage.setItem('punkbolos.session_started_at', new Date().toISOString());
        storage.recordAccessEvent('acesso');
      }
    } catch {
      // ignora
    }

    const current = getActiveTarget();
    if (!brandConfig.canAccessView(userRole, brandSettings, current)) {
      navigate(brandConfig.getFirstAccessibleView(userRole, brandSettings));
    }
    updatePendingOrdersBadge();
    orderForm.updateCustomersDatalist();
    invalidateViews(ALL_VIEW_KEYS);
  }).catch(() => {
    // Erros de conexão são notificados pelo errorHandler do storage
  });
}

// Dispara a inicialização quando o DOM estiver pronto
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
