/* ============================================================
   HELPVIEW.JS — Interface da Central de Ajuda & Exportação PDF
   ------------------------------------------------------------
   Controla o modal #modalHelpGuide:
   - Índice lateral filtrado pelos serviços da brand e perfil RBAC
   - Abertura contextual na seção da tela atualmente ativa
   - Busca instantânea sem acentos
   - Navegação Anterior / Próximo entre tópicos
   - Exportação em PDF / Impressão via #printContainer
   ============================================================ */

import * as storage from './storage.js';
import * as brandConfig from './brandConfig.js';
import * as helpGuide from './helpGuide.js';
import { showToast } from './toast.js';

let selectedSectionId = 'inicio';
let searchQuery = '';
let initialized = false;

function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getFilteredList() {
  const settings = storage.getBrandSettings();
  const role = storage.getCurrentUserRole();
  const visible = helpGuide.getVisibleSections(settings, role);
  return helpGuide.filterSections(visible, searchQuery);
}

function renderContent() {
  const tocEl = document.getElementById('helpGuideToc');
  const articleEl = document.getElementById('helpGuideArticle');
  const titleEl = document.getElementById('helpGuideBrandTitle');
  const roleEl = document.getElementById('helpGuideRoleBadge');
  const countEl = document.getElementById('helpGuideCount');
  if (!tocEl || !articleEl) return;

  const settings = storage.getBrandSettings();
  const role = storage.getCurrentUserRole();
  const brandName = (settings.identidade && settings.identidade.nome) || 'Sistema';

  if (titleEl) {
    titleEl.textContent = `Guia do Sistema — ${brandName}`;
  }
  if (roleEl) {
    roleEl.textContent = brandConfig.ROLE_LABELS[role] || role;
    roleEl.className = `role-badge role-badge--${role}`;
  }

  const list = getFilteredList();
  if (countEl) {
    countEl.textContent = `${list.length} ${list.length === 1 ? 'tópico' : 'tópicos'}`;
  }

  if (list.length === 0) {
    tocEl.innerHTML = '<p class="help-empty">Nenhum tópico encontrado.</p>';
    articleEl.innerHTML = `
      <div class="help-empty-box">
        <p>Nenhum tópico corresponde à busca "<strong>${esc(searchQuery)}</strong>".</p>
      </div>
    `;
    return;
  }

  if (!list.some((s) => s.id === selectedSectionId)) {
    selectedSectionId = list[0].id;
  }

  const activeIdx = list.findIndex((s) => s.id === selectedSectionId);
  const sec = list[activeIdx];

  tocEl.innerHTML = list
    .map(
      (s, i) => `
      <button type="button" class="help-toc-item ${s.id === selectedSectionId ? 'is-active' : ''}" data-section-id="${esc(s.id)}">
        <span class="help-toc-num">${i + 1}</span>
        <span class="help-toc-text">
          <strong>${esc(s.title)}</strong>
          <small>${esc(s.badge)}</small>
        </span>
      </button>
    `
    )
    .join('');

  tocEl.querySelectorAll('.help-toc-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedSectionId = btn.dataset.sectionId;
      renderContent();
      articleEl.scrollTop = 0;
    });
  });

  const prevSec = activeIdx > 0 ? list[activeIdx - 1] : null;
  const nextSec = activeIdx < list.length - 1 ? list[activeIdx + 1] : null;

  articleEl.innerHTML = `
    <div class="help-article-header">
      <span class="help-badge">${esc(sec.badge)}</span>
      <h3>${esc(sec.title)}</h3>
      <p class="help-summary">${esc(sec.summary)}</p>
    </div>

    <div class="help-block">
      <h4>Passo a passo</h4>
      <ol class="help-steps-list">
        ${(sec.steps || []).map((st) => `<li>${esc(st)}</li>`).join('')}
      </ol>
    </div>

    <div class="help-two-col">
      <div class="help-block">
        <h4>Atalhos e boas práticas</h4>
        <ul class="help-bullet-list">
          ${(sec.tips || []).map((t) => `<li>${esc(t)}</li>`).join('')}
        </ul>
      </div>

      <div class="help-block">
        <h4>Regras automáticas</h4>
        <ul class="help-bullet-list">
          ${(sec.rules || []).map((r) => `<li>${esc(r)}</li>`).join('')}
        </ul>
      </div>
    </div>

    <div class="help-flow-box">
      <strong>Conexão com outros menus:</strong>
      <span>${esc(sec.flow)}</span>
    </div>

    <div class="help-article-nav">
      <button type="button" class="btn btn-ghost btn-sm" id="btnHelpPrev" ${!prevSec ? 'disabled' : ''}>
        ${prevSec ? `Anterior: ${esc(prevSec.title)}` : 'Início do Guia'}
      </button>
      <button type="button" class="btn btn-secondary btn-sm" id="btnHelpNext" ${!nextSec ? 'disabled' : ''}>
        ${nextSec ? `Próximo: ${esc(nextSec.title)}` : 'Fim do Guia'}
      </button>
    </div>
  `;

  articleEl.querySelector('#btnHelpPrev')?.addEventListener('click', () => {
    if (!prevSec) return;
    selectedSectionId = prevSec.id;
    renderContent();
    articleEl.scrollTop = 0;
  });

  articleEl.querySelector('#btnHelpNext')?.addEventListener('click', () => {
    if (!nextSec) return;
    selectedSectionId = nextSec.id;
    renderContent();
    articleEl.scrollTop = 0;
  });
}

/** Imprime / exporta em PDF o manual personalizado para a brand atual. */
export function exportManualPdf() {
  const printContainer = document.getElementById('printContainer');
  if (!printContainer) {
    showToast('Container de impressão não disponível.', 'error');
    return;
  }

  const settings = storage.getBrandSettings();
  const role = storage.getCurrentUserRole();
  printContainer.innerHTML = helpGuide.buildPrintableManualHtml(settings, role);

  const originalTitle = document.title;
  const brandName = (settings.identidade && settings.identidade.nome) || 'Sistema';
  document.title = `Manual do Sistema - ${brandName}`;

  const restore = () => {
    document.title = originalTitle;
    window.removeEventListener('afterprint', restore);
  };
  window.addEventListener('afterprint', restore);

  window.print();
}

/** Abre o modal da Central de Ajuda, destacando a tela ativa se aplicável. */
export function openHelpGuide(initialSectionId = '') {
  const modal = document.getElementById('modalHelpGuide');
  if (!modal) return;

  searchQuery = '';
  const searchInput = document.getElementById('helpGuideSearch');
  if (searchInput) searchInput.value = '';

  const activeView = document.querySelector('.view.active');
  const activeId = activeView ? activeView.id.replace('view-', '') : '';
  const visible = helpGuide.getVisibleSections(storage.getBrandSettings(), storage.getCurrentUserRole());

  if (initialSectionId && visible.some((s) => s.id === initialSectionId)) {
    selectedSectionId = initialSectionId;
  } else if (activeId && visible.some((s) => s.id === activeId)) {
    selectedSectionId = activeId;
  } else {
    selectedSectionId = 'inicio';
  }

  renderContent();
  modal.classList.add('open');
  document.body.classList.add('modal-open');
}

/** Fecha o modal da Central de Ajuda. */
export function closeHelpGuide() {
  const modal = document.getElementById('modalHelpGuide');
  if (!modal) return;
  modal.classList.remove('open');
  document.body.classList.remove('modal-open');
}

/** Inicializa eventos do botão e modal da Central de Ajuda. */
export function init() {
  if (initialized) return;
  initialized = true;

  const btnOpen = document.getElementById('btnHelpGuide');
  if (btnOpen) {
    btnOpen.addEventListener('click', () => openHelpGuide());
  }

  const modal = document.getElementById('modalHelpGuide');
  if (modal) {
    modal.querySelectorAll('[data-close-help-modal]').forEach((el) => {
      el.addEventListener('click', closeHelpGuide);
    });
  }

  const searchInput = document.getElementById('helpGuideSearch');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value || '';
      renderContent();
    });
  }

  const btnPdf = document.getElementById('btnPrintHelpGuide');
  if (btnPdf) {
    btnPdf.addEventListener('click', exportManualPdf);
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal && modal.classList.contains('open')) {
      closeHelpGuide();
    }
  });
}
