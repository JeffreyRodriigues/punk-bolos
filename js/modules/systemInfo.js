/* ============================================================
   SYSTEMINFO.JS — Modal de Novidades e Versão do Sistema
   ------------------------------------------------------------
   Gerencia a abertura e fechamento do modal com o resumo de
   funcionalidades e melhorias do sistema (v3.0.0), navegação
   no histórico de versões e o badge/indicador de novidades.
   ============================================================ */

export const CURRENT_VERSION = '3.0.0';
const STORAGE_KEY = 'punk_seen_version';

let modalEl = null;
let btnEl = null;
let dotEl = null;

/**
 * Seleciona e exibe uma aba de versão específica no modal.
 * @param {string} targetVersion - Código da versão (ex.: 'v300', 'v260', 'v250', 'v240').
 */
export function selectTab(targetVersion = 'v300') {
  if (!modalEl) return;
  const tabButtons = modalEl.querySelectorAll('[data-system-info-tab]');
  const panels = modalEl.querySelectorAll('.system-info-version-panel');

  tabButtons.forEach((btn) => {
    const isActive = btn.dataset.systemInfoTab === targetVersion;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
  });

  panels.forEach((panel) => {
    const isActive = panel.id === `panelVersion-${targetVersion}`;
    panel.classList.toggle('is-active', isActive);
    panel.hidden = !isActive;
  });
}

export function init() {
  modalEl = document.getElementById('modalSystemInfo');
  btnEl = document.getElementById('btnSystemInfo');
  dotEl = document.getElementById('versionDot');

  if (!modalEl || !btnEl) return;

  // Verifica se o usuário já visualizou as novidades da versão atual
  const seenVersion = localStorage.getItem(STORAGE_KEY);
  if (seenVersion !== CURRENT_VERSION && dotEl) {
    dotEl.classList.add('has-unread');
  }

  // Alternância de abas de versões
  const tabButtons = modalEl.querySelectorAll('[data-system-info-tab]');
  tabButtons.forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      const targetVersion = tabBtn.dataset.systemInfoTab;
      selectTab(targetVersion);
    });
  });

  // Abrir modal ao clicar no botão da versão
  btnEl.addEventListener('click', openModal);

  // Fechar modal ao clicar em botões/elementos com data-close-modal
  modalEl.querySelectorAll('[data-close-modal]').forEach((el) => {
    el.addEventListener('click', closeModal);
  });

  // Fechar ao pressionar a tecla Escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalEl.classList.contains('open')) {
      closeModal();
    }
  });
}

export function openModal() {
  if (!modalEl) return;
  selectTab('v300');
  modalEl.classList.add('open');

  // Marca a versão como visualizada
  localStorage.setItem(STORAGE_KEY, CURRENT_VERSION);
  if (dotEl) {
    dotEl.classList.remove('has-unread');
  }
}

export function closeModal() {
  if (!modalEl) return;
  modalEl.classList.remove('open');
}

