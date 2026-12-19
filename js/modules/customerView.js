/* ============================================================
   CUSTOMERVIEW.JS — Tela de Gestão de Clientes & CRM
   ------------------------------------------------------------
   Renderiza a aba "Clientes":
   - Cards de indicadores gerais (total, aniversários, VIPs, inativos)
   - Painel de Ação Rápida de Aniversariantes com CTA para WhatsApp
   - Tabela de clientes com busca instantânea, filtros e paginação
   - Modal personalizado de exclusão de clientes
   - Visual padronizado em texto limpo (sem emojis)
   ============================================================ */

import * as storage from './storage.js';
import * as brandConfig from './brandConfig.js';
import * as service from './customerService.js';
import * as customerForm from './customerForm.js';
import * as orderForm from './orderForm.js';
import { formatCurrency, formatDate } from '../utils/money.js';
import { showToast } from './toast.js';

function getBrandCtx() {
  const settings = storage.getBrandSettings();
  return {
    brandName: (settings && settings.identidade && settings.identidade.nome) || 'Punk Bolos',
    segmento: brandConfig.getBrandSegment(settings),
  };
}

let changeListener = null;
let currentSearch = '';
let currentFilter = 'todos'; // 'todos' | 'aniversariantes' | 'vips' | 'inativos' | 'fidelidade'
let customerCurrentPage = 1;
const CUSTOMERS_PER_PAGE = 10;
let customerToDelete = null;

/** Registra listener para notificar o app sobre mudanças. */
export function setChangeListener(listener) {
  changeListener = listener;
}

function notifyChange() {
  if (typeof changeListener === 'function') {
    changeListener();
  }
}

/** Abre o modal de confirmação de exclusão do cliente. */
function openCustomerDeleteModal(customer) {
  customerToDelete = customer;
  const modal = document.getElementById('customerDeleteModal');
  const descEl = document.getElementById('customerDeleteModalDesc');
  if (descEl) {
    descEl.textContent = `Tem certeza de que deseja excluir o cadastro de "${customer.nome}"? Esta ação removerá o cliente e não pode ser desfeita.`;
  }
  if (modal) {
    modal.classList.add('open');
    document.body.classList.add('modal-open');
  }
}

/** Fecha o modal de confirmação de exclusão do cliente. */
function closeCustomerDeleteModal() {
  customerToDelete = null;
  const modal = document.getElementById('customerDeleteModal');
  if (modal) {
    modal.classList.remove('open');
    document.body.classList.remove('modal-open');
  }
}

/** Confirma a exclusão do cliente. */
async function confirmCustomerDelete() {
  if (!customerToDelete) return;
  const c = customerToDelete;

  try {
    await storage.deleteCustomer(c.id);
    closeCustomerDeleteModal();
    showToast('Cliente excluído com sucesso.');
    render();
    notifyChange();
  } catch (err) {
    showToast(`Erro ao excluir cliente: ${err && err.message ? err.message : 'Falha na conexão'}`, 'error');
  }
}

/** Abre o modal de perfil e histórico detalhado (Timeline) do cliente. */
export function abrirHistoricoCliente(customer) {
  if (!customer) return;
  const fullCustomer = storage.getCustomerById(customer.id) || customer;
  const orders = storage.getAll();
  const hist = service.obterHistoricoCliente(fullCustomer.nome, orders);

  const modal = document.getElementById('modalCustomerHistory');
  if (!modal) return;

  // Cabeçalho
  const titleEl = document.getElementById('custHistTitle');
  const badgesEl = document.getElementById('custHistBadges');
  if (titleEl) titleEl.textContent = fullCustomer.nome;

  if (badgesEl) {
    let badgesHtml = '';
    const metricas = service.clientesComMetricas([fullCustomer], orders)[0];
    if (metricas?.isVIP) badgesHtml += '<span class="badge badge-vip">VIP</span> ';
    if (metricas?.temRecompensaFidelidade) badgesHtml += '<span class="badge badge-fidelidade badge-fidelidade-ready">Brinde Pronto</span> ';
    if (metricas?.isInativo) badgesHtml += '<span class="badge badge-inativo">Inativo</span> ';
    if (metricas?.diasParaAniversario !== null && metricas?.diasParaAniversario <= 15) {
      badgesHtml += `<span class="badge badge-niver">Níver (${metricas.diasParaAniversario}d)</span> `;
    }
    badgesEl.innerHTML = badgesHtml;
  }

  // Cartão de Perfil (Contato & Endereço)
  const phoneEl = document.getElementById('custHistPhone');
  const waBtn = document.getElementById('custHistWaBtn');
  const niverEl = document.getElementById('custHistNiver');
  const enderecoEl = document.getElementById('custHistEndereco');
  const obsEl = document.getElementById('custHistObs');

  if (phoneEl) phoneEl.textContent = fullCustomer.contato || '—';
  if (waBtn) {
    const waLink = service.formatarWhatsappLink(fullCustomer.contato, `Olá ${fullCustomer.nome}! Tudo bem?`);
    if (waLink) {
      waBtn.href = waLink;
      waBtn.style.display = 'inline-flex';
    } else {
      waBtn.style.display = 'none';
    }
  }

  if (niverEl) niverEl.textContent = service.formatarDataAniversario(fullCustomer.dataNascimento);
  if (enderecoEl) enderecoEl.textContent = fullCustomer.endereco || '—';
  if (obsEl) obsEl.textContent = fullCustomer.observacoes || 'Nenhuma preferência cadastrada';

  // Banner de Inatividade / Resgate
  const inativoBanner = document.getElementById('custHistInativoBanner');
  const diasInativoEl = document.getElementById('custHistDiasInativo');
  const btnResgate = document.getElementById('custHistBtnResgate');
  const isInativo = hist.totalPedidos > 0 && hist.diasSemComprar !== null && hist.diasSemComprar > 60;

  if (inativoBanner) {
    if (isInativo) {
      inativoBanner.hidden = false;
      if (diasInativoEl) diasInativoEl.textContent = hist.diasSemComprar;
      if (btnResgate) {
        const { brandName, segmento } = getBrandCtx();
        const msgResgate = service.gerarMensagemResgateInativo(fullCustomer, hist.saborFavorito || fullCustomer.ultimoSabor, brandName, segmento);
        const waLinkResgate = service.formatarWhatsappLink(fullCustomer.contato, msgResgate);
        if (waLinkResgate) {
          btnResgate.href = waLinkResgate;
          btnResgate.style.display = 'inline-flex';
        } else {
          btnResgate.style.display = 'none';
        }
      }
    } else {
      inativoBanner.hidden = true;
    }
  }

  // Cartão Fidelidade Digital
  const loyaltyCard = document.getElementById('custHistLoyaltyCard');
  const loyaltySubtitle = document.getElementById('custLoyaltySubtitle');
  const loyaltyBadge = document.getElementById('custLoyaltyBadge');
  const loyaltyStamps = document.getElementById('custLoyaltyStamps');
  const loyaltyProgressBar = document.getElementById('custLoyaltyProgressBar');
  const loyaltyProgressPct = document.getElementById('custLoyaltyProgressPct');
  const loyaltyCycles = document.getElementById('custLoyaltyCycles');
  const loyaltyWaBtn = document.getElementById('custLoyaltyWaBtn');

  const fid = hist.fidelidade || service.calcularFidelidade(hist.totalPedidos);

  if (loyaltyCard) {
    if (loyaltySubtitle) {
      loyaltySubtitle.textContent = fid.temRecompensaDisponivel
        ? `Recompensa disponível para resgate! (${fid.totalPedidos} pedidos acumulados)`
        : `${fid.selosPreenchidos} de ${fid.meta} pedidos preenchidos`;
    }

    if (loyaltyBadge) {
      if (fid.temRecompensaDisponivel) {
        loyaltyBadge.className = 'badge badge-loyalty badge-loyalty-ready';
        loyaltyBadge.textContent = 'Resgatar Brinde!';
      } else if (fid.faltaApenasUm) {
        loyaltyBadge.className = 'badge badge-loyalty badge-loyalty-ready';
        loyaltyBadge.textContent = 'Falta 1 pedido!';
      } else {
        loyaltyBadge.className = 'badge badge-loyalty';
        loyaltyBadge.textContent = `Faltam ${fid.faltam}`;
      }
    }

    if (loyaltyStamps) {
      loyaltyStamps.innerHTML = '';
      for (let i = 1; i <= fid.meta; i++) {
        const isFilled = i <= fid.selosPreenchidos;
        const isReward = i === fid.meta;
        const stampEl = document.createElement('div');
        stampEl.className = `loyalty-stamp${isFilled ? ' filled' : ''}${isReward ? ' reward' : ''}`;
        stampEl.title = isReward ? (isFilled ? 'Recompensa conquistada!' : '10º pedido = Brinde Especial') : `Pedido #${i}`;
        const icon = isReward ? (isFilled ? '★' : '☆') : (isFilled ? '✓' : '○');
        stampEl.innerHTML = `<span>${icon}</span><span class="loyalty-stamp-num">${i}</span>`;
        loyaltyStamps.appendChild(stampEl);
      }
    }

    if (loyaltyProgressBar) loyaltyProgressBar.style.width = `${fid.progressoPct}%`;
    if (loyaltyProgressPct) loyaltyProgressPct.textContent = `${fid.progressoPct}%`;
    if (loyaltyCycles) {
      loyaltyCycles.textContent = `${fid.ciclosCompletados} ${fid.ciclosCompletados === 1 ? 'recompensa resgatada' : 'recompensas resgatadas'}`;
    }

    if (loyaltyWaBtn) {
      const { brandName } = getBrandCtx();
      const waFidMsg = service.gerarMensagemFidelidade(fullCustomer, fid, brandName);
      const waFidLink = service.formatarWhatsappLink(fullCustomer.contato, waFidMsg);
      if (waFidLink) {
        loyaltyWaBtn.href = waFidLink;
        loyaltyWaBtn.style.display = 'inline-flex';
      } else {
        loyaltyWaBtn.style.display = 'none';
      }
    }
  }

  // Cards de Métricas
  const ltvEl = document.getElementById('custStatLtv');
  const pedidosEl = document.getElementById('custStatPedidos');
  const ticketEl = document.getElementById('custStatTicket');
  const favoritoEl = document.getElementById('custStatFavorito');

  if (ltvEl) ltvEl.textContent = formatCurrency(hist.totalGasto);
  if (pedidosEl) pedidosEl.textContent = hist.totalPedidos;
  if (ticketEl) ticketEl.textContent = formatCurrency(hist.ticketMedio);
  if (favoritoEl) favoritoEl.textContent = hist.saborFavorito || '—';

  // Lista de Timeline
  const timelineEl = document.getElementById('custHistTimeline');
  const emptyEl = document.getElementById('custHistEmpty');

  if (timelineEl) {
    timelineEl.innerHTML = '';
    if (hist.pedidos.length === 0) {
      if (emptyEl) emptyEl.hidden = false;
    } else {
      if (emptyEl) emptyEl.hidden = true;
      hist.pedidos.forEach((p) => {
        const card = document.createElement('div');
        const statusClass = `status-${(p.status || 'Pendente').replace(/\s+/g, '-')}`;
        card.className = `cust-timeline-card ${statusClass}`;

        const itensHtml = (Array.isArray(p.itens) ? p.itens : []).map((item) => {
          const qtd = item.quantidade || 1;
          const tipo = item.tipoProduto || 'Produto';
          const tam = item.tamanho ? ` (${item.tamanho})` : '';
          const sabor = item.sabor ? ` - ${item.sabor}` : '';
          const totalItem = (Number(item.quantidade) || 1) * (Number(item.valorUnitario) || 0);
          const valorStr = item.cortesia ? 'Cortesia' : formatCurrency(totalItem);
          return `<li class="timeline-item-row">
            <span class="timeline-item-desc">• ${qtd}x ${escapeHtml(tipo)}${escapeHtml(tam)}${escapeHtml(sabor)}</span>
            <span class="timeline-item-price">${valorStr}</span>
          </li>`;
        }).join('');

        card.innerHTML = `
          <div class="timeline-card-header">
            <div class="timeline-card-meta">
              <strong class="timeline-order-num">Pedido #${p.numero}</strong>
              <span class="timeline-order-date">${formatDate(p.data)}</span>
            </div>
            <span class="badge ${(p.status || 'Pendente').replace(/\s+/g, '-')}">${escapeHtml(p.status || 'Pendente')}</span>
          </div>
          <ul class="timeline-items-list">
            ${itensHtml || '<li class="timeline-item-row"><span class="timeline-item-desc">• Pedido especial</span></li>'}
          </ul>
          <div class="timeline-card-footer">
            <span class="timeline-card-total">Total: ${formatCurrency(p.valorTotal)}</span>
            <div class="timeline-card-tags">
              ${p.entrega ? `<span>${escapeHtml(p.entrega)}</span>` : ''}
              ${p.pagamento ? `<span>${escapeHtml(p.pagamento)}</span>` : ''}
            </div>
          </div>
        `;

        timelineEl.appendChild(card);
      });
    }
  }

  // Ações nos botões do modal
  const btnNewOrder = document.getElementById('btnNewOrderForCustomer');
  if (btnNewOrder) {
    btnNewOrder.onclick = () => {
      fecharHistoricoCliente();
      orderForm.openNew({ cliente: fullCustomer.nome, contato: fullCustomer.contato });
    };
  }

  const btnEdit = document.getElementById('btnEditFromHistory');
  if (btnEdit) {
    btnEdit.onclick = () => {
      fecharHistoricoCliente();
      customerForm.openEdit(fullCustomer);
    };
  }

  modal.classList.add('open');
  document.body.classList.add('modal-open');
}

/** Fecha o modal de histórico do cliente. */
export function fecharHistoricoCliente() {
  const modal = document.getElementById('modalCustomerHistory');
  if (modal) modal.classList.remove('open');
  document.body.classList.remove('modal-open');
}

/** Renderiza os cards de métricas no topo da tela. */
function renderStats(metrics) {
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setVal('cust-stat-total', metrics.totalClientes);
  setVal('cust-stat-aniversarios', metrics.aniversariantesProximos);
  setVal('cust-stat-vips', metrics.totalVips);
  setVal('cust-stat-inativos', metrics.totalInativos);
  setVal('cust-stat-ltv', formatCurrency(metrics.ticketMedioLtv));
}

/** Renderiza a seção de aniversariantes próximos com botão WhatsApp. */
function renderAniversariantes(aniversariantes) {
  const container = document.getElementById('customerBirthdaysContainer');
  const section = document.getElementById('customerBirthdaysSection');
  if (!container || !section) return;

  if (aniversariantes.length === 0) {
    section.hidden = true;
    container.innerHTML = '';
    return;
  }

  section.hidden = false;
  container.innerHTML = '';

  aniversariantes.forEach((c) => {
    const card = document.createElement('div');
    card.className = 'customer-birthday-card';

    let badgeText = '';
    let badgeClass = 'birthday-badge';
    if (c.diasRestantes === 0) {
      badgeText = 'Hoje!';
      badgeClass += ' birthday-badge-today';
    } else if (c.diasRestantes === 1) {
      badgeText = 'Amanhã!';
      badgeClass += ' birthday-badge-soon';
    } else {
      badgeText = `Em ${c.diasRestantes} dias`;
    }

    const niverFormatado = service.formatarDataAniversario(c.dataNascimento);
    const { brandName, segmento } = getBrandCtx();
    const msg = service.gerarMensagemAniversario(c, c.ultimoSabor, brandName, segmento);
    const waLink = service.formatarWhatsappLink(c.contato, msg);

    card.innerHTML = `
      <div class="birthday-card-header">
        <div class="birthday-card-info">
          <strong class="birthday-name" style="cursor:pointer;" title="Ver histórico">${escapeHtml(c.nome)}</strong>
          <span class="birthday-date">${niverFormatado}</span>
        </div>
        <span class="${badgeClass}">${badgeText}</span>
      </div>
      <div class="birthday-card-body">
        ${
          c.ultimoSabor
            ? `<span class="birthday-flavor">Último pedido: <strong>${escapeHtml(c.ultimoSabor)}</strong></span>`
            : `<span class="birthday-flavor">Nenhum pedido registrado ainda</span>`
        }
      </div>
      <div class="birthday-card-actions">
        ${
          waLink
            ? `<a href="${waLink}" target="_blank" rel="noopener" class="btn-whatsapp" title="Enviar sugestão no WhatsApp">
                Enviar Mensagem no WhatsApp
              </a>`
            : `<span class="text-muted text-sm">Sem WhatsApp cadastrado</span>`
        }
      </div>
    `;

    const nameBtn = card.querySelector('.birthday-name');
    if (nameBtn) {
      nameBtn.addEventListener('click', () => abrirHistoricoCliente(c));
    }

    container.appendChild(card);
  });
}

/** Renderiza a seção de clientes inativos (> 60 dias) com botão WhatsApp de resgate. */
function renderInativos(inativos) {
  const container = document.getElementById('customerInativosContainer');
  const section = document.getElementById('customerInativosSection');
  if (!container || !section) return;

  if (inativos.length === 0) {
    section.hidden = true;
    container.innerHTML = '';
    return;
  }

  section.hidden = false;
  container.innerHTML = '';

  inativos.forEach((c) => {
    const card = document.createElement('div');
    card.className = 'customer-inativo-card';

    const { brandName, segmento } = getBrandCtx();
    const msg = service.gerarMensagemResgateInativo(c, c.ultimoSabor, brandName, segmento);
    const waLink = service.formatarWhatsappLink(c.contato, msg);

    card.innerHTML = `
      <div class="inativo-card-header">
        <div class="inativo-card-info">
          <strong class="inativo-name" style="cursor:pointer;" title="Ver histórico">${escapeHtml(c.nome)}</strong>
          <span class="text-muted text-sm">${c.contato || 'Sem telefone'}</span>
        </div>
        <span class="inativo-badge">${c.diasSemComprar}d sem pedir</span>
      </div>
      <div class="inativo-card-body">
        <span>Total gasto: <strong>${formatCurrency(c.totalGasto)}</strong> (${c.totalPedidos} ${c.totalPedidos === 1 ? 'pedido' : 'pedidos'})</span>
        ${
          c.ultimoSabor
            ? `<span>Último pedido: <strong>${escapeHtml(c.ultimoSabor)}</strong> (${formatDate(c.ultimoPedidoData)})</span>`
            : `<span>Último pedido: ${formatDate(c.ultimoPedidoData)}</span>`
        }
      </div>
      <div class="inativo-card-actions">
        ${
          waLink
            ? `<a href="${waLink}" target="_blank" rel="noopener" class="btn-resgate-wa" title="Enviar mensagem de saudades no WhatsApp">
                Enviar Mensagem de Saudades
              </a>`
            : `<span class="text-muted text-sm">Sem WhatsApp cadastrado</span>`
        }
      </div>
    `;

    const nameBtn = card.querySelector('.inativo-name');
    if (nameBtn) {
      nameBtn.addEventListener('click', () => abrirHistoricoCliente(c));
    }

    container.appendChild(card);
  });
}

/** Renderiza a tabela de clientes com busca, filtros e paginação aplicados. */
function renderTable(clientesEnriquecidos) {
  const tbody = document.getElementById('customersTableBody');
  const emptyState = document.getElementById('customersEmptyState');
  const paginationNav = document.getElementById('customerPagination');
  const btnPrev = document.getElementById('btnCustPrevPage');
  const btnNext = document.getElementById('btnCustNextPage');
  const pageInfo = document.getElementById('custPaginationInfo');

  if (!tbody) return;

  tbody.innerHTML = '';

  // 1. Filtragem por busca
  const query = currentSearch.trim().toLowerCase();
  let filtrados = clientesEnriquecidos.filter((c) => {
    if (!query) return true;
    const nome = String(c.nome || '').toLowerCase();
    const contato = String(c.contato || '').toLowerCase();
    const endereco = String(c.endereco || '').toLowerCase();
    const obs = String(c.observacoes || '').toLowerCase();
    return nome.includes(query) || contato.includes(query) || endereco.includes(query) || obs.includes(query);
  });

  // 2. Filtragem por pílula de status
  if (currentFilter === 'aniversariantes') {
    filtrados = filtrados.filter((c) => c.diasParaAniversario !== null && c.diasParaAniversario >= 0 && c.diasParaAniversario <= 30);
  } else if (currentFilter === 'vips') {
    filtrados = filtrados.filter((c) => c.isVIP);
  } else if (currentFilter === 'inativos') {
    filtrados = filtrados.filter((c) => c.isInativo);
  } else if (currentFilter === 'fidelidade') {
    filtrados = filtrados.filter((c) => c.temRecompensaFidelidade);
  }

  if (filtrados.length === 0) {
    if (emptyState) emptyState.hidden = false;
    if (paginationNav) paginationNav.hidden = true;
    return;
  }
  if (emptyState) emptyState.hidden = true;

  // Ordena por nome alfabético
  filtrados.sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));

  // Paginação
  const totalPages = Math.ceil(filtrados.length / CUSTOMERS_PER_PAGE) || 1;
  if (customerCurrentPage > totalPages) customerCurrentPage = totalPages;
  if (customerCurrentPage < 1) customerCurrentPage = 1;

  const startIdx = (customerCurrentPage - 1) * CUSTOMERS_PER_PAGE;
  const pageItems = filtrados.slice(startIdx, startIdx + CUSTOMERS_PER_PAGE);

  pageItems.forEach((c) => {
    const tr = document.createElement('tr');
    tr.className = 'customer-row';

    const { brandName, segmento } = getBrandCtx();
    const waMsg = c.isInativo
      ? service.gerarMensagemResgateInativo(c, c.ultimoSabor, brandName, segmento)
      : (c.diasParaAniversario !== null && c.diasParaAniversario <= 15
          ? service.gerarMensagemAniversario(c, c.ultimoSabor, brandName, segmento)
          : `Olá ${c.nome}! Tudo bem?`);
    const waLink = service.formatarWhatsappLink(c.contato, waMsg);
    const niverFormatado = service.formatarDataAniversario(c.dataNascimento);

    let badges = '';
    if (c.temRecompensaFidelidade) {
      badges += '<span class="badge badge-fidelidade badge-fidelidade-ready">Brinde Pronto</span> ';
    } else if (c.fidelidade?.faltaApenasUm) {
      badges += '<span class="badge badge-fidelidade">Falta 1</span> ';
    } else if (c.fidelidade?.selosPreenchidos > 0) {
      badges += `<span class="badge badge-fidelidade">${c.fidelidade.selosPreenchidos}/10</span> `;
    }

    if (c.isVIP) badges += '<span class="badge badge-vip">VIP</span> ';
    if (c.isInativo) badges += '<span class="badge badge-inativo">Inativo</span> ';
    if (c.diasParaAniversario !== null && c.diasParaAniversario <= 15) {
      badges += `<span class="badge badge-niver">Níver (${c.diasParaAniversario}d)</span> `;
    }

    tr.innerHTML = `
      <td class="customer-col-nome">
        <div class="customer-nome-wrap">
          <strong class="customer-nome" style="cursor:pointer;" title="Clique para ver o histórico completo">${escapeHtml(c.nome)}</strong>
          ${badges ? `<div class="customer-badges">${badges}</div>` : ''}
          ${c.endereco ? `<span class="customer-endereco text-muted">${escapeHtml(c.endereco)}</span>` : ''}
          ${c.observacoes ? `<span class="customer-obs text-muted">${escapeHtml(c.observacoes)}</span>` : ''}
        </div>
      </td>
      <td class="customer-col-contato">
        ${
          c.contato
            ? `<div class="customer-contato-wrap">
                <span class="customer-phone">${escapeHtml(c.contato)}</span>
                ${
                  waLink
                    ? `<a href="${waLink}" target="_blank" rel="noopener" class="btn-icon-wa" title="${c.isInativo ? 'Enviar mensagem de saudades' : 'Conversar no WhatsApp'}">WA</a>`
                    : ''
                }
              </div>`
            : '<span class="text-muted">—</span>'
        }
      </td>
      <td class="customer-col-niver">
        ${niverFormatado !== '—' ? `<span class="customer-niver-date">${niverFormatado}</span>` : '<span class="text-muted">—</span>'}
      </td>
      <td class="customer-col-pedidos">
        <div class="customer-pedidos-stat">
          <strong class="customer-pedidos-count">${c.totalPedidos} ${c.totalPedidos === 1 ? 'pedido' : 'pedidos'}</strong>
          <span class="customer-ltv-val">${formatCurrency(c.totalGasto)}</span>
        </div>
      </td>
      <td class="customer-col-ultimo">
        ${
          c.ultimoPedidoData
            ? `<div class="customer-ultimo-wrap">
                <span class="customer-ultimo-data">${formatDate(c.ultimoPedidoData)}</span>
                ${c.diasSemComprar !== null ? `<span class="customer-dias-atras text-muted">${c.diasSemComprar}d atrás</span>` : ''}
              </div>`
            : '<span class="text-muted">Sem pedidos</span>'
        }
      </td>
      <td class="customer-col-actions text-right">
        <div class="customer-actions-wrap" style="display: flex; gap: 6px; justify-content: flex-end; align-items: center;">
          <button type="button" class="btn-card-action btn-cust-hist">Histórico</button>
          <button type="button" class="btn-card-action btn-cust-edit">Editar</button>
          <button type="button" class="btn-card-action action-danger btn-cust-del">Excluir</button>
        </div>
      </td>
    `;

    // Clique no nome ou no botão Histórico abre o histórico
    const nomeEl = tr.querySelector('.customer-nome');
    if (nomeEl) {
      nomeEl.addEventListener('click', () => abrirHistoricoCliente(c));
    }

    const btnHist = tr.querySelector('.btn-cust-hist');
    if (btnHist) {
      btnHist.addEventListener('click', () => abrirHistoricoCliente(c));
    }

    const btnEdit = tr.querySelector('.btn-cust-edit');
    if (btnEdit) {
      btnEdit.addEventListener('click', () => {
        const fullCustomer = storage.getCustomerById(c.id);
        if (fullCustomer) customerForm.openEdit(fullCustomer);
      });
    }

    const btnDel = tr.querySelector('.btn-cust-del');
    if (btnDel) {
      btnDel.addEventListener('click', () => openCustomerDeleteModal(c));
    }

    tbody.appendChild(tr);
  });

  // Atualiza barra de paginação
  if (paginationNav) {
    paginationNav.hidden = totalPages <= 1;
    if (pageInfo) {
      pageInfo.textContent = `Página ${customerCurrentPage} de ${totalPages} (${filtrados.length} clientes)`;
    }
    if (btnPrev) {
      btnPrev.disabled = customerCurrentPage <= 1;
    }
    if (btnNext) {
      btnNext.disabled = customerCurrentPage >= totalPages;
    }
  }
}

/** Renderiza a tela completa de Clientes & CRM. */
export function render() {
  const customers = storage.getAllCustomers();
  const orders = storage.getAll();

  const metrics = service.metricasClientes(customers, orders);
  const aniversariantes = service.aniversariantesProximos(customers, orders, 15);
  const inativos = service.clientesInativosDestaque(customers, orders);
  const enriquecidos = service.clientesComMetricas(customers, orders);

  renderStats(metrics);
  renderAniversariantes(aniversariantes);
  renderInativos(inativos);
  renderTable(enriquecidos);
}

/** Inicializa os controles e busca da tela de clientes. */
export function init() {
  const btnNew = document.getElementById('btnNewCustomer');
  if (btnNew) {
    btnNew.addEventListener('click', () => customerForm.openNew());
  }

  const searchInput = document.getElementById('customerSearch');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      currentSearch = e.target.value;
      customerCurrentPage = 1;
      const customers = storage.getAllCustomers();
      const orders = storage.getAll();
      const enriquecidos = service.clientesComMetricas(customers, orders);
      renderTable(enriquecidos);
    });
  }

  const filterPills = document.querySelectorAll('.customer-filter-pill');
  filterPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      filterPills.forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      currentFilter = pill.dataset.filter || 'todos';
      customerCurrentPage = 1;
      const customers = storage.getAllCustomers();
      const orders = storage.getAll();
      const enriquecidos = service.clientesComMetricas(customers, orders);
      renderTable(enriquecidos);
    });
  });

  // Paginação de Clientes
  const btnPrev = document.getElementById('btnCustPrevPage');
  if (btnPrev) {
    btnPrev.addEventListener('click', () => {
      if (customerCurrentPage > 1) {
        customerCurrentPage--;
        const customers = storage.getAllCustomers();
        const orders = storage.getAll();
        const enriquecidos = service.clientesComMetricas(customers, orders);
        renderTable(enriquecidos);
      }
    });
  }

  const btnNext = document.getElementById('btnCustNextPage');
  if (btnNext) {
    btnNext.addEventListener('click', () => {
      customerCurrentPage++;
      const customers = storage.getAllCustomers();
      const orders = storage.getAll();
      const enriquecidos = service.clientesComMetricas(customers, orders);
      renderTable(enriquecidos);
    });
  }

  // Modal de Exclusão de Clientes
  document.querySelectorAll('[data-close-customer-delete-modal]').forEach((el) => {
    el.addEventListener('click', closeCustomerDeleteModal);
  });

  const btnConfirmDelete = document.getElementById('btnConfirmCustomerDelete');
  if (btnConfirmDelete) {
    btnConfirmDelete.addEventListener('click', confirmCustomerDelete);
  }

  customerForm.setChangeListener(() => {
    render();
    notifyChange();
  });

  const modalHist = document.getElementById('modalCustomerHistory');
  if (modalHist) {
    modalHist.querySelectorAll('[data-close-modal]').forEach((el) => {
      el.addEventListener('click', fecharHistoricoCliente);
    });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (modalHist && modalHist.classList.contains('open')) {
        fecharHistoricoCliente();
      }
      const deleteModal = document.getElementById('customerDeleteModal');
      if (deleteModal && deleteModal.classList.contains('open')) {
        closeCustomerDeleteModal();
      }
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
