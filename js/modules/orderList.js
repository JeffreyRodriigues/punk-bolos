/* ============================================================
   ORDERLIST.JS — Lista de pedidos (cards + paginação + impressão + busca + filtros)
   ------------------------------------------------------------
   Responsável por:
   - renderizar os pedidos em modo Grade ou Lista Detalhada
   - paginação eficiente e responsiva (10 pedidos por página)
   - alternador de visualização com persistência no navegador
   - impressão individual de comanda/recibo do pedido
   - impressão em lote de todos os pedidos filtrados na tela
   - exibição detalhada de itens, observações, entrega e pagamento
   - pesquisa instantânea por cliente/número
   - filtros por cliente, produto e status
   - ações dos cards com botões em texto: Concluir, Editar, Duplicar, Imprimir, Cancelar, Excluir
   - estado vazio quando não há resultados
   ============================================================ */

import * as storage from './storage.js';
import * as order from './order.js';
import * as dateFilter from './dateFilter.js';
import * as brandConfig from './brandConfig.js';
import * as inventoryFlow from './inventoryFlow.js';
import { showToast } from './toast.js';
import { formatCurrency, formatDate } from '../utils/money.js';
import { formatItemModifiers } from '../utils/describe.js';
import { formatarWhatsappLink, gerarMensagemPedido } from './customerService.js';

/* ---------- Constantes & Estado de Paginação & Visualização ---------- */
const ITEMS_PER_PAGE = 10;
let currentPage = 1;
let currentStatusFilter = '';
const expandedOrderIds = new Set();
let allExpanded = false;

/* ---------- Elementos do DOM ---------- */
const listEl = document.getElementById('orderList');
const emptyState = document.getElementById('emptyState');
const countEl = document.getElementById('orderCount');
const searchInput = document.getElementById('orderSearch');
const filterCliente = document.getElementById('filter-cliente');
const filterProduto = document.getElementById('filter-produto');
const filterStatus = document.getElementById('filter-status');
const orderStatusFilters = document.getElementById('orderStatusFilters');
const btnToggleAll = document.getElementById('btnOrderToggleAll');
const btnOrderCozinha = document.getElementById('btnOrderCozinha');

const btnViewGrid = document.getElementById('btnOrderViewGrid');
const btnViewList = document.getElementById('btnOrderViewList');
const btnImprimirPedidos = document.getElementById('btnImprimirPedidos');
const btnImprimirCozinha = document.getElementById('btnImprimirCozinha');

const paginationNav = document.getElementById('orderPagination');
const btnPrevPage = document.getElementById('btnOrderPrevPage');
const btnNextPage = document.getElementById('btnOrderNextPage');
const paginationInfo = document.getElementById('orderPaginationInfo');
const printContainer = document.getElementById('printContainer');

const VIEW_STORAGE_KEY = 'punk_order_view_mode';
let currentViewMode = localStorage.getItem(VIEW_STORAGE_KEY) || 'grid';

const COZINHA_STORAGE_KEY = 'punkbolos.orders.modo_cozinha';
let isCozinhaMode = false;
try {
  isCozinhaMode = localStorage.getItem(COZINHA_STORAGE_KEY) === 'true';
} catch (_) {}

let highlightedOrderId = null;
let highlightTimer = null;

/**
 * Define o id do pedido a destacar com efeito pulse na esteira.
 * @param {string|number} id - Id ou número do pedido.
 */
export function highlightOrder(id) {
  highlightedOrderId = String(id);
  if (highlightTimer) clearTimeout(highlightTimer);
  highlightTimer = setTimeout(() => {
    highlightedOrderId = null;
    const el = document.querySelector(`.order-card[data-order-id="${id}"]`);
    if (el) el.classList.remove('order-card-new');
  }, 7000);
}

/** Callback de ação (setado por app.js): editar / concluir / cancelar */
let onAction = { edit: () => {}, complete: () => {}, cancel: () => {} };
let onChange = () => {};

/**
 * Registra o callback de notificação de mudanças (ex.: exclusão/duplicação).
 * @param {Function} cb - Função chamada após alterar a lista de pedidos.
 */
export function setChangeListener(cb) {
  onChange = cb;
}

/**
 * Registra os callbacks de ações disparadas pelos cards.
 * @param {Object} handlers - { edit, complete, cancel }
 */
export function setActionHandlers(handlers) {
  onAction = { ...onAction, ...handlers };
}

/**
 * Atualiza o estado visual ativo do botão de Modo Cozinha.
 */
function updateCozinhaBtn() {
  if (btnOrderCozinha) {
    btnOrderCozinha.classList.toggle('active', isCozinhaMode);
  }
}

/**
 * Retorna os pedidos base para filtragem (aplica modo cozinha se ativo, ou filtro por data global).
 * @returns {Array<Object>} Pedidos base.
 */
function getBaseOrders() {
  const all = order.getOrders();
  if (isCozinhaMode) {
    const todayStr = new Date().toISOString().slice(0, 10);
    return all.filter((o) => {
      if (o.status === 'Cancelado') return false;
      const isToday = o.data === todayStr;
      const isActive = o.status === 'Pendente' || o.status === 'Em Produção' || o.status === 'Embalado';
      return isToday || isActive;
    });
  }
  return dateFilter.applyFilter(all);
}

/**
 * Aplica o modo de visualização (grade ou lista).
 * @param {string} mode - 'grid' ou 'list'.
 */
function setViewMode(mode) {
  currentViewMode = mode === 'list' ? 'list' : 'grid';
  try {
    localStorage.setItem(VIEW_STORAGE_KEY, currentViewMode);
  } catch (_) {}

  if (listEl) {
    listEl.classList.remove('view-grid', 'view-list');
    listEl.classList.add(`view-${currentViewMode}`);
  }

  if (btnViewGrid && btnViewList) {
    btnViewGrid.classList.toggle('active', currentViewMode === 'grid');
    btnViewList.classList.toggle('active', currentViewMode === 'list');
  }
}

/**
 * Retorna a lista de pedidos que atende aos filtros e à busca atuais.
 * @returns {Array<Object>} Pedidos filtrados (mais recentes primeiro).
 */
function getFilteredOrders() {
  const query = searchInput ? searchInput.value.trim().toLowerCase() : '';
  const cliente = filterCliente ? filterCliente.value : '';
  const produto = filterProduto ? filterProduto.value : '';
  const status = currentStatusFilter || (filterStatus ? filterStatus.value : '');

  return getBaseOrders()
    .filter((o) => {
      // Busca instantânea: casa com cliente ou número do pedido
      if (query) {
        const matchesName = (o.cliente || '').toLowerCase().includes(query);
        const matchesNumber = String(o.numero || '').includes(query);
        if (!matchesName && !matchesNumber) return false;
      }
      if (cliente && o.cliente !== cliente) return false;
      if (produto) {
        const matchesProduct = (Array.isArray(o.itens) ? o.itens : []).some(
          (item) => item.tipoProduto === produto
        );
        if (!matchesProduct) return false;
      }
      if (status && o.status !== status) return false;
      return true;
    })
    .sort((a, b) => b.numero - a.numero); // mais recente no topo
}

/**
 * Atualiza a lista de clientes do filtro (com base nos pedidos reais).
 * Mantém a seleção atual se o valor ainda existir.
 */
function updateClienteFilter() {
  if (!filterCliente) return;
  const current = filterCliente.value;
  const clientes = [...new Set(order.getOrders().map((o) => o.cliente))].sort();
  filterCliente.innerHTML = '<option value="">Cliente: Todos</option>';
  clientes.forEach((c) => {
    if (!c) return;
    const opt = document.createElement('option');
    opt.value = c;
    opt.textContent = c;
    filterCliente.appendChild(opt);
  });
  if (clientes.includes(current)) {
    filterCliente.value = current;
  }
}

function updatePendingBadge() {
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

/**
 * Formata um resumo compacto dos itens do pedido.
 * Ex: "3 itens: 1× Fatia Cenoura, 2× Punkitos Tradicional (+1 outro)"
 * @param {Array<Object>} itens
 * @returns {string} Resumo legível
 */
function formatItemsSummary(itens = []) {
  if (!Array.isArray(itens) || itens.length === 0) return 'Nenhum item';
  const totalQtd = itens.reduce((sum, item) => sum + (Number(item.quantidade) || 0), 0);
  const firstItems = itens.slice(0, 2).map((item) => {
    const size = item.tamanho ? ` (${item.tamanho})` : '';
    const name = `${item.tipoProduto ? item.tipoProduto + ' ' : ''}${item.sabor || item.titulo || ''}`.trim();
    return `${item.quantidade}× ${name}${size}`;
  });
  const remaining = itens.length - 2;
  const remainingStr = remaining > 0 ? ` (+${remaining} ${remaining === 1 ? 'outro' : 'outros'})` : '';
  const labelQtd = `${totalQtd} ${totalQtd === 1 ? 'item' : 'itens'}`;
  return `${labelQtd}: ${firstItems.join(', ')}${remainingStr}`;
}

/**
 * Atualiza os contadores nas pílulas de filtro por status com base no modo ativo (cozinha ou dateFilter).
 */
function updateStatusPills() {
  const orders = getBaseOrders();
  const counts = {
    '': orders.length,
    'Pendente': 0,
    'Em Produção': 0,
    'Embalado': 0,
    'Concluído': 0,
    'Cancelado': 0
  };
  orders.forEach((o) => {
    const st = o.status || 'Pendente';
    if (counts[st] !== undefined) {
      counts[st]++;
    }
  });

  const setBadge = (id, count) => {
    const el = document.getElementById(id);
    if (el) el.textContent = count;
  };

  setBadge('orderPillTodos', counts['']);
  setBadge('orderPillPendente', counts['Pendente']);
  setBadge('orderPillEmProducao', counts['Em Produção']);
  setBadge('orderPillEmbalado', counts['Embalado']);
  setBadge('orderPillConcluido', counts['Concluído']);
  setBadge('orderPillCancelado', counts['Cancelado']);

  const pills = document.querySelectorAll('.order-filter-pill');
  pills.forEach((pill) => {
    const f = pill.getAttribute('data-filter') || '';
    pill.classList.toggle('active', f === currentStatusFilter);
  });
}

/**
 * Atualiza o botão global Expandir Todos / Recolher Todos.
 */
function updateToggleAllBtn() {
  if (!btnToggleAll) return;
  const filtered = getFilteredOrders();
  if (filtered.length === 0) {
    btnToggleAll.textContent = 'Expandir Todos';
    btnToggleAll.classList.remove('active');
    btnToggleAll.disabled = true;
    return;
  }
  btnToggleAll.disabled = false;
  const allCurrentExpanded = filtered.every((o) => expandedOrderIds.has(o.numero || o.id));
  allExpanded = allCurrentExpanded;
  btnToggleAll.textContent = allCurrentExpanded ? 'Recolher Todos' : 'Expandir Todos';
  btnToggleAll.classList.toggle('active', allCurrentExpanded);
}

/**
 * Atualiza dinamicamente as opções do filtro de categoria/produto conforme a brand.
 */
function updateProdutoFilter() {
  if (!filterProduto) return;
  const currentVal = filterProduto.value;
  const brandCats = brandConfig.getActiveCategories(storage.getBrandSettings()).map((c) => c.nome);
  const list = [...brandCats];
  if (currentVal && !list.includes(currentVal)) {
    list.push(currentVal);
  }
  filterProduto.innerHTML = `<option value="">Todos os produtos</option>` +
    list.map((name) => `<option value="${name}">${name}</option>`).join('');
  filterProduto.value = currentVal;
}

/**
 * Renderiza os cards de pedidos com paginação e atualiza os contadores.
 */
export function render() {
  updateCozinhaBtn();
  updateClienteFilter();
  updateProdutoFilter();
  setViewMode(currentViewMode);
  updatePendingBadge();
  updateStatusPills();

  const filtered = getFilteredOrders();
  const totalItems = filtered.length;

  if (countEl) {
    countEl.textContent = totalItems;
  }

  // Cálculo de páginas
  const totalPages = Math.max(1, Math.ceil(totalItems / ITEMS_PER_PAGE));
  if (currentPage > totalPages) {
    currentPage = totalPages;
  }
  if (currentPage < 1) {
    currentPage = 1;
  }

  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const pageOrders = filtered.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  if (listEl) {
    listEl.innerHTML = '';
    pageOrders.forEach((o) => listEl.appendChild(createCard(o)));
  }

  updateToggleAllBtn();

  if (emptyState) {
    emptyState.hidden = totalItems > 0;
    const msgEl = emptyState.querySelector('.empty-state-text');
    if (msgEl) {
      if (isCozinhaMode) {
        msgEl.textContent = 'Nenhum pedido ativo ou para entrega hoje.';
      } else {
        msgEl.textContent = 'Nenhum pedido encontrado.';
      }
    }
  }

  // Atualiza controles de paginação
  if (paginationNav) {
    if (totalItems <= ITEMS_PER_PAGE) {
      paginationNav.hidden = true;
      paginationNav.setAttribute('hidden', '');
    } else {
      paginationNav.hidden = false;
      paginationNav.removeAttribute('hidden');

      if (paginationInfo) {
        paginationInfo.textContent = `Página ${currentPage} de ${totalPages} (${totalItems} pedidos)`;
      }

      if (btnPrevPage) {
        btnPrevPage.disabled = currentPage <= 1;
      }
      if (btnNextPage) {
        btnNextPage.disabled = currentPage >= totalPages;
      }
    }
  }
}

/**
 * Cria o card de um pedido com visualização compacta inteligente e detalhes expansíveis.
 * @param {Object} o - Pedido.
 * @returns {HTMLElement} Elemento do card.
 */
function createCard(o) {
  const card = document.createElement('article');
  card.className = 'order-card';
  card.dataset.orderId = o.id;

  const orderKey = o.numero || o.id;
  const isExpanded = expandedOrderIds.has(orderKey);
  if (isExpanded) {
    card.classList.add('order-card--expanded');
  }

  if (highlightedOrderId && (highlightedOrderId === String(o.id) || highlightedOrderId === String(o.numero))) {
    card.classList.add('order-card-new');
  }

  /* Cabeçalho: número, data, badges e valor total */
  const header = document.createElement('div');
  header.className = 'order-card-header';

  const headerLeft = document.createElement('div');
  headerLeft.className = 'order-header-left';

  const number = document.createElement('span');
  number.className = 'order-number';
  number.textContent = `#${o.numero}`;

  const date = document.createElement('span');
  date.className = 'order-date';
  date.textContent = formatDate(o.data);

  headerLeft.append(number, date);

  const headerBadges = document.createElement('div');
  headerBadges.className = 'order-header-badges';

  const statusBadge = document.createElement('span');
  statusBadge.className = `badge ${String(o.status || 'Pendente').replace(/\s+/g, '-')}`;
  statusBadge.textContent = o.status || 'Pendente';
  headerBadges.appendChild(statusBadge);

  if (o.pagamento) {
    const payBadge = document.createElement('span');
    payBadge.className = 'badge payment-badge';
    payBadge.textContent = o.pagamento;
    headerBadges.appendChild(payBadge);
  }

  const itens = Array.isArray(o.itens) ? o.itens : [];
  const hasCortesia = itens.some((item) => item.cortesia);
  if (hasCortesia) {
    const cortesiaBadge = document.createElement('span');
    cortesiaBadge.className = 'badge cortesia-badge';
    cortesiaBadge.textContent = 'Cortesia';
    headerBadges.appendChild(cortesiaBadge);
  }

  if (o.desconto > 0 && !order.isCortesia(o.pagamento)) {
    const descBadge = document.createElement('span');
    descBadge.className = 'badge order-discount-pill';
    descBadge.title = `Desconto de ${formatCurrency(o.desconto)}`;
    descBadge.textContent = `Desc. -${formatCurrency(o.desconto)}`;
    headerBadges.appendChild(descBadge);
  }

  const headerTotal = document.createElement('span');
  headerTotal.className = 'order-header-total';
  headerTotal.textContent = formatCurrency(o.valorTotal);
  headerBadges.appendChild(headerTotal);

  header.append(headerLeft, headerBadges);

  /* Resumo Compacto do Card */
  const summaryWrap = document.createElement('div');
  summaryWrap.className = 'order-card-summary';

  // Linha 1 do resumo: Cliente + WhatsApp + Entrega/Retirada
  const summaryRow1 = document.createElement('div');
  summaryRow1.className = 'order-summary-row';

  const clientGroup = document.createElement('div');
  clientGroup.className = 'order-summary-client';

  const customerName = document.createElement('span');
  customerName.className = 'order-customer-name';
  customerName.textContent = o.cliente || 'Cliente não identificado';
  clientGroup.appendChild(customerName);

  if (o.contato) {
    const brandName = storage.getBrandSettings().identidade.nome || 'Punk Bolos';
    const msg = gerarMensagemPedido(o, brandName);
    const waLink = formatarWhatsappLink(o.contato, msg);
    if (waLink) {
      const waBtn = document.createElement('a');
      waBtn.href = waLink;
      waBtn.target = '_blank';
      waBtn.rel = 'noopener';
      waBtn.className = 'btn-order-wa';
      waBtn.title = `Conversar com ${o.cliente || 'Cliente'} no WhatsApp`;
      waBtn.textContent = 'WhatsApp';
      clientGroup.appendChild(waBtn);
    }
  }

  const deliveryGroup = document.createElement('div');
  deliveryGroup.className = 'order-summary-delivery';
  if (o.entrega) {
    const isRetirada = o.entrega === 'Retirada';
    const delBadge = document.createElement('span');
    delBadge.className = 'order-delivery-badge';
    delBadge.textContent = isRetirada ? 'Retirada' : (o.entrega.startsWith('Entrega') ? 'Entrega' : o.entrega);
    deliveryGroup.appendChild(delBadge);
  }

  summaryRow1.append(clientGroup, deliveryGroup);

  // Linha 2 do resumo: Resumo de itens + Tag de observação
  const summaryItems = document.createElement('div');
  summaryItems.className = 'order-summary-items';

  const itemsText = document.createElement('span');
  itemsText.className = 'order-summary-items-text';
  itemsText.textContent = formatItemsSummary(itens);
  itemsText.title = itens.map((it) => `${it.quantidade}× ${it.tipoProduto || ''} ${it.sabor || ''}`).join(', ');

  summaryItems.appendChild(itemsText);

  if (o.observacoes && String(o.observacoes).trim()) {
    const obsTag = document.createElement('span');
    obsTag.className = 'order-obs-tag';
    obsTag.textContent = 'Obs';
    obsTag.title = o.observacoes.trim();
    summaryItems.appendChild(obsTag);
  }

  // Linha 3 do resumo: Ações compactas (Avanço rápido de status + Imprimir à esquerda, Expandir à direita)
  const compactActions = document.createElement('div');
  compactActions.className = 'order-compact-actions';

  const compactActionsLeft = document.createElement('div');
  compactActionsLeft.className = 'order-compact-actions-left';

  if (o.status === 'Pendente') {
    compactActionsLeft.appendChild(
      createTextActionBtn('Iniciar Produção', () => {
        if (onAction.advance) {
          onAction.advance(o, 'Em Produção', `Pedido #${o.numero} em produção!`);
        } else {
          onAction.complete(o);
        }
      }, 'action-info')
    );
  } else if (o.status === 'Em Produção') {
    compactActionsLeft.appendChild(
      createTextActionBtn('Marcar Embalado', () => {
        if (onAction.advance) {
          onAction.advance(o, 'Embalado', `Pedido #${o.numero} embalado!`);
        } else {
          onAction.complete(o);
        }
      }, 'action-info')
    );
  } else if (o.status === 'Embalado') {
    compactActionsLeft.appendChild(
      createTextActionBtn('Concluir', () => onAction.complete(o), 'action-ok')
    );
  } else if (o.status !== 'Concluído' && o.status !== 'Cancelado') {
    compactActionsLeft.appendChild(
      createTextActionBtn('Concluir', () => onAction.complete(o), 'action-ok')
    );
  }

  const btnPrintCard = document.createElement('button');
  btnPrintCard.type = 'button';
  btnPrintCard.className = 'btn-card-print';
  btnPrintCard.textContent = 'Imprimir';
  btnPrintCard.title = `Imprimir comanda do pedido #${o.numero}`;
  btnPrintCard.addEventListener('click', (e) => {
    e.stopPropagation();
    printOrders([o]);
  });
  compactActionsLeft.appendChild(btnPrintCard);

  const btnToggleDetails = document.createElement('button');
  btnToggleDetails.type = 'button';
  btnToggleDetails.className = 'btn-order-toggle-details';
  btnToggleDetails.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
  btnToggleDetails.innerHTML = isExpanded ? 'Ocultar detalhes &#9652;' : 'Ver detalhes &#9662;';
  btnToggleDetails.title = isExpanded ? 'Ocultar detalhes deste pedido' : 'Ver todos os detalhes deste pedido';

  btnToggleDetails.addEventListener('click', (e) => {
    e.stopPropagation();
    const willExpand = !card.classList.contains('order-card--expanded');
    if (willExpand) {
      card.classList.add('order-card--expanded');
      btnToggleDetails.setAttribute('aria-expanded', 'true');
      btnToggleDetails.innerHTML = 'Ocultar detalhes &#9652;';
      btnToggleDetails.title = 'Ocultar detalhes deste pedido';
      expandedOrderIds.add(orderKey);
    } else {
      card.classList.remove('order-card--expanded');
      btnToggleDetails.setAttribute('aria-expanded', 'false');
      btnToggleDetails.innerHTML = 'Ver detalhes &#9662;';
      btnToggleDetails.title = 'Ver todos os detalhes deste pedido';
      expandedOrderIds.delete(orderKey);
    }
    updateToggleAllBtn();
  });

  compactActions.append(compactActionsLeft, btnToggleDetails);
  summaryWrap.append(summaryRow1, summaryItems, compactActions);

  /* Painel de Detalhes Expandido (order-card-details) */
  const detailsPanel = document.createElement('div');
  detailsPanel.className = 'order-card-details';

  // Entrega detalhada (com endereço completo quando aplicável)
  let deliveryEl = null;
  if (o.entrega) {
    deliveryEl = document.createElement('div');
    deliveryEl.className = 'order-delivery-box';
    const isRetirada = o.entrega === 'Retirada';
    const delBadge = document.createElement('span');
    delBadge.className = 'order-delivery-badge';
    delBadge.textContent = isRetirada ? 'Retirada' : (o.entrega.startsWith('Entrega') ? 'Entrega' : o.entrega);
    deliveryEl.appendChild(delBadge);

    if (!isRetirada && o.entrega !== 'Entrega') {
      const cleanAddress = o.entrega.replace(/^Entrega\s*\((.*)\)$/i, '$1').replace(/^Entrega\s*:\s*/i, '');
      if (cleanAddress && cleanAddress !== 'Retirada' && cleanAddress !== 'Entrega Própria' && cleanAddress !== 'Uber Cliente') {
        const delText = document.createElement('span');
        delText.textContent = cleanAddress;
        deliveryEl.appendChild(delText);
      }
    }
  }

  // Itens discriminados
  const itemsContainer = document.createElement('div');
  itemsContainer.className = 'order-items-container';

  const itemsHeader = document.createElement('div');
  itemsHeader.className = 'order-items-header';
  const totalItemsCount = itens.reduce((sum, item) => sum + (Number(item.quantidade) || 0), 0);
  itemsHeader.textContent = `Itens (${totalItemsCount})`;
  itemsContainer.appendChild(itemsHeader);

  itens.forEach((item) => {
    const itemRow = document.createElement('div');
    itemRow.className = 'order-item-entry';

    const itemInfo = document.createElement('div');
    const itemTitle = document.createElement('div');
    itemTitle.className = 'order-item-title';
    const size = item.tamanho ? ` (${item.tamanho})` : '';
    itemTitle.textContent = `${item.quantidade}× ${item.tipoProduto || ''} ${item.sabor || ''}${size}`.trim();

    itemInfo.appendChild(itemTitle);
    const modsStr = formatItemModifiers(item);
    if (modsStr) {
      const modsEl = document.createElement('div');
      modsEl.className = 'order-item-modifiers';
      modsEl.textContent = modsStr;
      itemInfo.appendChild(modsEl);
    }
    itemRow.appendChild(itemInfo);

    const itemPrice = document.createElement('div');
    itemPrice.className = 'order-item-price';
    if (item.cortesia) {
      itemPrice.textContent = 'Cortesia';
    } else {
      const subtotal = order.itemEffectiveUnitPrice(item) * (Number(item.quantidade) || 0);
      itemPrice.textContent = formatCurrency(subtotal);
    }
    itemRow.appendChild(itemPrice);

    itemsContainer.appendChild(itemRow);
  });

  // Observações / Personalização
  let obsEl = null;
  if (o.observacoes && String(o.observacoes).trim()) {
    obsEl = document.createElement('div');
    obsEl.className = 'order-obs-box';

    const obsTitle = document.createElement('div');
    obsTitle.className = 'order-obs-title';
    obsTitle.textContent = 'Observações / Personalização';

    const obsText = document.createElement('div');
    obsText.textContent = o.observacoes.trim();

    obsEl.append(obsTitle, obsText);
  }

  // Rodapé expandido com ações secundárias de gestão
  const footer = document.createElement('div');
  footer.className = 'order-card-footer';

  const totalWrap = document.createElement('div');
  totalWrap.className = 'order-total-wrap';

  if (o.desconto > 0 && !order.isCortesia(o.pagamento)) {
    const subVal = (Number(o.valorTotal) || 0) + (Number(o.desconto) || 0);
    const subDesc = document.createElement('span');
    subDesc.className = 'order-subtotal-hint';
    subDesc.textContent = `Sub: ${formatCurrency(subVal)} | Desc: -${formatCurrency(o.desconto)}`;
    totalWrap.appendChild(subDesc);
  }

  const totalLabel = document.createElement('span');
  totalLabel.className = 'order-total-label';
  totalLabel.textContent = 'Valor Total';

  const value = document.createElement('span');
  value.className = 'order-value';
  value.textContent = formatCurrency(o.valorTotal);

  totalWrap.append(totalLabel, value);

  const actions = document.createElement('div');
  actions.className = 'order-card-actions';

  actions.appendChild(createTextActionBtn('Editar', () => onAction.edit(o)));
  actions.appendChild(createTextActionBtn('Duplicar', () => duplicate(o)));

  if (o.status !== 'Cancelado') {
    actions.appendChild(
      createTextActionBtn('Cancelar', () => onAction.cancel(o), 'action-danger')
    );
  }

  actions.appendChild(
    createTextActionBtn('Excluir', () => remove(o), 'action-danger')
  );

  footer.append(totalWrap, actions);

  if (deliveryEl) {
    detailsPanel.appendChild(deliveryEl);
  }
  detailsPanel.appendChild(itemsContainer);
  if (obsEl) {
    detailsPanel.appendChild(obsEl);
  }
  detailsPanel.appendChild(footer);

  // Montagem final do card
  card.append(header, summaryWrap, detailsPanel);
  return card;
}

/**
 * Cria um botão de ação com rótulo em texto puro.
 * @param {string} label - Rótulo do botão.
 * @param {Function} onClick - Handler de clique.
 * @param {string} [variant] - 'action-ok' ou 'action-danger'.
 * @returns {HTMLButtonElement} Botão criado.
 */
function createTextActionBtn(label, onClick, variant = '') {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `btn-card-action ${variant}`.trim();
  btn.textContent = label;
  btn.addEventListener('click', onClick);
  return btn;
}

/**
 * Imprime um ou múltiplos pedidos formatados para comanda/recibo.
 * @param {Array<Object>} ordersList - Lista de pedidos a serem impressos.
 */
export function printOrders(ordersList = []) {
  if (!printContainer) return;
  if (!Array.isArray(ordersList) || ordersList.length === 0) {
    showToast('Nenhum pedido selecionado para impressão.', 'warn');
    return;
  }

  const htmlTickets = ordersList
    .map((o) => {
      const itens = Array.isArray(o.itens) ? o.itens : [];
      const itemsRows = itens
        .map((it) => {
          const size = it.tamanho ? ` (${it.tamanho})` : '';
          const mods = formatItemModifiers(it);
          const modsHtml = mods ? `<div class="print-td-mods">${mods}</div>` : '';
          const price = it.cortesia
            ? 'Cortesia'
            : formatCurrency(order.itemEffectiveUnitPrice(it) * (Number(it.quantidade) || 0));
          return `
            <tr>
              <td class="print-td-qtd">${it.quantidade}×</td>
              <td class="print-td-desc"><strong>${it.tipoProduto || ''}</strong> ${it.sabor || ''}${size}${modsHtml}</td>
              <td class="print-td-val">${price}</td>
            </tr>
          `;
        })
        .join('');

      const obsBlock =
        o.observacoes && String(o.observacoes).trim()
          ? `<div class="print-ticket-obs"><strong>Observações / Personalização:</strong><p>${String(
              o.observacoes
            ).trim()}</p></div>`
          : '';

      const entregaBlock = o.entrega ? `<div><strong>Entrega:</strong> ${o.entrega}</div>` : '';

      const brandCfg = storage.getBrandSettings();
      const ticketBrandName = (brandCfg.identidade.nome || 'Punk Bolos').toUpperCase();
      const ticketFooterNote = brandCfg.identidade.rodapeComanda
        ? `<div style="margin-top: 6px; font-size: 0.78rem; color: #555; text-align: center;">${brandCfg.identidade.rodapeComanda}</div>`
        : '';

      return `
        <div class="print-ticket">
          <div class="print-ticket-header">
            <div class="print-ticket-brand">${ticketBrandName}</div>
            <div class="print-ticket-order-num">PEDIDO #${o.numero}</div>
            <div class="print-ticket-date">Data: ${formatDate(o.data)} | Status: ${o.status || 'Pendente'}</div>
          </div>

          <div class="print-ticket-customer">
            <div><strong>Cliente:</strong> ${o.cliente || '—'}</div>
            ${o.contato ? `<div><strong>Contato:</strong> ${o.contato}</div>` : ''}
            ${entregaBlock}
          </div>

          <div class="print-ticket-items">
            <div class="print-items-title">ITENS DO PEDIDO</div>
            <table class="print-table">
              <tbody>
                ${itemsRows}
              </tbody>
            </table>
          </div>

          ${obsBlock}

          <div class="print-ticket-footer">
            <div><strong>Pagamento:</strong> ${o.pagamento || 'PIX'}</div>
            ${
              o.desconto > 0 && !order.isCortesia(o.pagamento)
                ? `<div style="font-size: 0.85rem; color: #444; margin-top: 4px;">
                     Subtotal: ${formatCurrency((Number(o.valorTotal) || 0) + (Number(o.desconto) || 0))} | Desconto: -${formatCurrency(o.desconto)}
                   </div>`
                : ''
            }
            <div class="print-ticket-total">TOTAL: ${formatCurrency(o.valorTotal)}</div>
            ${ticketFooterNote}
          </div>
        </div>
      `;
    })
    .join('');

  printContainer.innerHTML = htmlTickets;
  window.print();
}

/**
 * Imprime o Resumo Consolidado de Cozinha (total por produto/sabor e observações).
 * @param {Array<Object>} ordersList - Lista de pedidos a consolidar.
 */
export function printKitchenSummary(ordersList = []) {
  if (!printContainer) return;
  if (!Array.isArray(ordersList) || ordersList.length === 0) {
    showToast('Nenhum pedido filtrado para imprimir.', 'warn');
    return;
  }

  // Filtra apenas pedidos não cancelados
  const activeOrders = ordersList.filter((o) => o.status !== 'Cancelado');
  if (activeOrders.length === 0) {
    showToast('Nenhum pedido ativo para consolidar na cozinha.', 'warn');
    return;
  }

  // Agrega itens por chave única (tipoProduto, tamanho, sabor)
  const itemsMap = new Map();
  let totalItens = 0;
  const observacoes = [];

  activeOrders.forEach((o) => {
    const orderNum = o.numero ? `#${o.numero}` : 'Pedido';
    const clientName = o.cliente || 'Cliente';

    // Observações do pedido
    if (o.observacoes && String(o.observacoes).trim()) {
      observacoes.push({
        origem: `${orderNum} (${clientName})`,
        texto: String(o.observacoes).trim(),
      });
    }

    const items = Array.isArray(o.itens) ? o.itens : [];
    items.forEach((it) => {
      const tipo = it.tipoProduto || 'Outro';
      const sabor = it.sabor || it.titulo || 'Padrão';
      const tamanho = it.tamanho || '';
      const qtd = Number(it.quantidade) || 1;
      totalItens += qtd;

      const key = `${tipo}__${tamanho}__${sabor}`;
      if (!itemsMap.has(key)) {
        itemsMap.set(key, {
          tipo,
          sabor,
          tamanho,
          quantidade: 0,
        });
      }
      itemsMap.get(key).quantidade += qtd;
    });
  });

  // Converte para array e ordena por tipo e quantidade descrescente
  const aggregatedItems = [...itemsMap.values()].sort((a, b) => {
    if (a.tipo !== b.tipo) return a.tipo.localeCompare(b.tipo);
    return b.quantidade - a.quantidade;
  });

  const range = dateFilter.getRange();
  const periodoTxt = range.from || range.to
    ? `Período: ${formatDate(range.from) || 'início'} até ${formatDate(range.to) || 'hoje'}`
    : `Data de Emissão: ${new Date().toLocaleDateString('pt-BR')} às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;

  const rowsHtml = aggregatedItems
    .map((it) => {
      const tamStr = it.tamanho ? ` <span style="font-size:0.85em; opacity:0.85;">(${it.tamanho})</span>` : '';
      return `
        <tr>
          <td style="padding: 6px 8px; border-bottom: 1px solid #ddd; font-weight: 700;">${it.sabor}${tamStr}</td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #ddd; text-transform: uppercase; font-size: 0.8em;">${it.tipo}</td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #ddd; text-align: right; font-size: 1.1em; font-weight: 800;">${it.quantidade} un</td>
        </tr>
      `;
    })
    .join('');

  const obsHtml = observacoes.length > 0
    ? `
      <div style="margin-top: 14px; padding-top: 10px; border-top: 2px dashed #333;">
        <div style="font-weight: 800; font-size: 0.85rem; text-transform: uppercase; margin-bottom: 6px;">Observações e Personalizações</div>
        <ul style="margin: 0; padding-left: 16px; font-size: 0.85rem; line-height: 1.4;">
          ${observacoes.map((ob) => `<li><strong>${ob.origem}:</strong> ${ob.texto}</li>`).join('')}
        </ul>
      </div>
    `
    : '';

  const kitchenBrandCfg = storage.getBrandSettings();
  const kitchenBrandName = (kitchenBrandCfg && kitchenBrandCfg.identidade && kitchenBrandCfg.identidade.nome) || 'Punk Bolos';
  const isConfeitaria = brandConfig.getBrandSegment(kitchenBrandCfg) === 'confeitaria';

  const html = `
    <div class="print-ticket" style="font-family: monospace, sans-serif; max-width: 480px; margin: 0 auto; padding: 12px; border: 1px solid #000; background: #fff; color: #000;">
      <div style="text-align: center; border-bottom: 2px solid #000; padding-bottom: 8px; margin-bottom: 10px;">
        <h2 style="margin: 0 0 4px; font-size: 1.15rem; font-weight: 900; text-transform: uppercase;">${kitchenBrandName.toUpperCase()} — RESUMO DE COZINHA</h2>
        <div style="font-size: 0.8rem; font-weight: 600;">${periodoTxt}</div>
        <div style="font-size: 0.85rem; margin-top: 4px; font-weight: 700;">${activeOrders.length} Pedidos Ativos · ${totalItens} Unidades no Total</div>
      </div>

      <div style="font-weight: 800; font-size: 0.85rem; text-transform: uppercase; margin-bottom: 6px;">ITENS CONSOLIDADOS A PREPARAR</div>
      <table style="width: 100%; border-collapse: collapse; font-size: 0.9rem;">
        <thead>
          <tr style="border-bottom: 1.5px solid #000; text-align: left; font-size: 0.75rem; text-transform: uppercase;">
            <th style="padding: 4px 8px;">${isConfeitaria ? 'Produto / Sabor' : 'Produto'}</th>
            <th style="padding: 4px 8px;">Tipo</th>
            <th style="padding: 4px 8px; text-align: right;">Qtd</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      ${obsHtml}

      <div style="text-align: center; margin-top: 14px; padding-top: 8px; border-top: 1px solid #ccc; font-size: 0.75rem; color: #555;">
        Gerado pelo Sistema ${kitchenBrandName}
      </div>
    </div>
  `;

  printContainer.innerHTML = html;
  window.print();
}

/**
 * Duplica um pedido (novo número, status Pendente) e re-renderiza.
 * @param {Object} o - Pedido a duplicar.
 */
function duplicate(o) {
  const orders = order.getOrders();
  const newNumber = order.nextOrderNumber(orders);
  orders.push(order.duplicateOrder(o, newNumber));
  storage.save(orders);
  render();
  onChange();
  showToast(`Pedido #${o.numero} duplicado como #${newNumber}`);
}

/**
 * Exclui um pedido com confirmação.
 * @param {Object} o - Pedido a excluir.
 */
async function remove(o) {
  const confirmed = window.confirm(`Excluir o pedido #${o.numero} (${o.cliente})?`);
  if (!confirmed) return;

  try {
    await storage.deleteOrder(o.id);
    if (o && o.status === 'Concluído') {
      inventoryFlow.revertForOrder(o);
    }
    render();
    onChange();
    showToast(`Pedido #${o.numero} excluído`);
  } catch (err) {
    showToast(`Erro ao excluir pedido: ${err && err.message ? err.message : 'Falha na conexão'}`, 'error');
  }
}

/* ---------- Eventos ---------- */
const resetAndRender = () => {
  currentPage = 1;
  render();
};

if (searchInput) {
  searchInput.addEventListener('input', resetAndRender);
}

if (filterCliente) {
  filterCliente.addEventListener('change', resetAndRender);
}

if (filterProduto) {
  filterProduto.addEventListener('change', resetAndRender);
}

if (filterStatus) {
  filterStatus.addEventListener('change', () => {
    currentStatusFilter = filterStatus.value || '';
    resetAndRender();
  });
}

if (orderStatusFilters) {
  orderStatusFilters.addEventListener('click', (e) => {
    const pill = e.target.closest('.order-filter-pill');
    if (!pill) return;
    currentStatusFilter = pill.getAttribute('data-filter') || '';
    if (filterStatus) {
      filterStatus.value = currentStatusFilter;
    }
    resetAndRender();
  });
}

if (btnToggleAll) {
  btnToggleAll.addEventListener('click', () => {
    const filtered = getFilteredOrders();
    if (filtered.length === 0) return;
    allExpanded = !allExpanded;
    if (allExpanded) {
      filtered.forEach((o) => expandedOrderIds.add(o.numero || o.id));
    } else {
      expandedOrderIds.clear();
    }
    render();
  });
}

if (btnViewGrid) {
  btnViewGrid.addEventListener('click', () => {
    setViewMode('grid');
  });
}

if (btnViewList) {
  btnViewList.addEventListener('click', () => {
    setViewMode('list');
  });
}

if (btnPrevPage) {
  btnPrevPage.addEventListener('click', () => {
    if (currentPage > 1) {
      currentPage--;
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });
}

if (btnNextPage) {
  btnNextPage.addEventListener('click', () => {
    currentPage++;
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
}

if (btnImprimirPedidos) {
  btnImprimirPedidos.addEventListener('click', () => {
    const list = getFilteredOrders();
    if (!list || list.length === 0) {
      showToast('Nenhum pedido filtrado para imprimir.', 'warn');
      return;
    }
    printOrders(list);
  });
}

if (btnImprimirCozinha) {
  btnImprimirCozinha.addEventListener('click', () => {
    const list = getFilteredOrders();
    if (!list || list.length === 0) {
      showToast('Nenhum pedido filtrado para consolidar.', 'warn');
      return;
    }
    printKitchenSummary(list);
  });
}

if (btnOrderCozinha) {
  btnOrderCozinha.addEventListener('click', () => {
    isCozinhaMode = !isCozinhaMode;
    try {
      localStorage.setItem(COZINHA_STORAGE_KEY, String(isCozinhaMode));
    } catch (_) {}
    updateCozinhaBtn();
    resetAndRender();
  });
}

