/* ============================================================
   SETTINGSVIEW.JS — Tela de Configurações Geral (White Label)
   ------------------------------------------------------------
   Gerencia 5 sub-abas:
   1. Marca & Identidade (nome, logo Base64/URL, contatos, textos)
   2. Aparência & Design (presets prontos + ajuste fino com preview ao vivo)
   3. Categorias & Operação (categorias dinâmicas, estoque, tamanhos)
   4. Serviços & Permissões da Brand (feature flags — Super Admin)
   5. Usuários & Acessos (3 perfis RBAC: Super Admin, Brand Admin, Operador)
   ============================================================ */

import * as storage from './storage.js';
import * as supabase from './supabase.js';
import * as brandConfig from './brandConfig.js';
import * as themeEngine from '../utils/themeEngine.js';
import { showToast } from './toast.js';

let activeSubtab = 'marca';
let draftSettings = null;
let onChange = () => {};
let eventsBound = false;

/** Registra callback chamado após salvar configurações da brand. */
export function setChangeListener(cb) {
  onChange = cb;
}

/** Escapa HTML seguro para interpolação em templates. */
function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Garante um rascunho clonado em memória a partir das configurações salvas. */
function resetDraftFromStorage() {
  draftSettings = JSON.parse(JSON.stringify(storage.getBrandSettings()));
}

/** Comprime uma imagem escolhida via input file para Data URL (máx 360px). */
function compressLogoToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Arquivo de imagem inválido.'));
      img.onload = () => {
        const maxSide = 360;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          const ratio = Math.min(maxSide / width, maxSide / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const isPng = file.type === 'image/png' || file.type === 'image/webp';
        const dataUrl = isPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.85);
        resolve(dataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/* ---------- Sub-aba 1: Marca & Identidade ---------- */

function renderMarcaTab(container, canEdit) {
  const id = draftSettings.identidade;
  const disabled = canEdit ? '' : 'disabled';

  container.innerHTML = `
    <div class="settings-card">
      <div class="settings-card-header">
        <div>
          <h3>Identidade da Marca</h3>
          <p class="settings-card-sub">Nome, logo e canais exibidos no painel administrativo, tela de login, comanda impressa e cardápio digital.</p>
        </div>
      </div>

      <form id="settingsMarcaForm" class="settings-form-grid">
        <div class="form-field">
          <label for="cfg-brand-nome">Nome da Marca *</label>
          <input type="text" id="cfg-brand-nome" value="${esc(id.nome)}" placeholder="Ex.: Nome da sua marca" required ${disabled}>
        </div>

        <div class="form-field">
          <label for="cfg-brand-segmento">Vertente / Segmento do Negócio</label>
          <select id="cfg-brand-segmento" ${disabled}>
            ${Object.values(brandConfig.BUSINESS_SEGMENTS)
              .map((seg) => {
                const effectiveSeg = brandConfig.getBrandSegment(draftSettings);
                const selected = effectiveSeg === seg.id ? 'selected' : '';
                return `<option value="${esc(seg.id)}" ${selected}>${esc(seg.label)}</option>`;
              })
              .join('')}
          </select>
          <span class="settings-hint">Define recursos específicos da operação (ex.: Wizard de Bolos na Confeitaria; Ponto da carne, Adicionais e Remoções por item na Hamburgueria).</span>
        </div>

        <div class="form-field">
          <label for="cfg-brand-slogan">Slogan / Subtítulo</label>
          <input type="text" id="cfg-brand-slogan" value="${esc(id.slogan)}" placeholder="Ex.: Slogan da sua marca" ${disabled}>
        </div>

        <div class="form-field form-field-full">
          <label>Logo da Marca</label>
          <div class="settings-logo-box">
            <div class="settings-logo-preview">
              <img id="cfg-logo-preview" src="${esc(id.logoUrl || 'logo.png?v=2')}" alt="Pré-visualização da logo">
            </div>
            <div class="settings-logo-controls">
              <div class="settings-logo-actions">
                <label class="btn btn-secondary btn-sm ${!canEdit ? 'disabled' : ''}" for="cfg-logo-file">Enviar imagem</label>
                <input type="file" id="cfg-logo-file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden ${disabled}>
                <button type="button" id="cfg-logo-clear" class="btn btn-ghost btn-sm" ${disabled}>Usar padrão</button>
              </div>
              <input type="url" id="cfg-brand-logo-url" value="${esc(id.logoUrl)}" placeholder="Ou cole uma URL pública (https://...)" ${disabled}>
              <span class="settings-hint">Imagens enviadas são comprimidas automaticamente (até 360px) e salvas no banco da brand.</span>
            </div>
          </div>
        </div>

        <div class="form-field">
          <label for="cfg-brand-whatsapp">WhatsApp da Loja (com DDD)</label>
          <input type="tel" id="cfg-brand-whatsapp" value="${esc(id.whatsapp)}" placeholder="Ex.: 11999998888" ${disabled}>
        </div>

        <div class="form-field">
          <label for="cfg-brand-instagram">Instagram</label>
          <input type="text" id="cfg-brand-instagram" value="${esc(id.instagram)}" placeholder="Ex.: @suamarca" ${disabled}>
        </div>

        <div class="form-field">
          <label for="cfg-brand-endereco">Endereço / Ponto de Retirada</label>
          <input type="text" id="cfg-brand-endereco" value="${esc(id.endereco)}" placeholder="Rua, número, bairro" ${disabled}>
        </div>

        <div class="form-field">
          <label for="cfg-brand-horario">Horário de Funcionamento</label>
          <input type="text" id="cfg-brand-horario" value="${esc(id.horarioFuncionamento)}" placeholder="Ex.: Ter a Sáb, 10h às 19h" ${disabled}>
        </div>

        <div class="form-field">
          <label for="cfg-brand-status">Status do Cardápio Digital</label>
          <select id="cfg-brand-status" ${disabled}>
            <option value="aberto" ${!id.lojaPausada ? 'selected' : ''}>Aberto para pedidos</option>
            <option value="pausado" ${id.lojaPausada ? 'selected' : ''}>Pausado / Fechado no momento</option>
          </select>
        </div>

        <div class="form-field form-field-full">
          <label for="cfg-brand-pausa-msg">Mensagem quando pausado (opcional)</label>
          <input type="text" id="cfg-brand-pausa-msg" value="${esc(id.mensagemPausa)}" placeholder="Ex.: Estamos fechados agora. Voltamos às 18h!" ${disabled}>
        </div>

        <div class="form-field">
          <label for="cfg-brand-favicon">URL do Favicon (opcional)</label>
          <input type="url" id="cfg-brand-favicon" value="${esc(id.faviconUrl)}" placeholder="https://.../favicon.png" ${disabled}>
        </div>

        <div class="form-field">
          <label for="cfg-brand-rodape">Rodapé da Comanda Impressa</label>
          <input type="text" id="cfg-brand-rodape" value="${esc(id.rodapeComanda)}" placeholder="Ex.: Obrigado pela preferência!" ${disabled}>
        </div>

        <div class="form-field form-field-full">
          <label for="cfg-brand-welcome">Texto de Boas-vindas (Cardápio Digital)</label>
          <textarea id="cfg-brand-welcome" rows="2" placeholder="Mensagem exibida no topo do cardápio público" ${disabled}>${esc(id.textoBoasVindasCardapio)}</textarea>
        </div>

        ${
          canEdit
            ? `<div class="settings-actions-row form-field-full">
                 <button type="submit" class="btn btn-primary">Salvar Identidade</button>
               </div>`
            : ''
        }
      </form>
    </div>
  `;

  if (!canEdit) return;

  const fileInput = container.querySelector('#cfg-logo-file');
  const logoUrlInput = container.querySelector('#cfg-brand-logo-url');
  const logoPreview = container.querySelector('#cfg-logo-preview');
  const btnClearLogo = container.querySelector('#cfg-logo-clear');

  fileInput?.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    try {
      const dataUrl = await compressLogoToDataUrl(file);
      draftSettings.identidade.logoUrl = dataUrl;
      if (logoUrlInput) logoUrlInput.value = dataUrl;
      if (logoPreview) logoPreview.src = dataUrl;
      themeEngine.applyBrandIdentity(draftSettings);
      showToast('Logo carregada na pré-visualização. Clique em Salvar para confirmar.', 'info');
    } catch (err) {
      showToast(err && err.message ? err.message : 'Erro ao processar logo.', 'error');
    } finally {
      fileInput.value = '';
    }
  });

  logoUrlInput?.addEventListener('input', () => {
    const val = logoUrlInput.value.trim();
    draftSettings.identidade.logoUrl = val;
    if (logoPreview) logoPreview.src = val || 'logo.png?v=2';
    themeEngine.applyBrandIdentity(draftSettings);
  });

  btnClearLogo?.addEventListener('click', () => {
    draftSettings.identidade.logoUrl = '';
    if (logoUrlInput) logoUrlInput.value = '';
    if (logoPreview) logoPreview.src = 'logo.png?v=2';
    themeEngine.applyBrandIdentity(draftSettings);
  });

  container.querySelector('#settingsMarcaForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    draftSettings.identidade = {
      nome: container.querySelector('#cfg-brand-nome').value.trim(),
      segmento: container.querySelector('#cfg-brand-segmento')?.value || '',
      slogan: container.querySelector('#cfg-brand-slogan').value.trim(),
      logoUrl: container.querySelector('#cfg-brand-logo-url').value.trim(),
      faviconUrl: container.querySelector('#cfg-brand-favicon').value.trim(),
      whatsapp: container.querySelector('#cfg-brand-whatsapp').value.trim(),
      instagram: container.querySelector('#cfg-brand-instagram').value.trim(),
      endereco: container.querySelector('#cfg-brand-endereco').value.trim(),
      horarioFuncionamento: container.querySelector('#cfg-brand-horario').value.trim(),
      lojaPausada: container.querySelector('#cfg-brand-status')?.value === 'pausado',
      mensagemPausa: container.querySelector('#cfg-brand-pausa-msg')?.value.trim() || '',
      rodapeComanda: container.querySelector('#cfg-brand-rodape').value.trim(),
      textoBoasVindasCardapio: container.querySelector('#cfg-brand-welcome').value.trim(),
    };
    await persistDraft('Identidade da marca salva!');
  });
}

/* ---------- Sub-aba 2: Aparência & Design ---------- */

function renderDesignTab(container, canEdit) {
  const { tema } = draftSettings;
  const disabled = canEdit ? '' : 'disabled';

  const presetCards = Object.values(brandConfig.DESIGN_PRESETS)
    .map((p) => {
      const isSelected = tema.presetId === p.id;
      return `
        <button type="button" class="design-preset-card ${isSelected ? 'is-selected' : ''}" data-preset-id="${esc(p.id)}" ${disabled}>
          <div class="design-preset-swatches">
            <span class="design-swatch" style="background:${p.coresClaro.primary}" title="Primária"></span>
            <span class="design-swatch" style="background:${p.coresClaro.bg}" title="Fundo Claro"></span>
            <span class="design-swatch" style="background:${p.coresClaro.surface}" title="Superfície"></span>
            <span class="design-swatch" style="background:${p.coresEscuro.bg}" title="Fundo Escuro"></span>
          </div>
          <div class="design-preset-meta">
            <strong>${esc(p.nome)} ${isSelected ? '<span class="settings-pill-active">Ativo</span>' : ''}</strong>
            <span>${esc(p.descricao)}</span>
          </div>
        </button>
      `;
    })
    .join('');

  const fontOpts = brandConfig.FONT_OPTIONS
    .map((f) => `<option value="${esc(f.id)}" ${tema.fonte === f.id ? 'selected' : ''}>${esc(f.label)}</option>`)
    .join('');

  container.innerHTML = `
    <div class="settings-card">
      <div class="settings-card-header">
        <div>
          <h3>Presets de Design</h3>
          <p class="settings-card-sub">Escolha uma base visual pronta e faça ajustes finos abaixo. As alterações aparecem em tempo real na tela.</p>
        </div>
      </div>

      <div class="design-presets-grid">
        ${presetCards}
      </div>
    </div>

    <div class="settings-card">
      <div class="settings-card-header">
        <div>
          <h3>Ajuste Fino de Cores, Tipografia e Geometria</h3>
          <p class="settings-card-sub">Personalize o visual do tema claro e escuro sem editar CSS.</p>
        </div>
      </div>

      <div class="settings-form-grid">
        <div class="form-field">
          <label for="cfg-design-font">Tipografia</label>
          <select id="cfg-design-font" ${disabled}>${fontOpts}</select>
        </div>

        <div class="form-field">
          <label for="cfg-design-radius">Arredondamento de Bordas (<span id="cfg-radius-label">${tema.raioBorda}px</span>)</label>
          <input type="range" id="cfg-design-radius" min="0" max="24" step="2" value="${tema.raioBorda}" ${disabled}>
        </div>

        <div class="form-field">
          <label for="cfg-design-card-style">Estilo dos Cards</label>
          <select id="cfg-design-card-style" ${disabled}>
            <option value="elevado" ${tema.estiloCard === 'elevado' ? 'selected' : ''}>Elevado com sombra suave</option>
            <option value="flat" ${tema.estiloCard === 'flat' ? 'selected' : ''}>Flat com bordas finas</option>
          </select>
        </div>

        <div class="form-field">
          <label for="cfg-design-mode">Modo Padrão (Novos Acessos)</label>
          <select id="cfg-design-mode" ${disabled}>
            <option value="light" ${tema.modoPadrao === 'light' ? 'selected' : ''}>Claro (Light)</option>
            <option value="dark" ${tema.modoPadrao === 'dark' ? 'selected' : ''}>Escuro (Dark)</option>
          </select>
        </div>

        <div class="form-field form-field-full">
          <label>Paleta — Modo Claro</label>
          <div class="settings-color-row">
            <label class="color-picker-chip">
              <input type="color" id="cfg-c-light-primary" value="${esc(tema.coresClaro.primary)}" ${disabled}>
              <span>Primária</span>
            </label>
            <label class="color-picker-chip">
              <input type="color" id="cfg-c-light-bg" value="${esc(tema.coresClaro.bg)}" ${disabled}>
              <span>Fundo</span>
            </label>
            <label class="color-picker-chip">
              <input type="color" id="cfg-c-light-surface" value="${esc(tema.coresClaro.surface)}" ${disabled}>
              <span>Superfície</span>
            </label>
            <label class="color-picker-chip">
              <input type="color" id="cfg-c-light-text" value="${esc(tema.coresClaro.text)}" ${disabled}>
              <span>Texto</span>
            </label>
          </div>
        </div>

        <div class="form-field form-field-full">
          <label>Paleta — Modo Escuro</label>
          <div class="settings-color-row">
            <label class="color-picker-chip">
              <input type="color" id="cfg-c-dark-primary" value="${esc(tema.coresEscuro.primary)}" ${disabled}>
              <span>Primária</span>
            </label>
            <label class="color-picker-chip">
              <input type="color" id="cfg-c-dark-bg" value="${esc(tema.coresEscuro.bg)}" ${disabled}>
              <span>Fundo</span>
            </label>
            <label class="color-picker-chip">
              <input type="color" id="cfg-c-dark-surface" value="${esc(tema.coresEscuro.surface)}" ${disabled}>
              <span>Superfície</span>
            </label>
            <label class="color-picker-chip">
              <input type="color" id="cfg-c-dark-text" value="${esc(tema.coresEscuro.text)}" ${disabled}>
              <span>Texto</span>
            </label>
          </div>
        </div>

        ${
          canEdit
            ? `<div class="settings-actions-row form-field-full">
                 <button type="button" id="btnDesignResetPreset" class="btn btn-ghost">Restaurar Preset</button>
                 <button type="button" id="btnDesignDiscard" class="btn btn-secondary">Descartar Preview</button>
                 <button type="button" id="btnDesignSave" class="btn btn-primary">Salvar Aparência</button>
               </div>`
            : ''
        }
      </div>
    </div>
  `;

  if (!canEdit) return;

  const applyLive = () => {
    themeEngine.applyBrandTheme(draftSettings);
  };

  container.querySelectorAll('.design-preset-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      const presetId = btn.dataset.presetId;
      draftSettings = brandConfig.applyDesignPreset(draftSettings, presetId);
      applyLive();
      renderDesignTab(container, canEdit);
      showToast(`Pré-visualizando preset "${brandConfig.DESIGN_PRESETS[presetId].nome}".`, 'info');
    });
  });

  container.querySelector('#cfg-design-font')?.addEventListener('change', (e) => {
    draftSettings.tema.fonte = e.target.value;
    applyLive();
  });

  const radiusInput = container.querySelector('#cfg-design-radius');
  const radiusLabel = container.querySelector('#cfg-radius-label');
  radiusInput?.addEventListener('input', () => {
    draftSettings.tema.raioBorda = Number(radiusInput.value);
    if (radiusLabel) radiusLabel.textContent = `${draftSettings.tema.raioBorda}px`;
    applyLive();
  });

  container.querySelector('#cfg-design-card-style')?.addEventListener('change', (e) => {
    draftSettings.tema.estiloCard = e.target.value;
    applyLive();
  });

  container.querySelector('#cfg-design-mode')?.addEventListener('change', (e) => {
    draftSettings.tema.modoPadrao = e.target.value;
  });

  const bindColor = (sel, paletteKey, tokenKey, derivePrimary = false) => {
    container.querySelector(sel)?.addEventListener('input', (e) => {
      const hex = e.target.value;
      if (derivePrimary) {
        const mode = paletteKey === 'coresEscuro' ? 'dark' : 'light';
        const derived = brandConfig.computeColorTokens(hex, mode);
        draftSettings.tema[paletteKey] = { ...draftSettings.tema[paletteKey], ...derived };
      } else {
        draftSettings.tema[paletteKey][tokenKey] = hex;
      }
      applyLive();
    });
  };

  bindColor('#cfg-c-light-primary', 'coresClaro', 'primary', true);
  bindColor('#cfg-c-light-bg', 'coresClaro', 'bg');
  bindColor('#cfg-c-light-surface', 'coresClaro', 'surface');
  bindColor('#cfg-c-light-text', 'coresClaro', 'text');

  bindColor('#cfg-c-dark-primary', 'coresEscuro', 'primary', true);
  bindColor('#cfg-c-dark-bg', 'coresEscuro', 'bg');
  bindColor('#cfg-c-dark-surface', 'coresEscuro', 'surface');
  bindColor('#cfg-c-dark-text', 'coresEscuro', 'text');

  container.querySelector('#btnDesignResetPreset')?.addEventListener('click', () => {
    draftSettings = brandConfig.applyDesignPreset(draftSettings, draftSettings.tema.presetId);
    applyLive();
    renderDesignTab(container, canEdit);
  });

  container.querySelector('#btnDesignDiscard')?.addEventListener('click', () => {
    resetDraftFromStorage();
    themeEngine.applyBrandTheme(draftSettings);
    renderDesignTab(container, canEdit);
    showToast('Alterações descartadas.', 'info');
  });

  container.querySelector('#btnDesignSave')?.addEventListener('click', async () => {
    await persistDraft('Aparência e design salvos!');
  });
}

/* ---------- Sub-aba 3: Categorias & Operação ---------- */

function renderCategoriasTab(container, canEdit) {
  const cats = draftSettings.categorias;
  const disabled = canEdit ? '' : 'disabled';

  const rowsHtml = cats
    .map((c, idx) => `
      <div class="settings-cat-row ${c.ativo ? '' : 'is-inactive'}" data-cat-index="${idx}">
        <div class="settings-cat-header">
          <div class="settings-cat-title-wrap">
            <span class="settings-cat-dot" style="background:${esc(c.cor)}"></span>
            <strong class="settings-cat-title">${esc(c.nome || 'Nova categoria')}</strong>
            <span class="settings-cat-status-tag ${c.ativo ? 'is-on' : 'is-off'}">${c.ativo ? 'Ativa' : 'Inativa'}</span>
          </div>
          ${
            canEdit
              ? `<div class="settings-cat-actions">
                   <button type="button" class="btn btn-ghost btn-xs cat-move-up" ${idx === 0 ? 'disabled' : ''}>Subir</button>
                   <button type="button" class="btn btn-ghost btn-xs cat-move-down" ${idx === cats.length - 1 ? 'disabled' : ''}>Descer</button>
                   <button type="button" class="btn btn-ghost btn-xs action-danger cat-remove">Remover</button>
                 </div>`
              : ''
          }
        </div>

        <div class="settings-cat-main">
          <div class="form-field settings-cat-color-field">
            <label>Cor</label>
            <input type="color" class="cat-cor-input" value="${esc(c.cor)}" title="Cor da categoria" ${disabled}>
          </div>
          <div class="form-field">
            <label>Nome (singular)</label>
            <input type="text" class="cat-nome-input" value="${esc(c.nome)}" placeholder="Ex.: Burger, Fatia..." ${disabled}>
          </div>
          <div class="form-field">
            <label>Nome (plural / aba)</label>
            <input type="text" class="cat-plural-input" value="${esc(c.labelPlural)}" placeholder="Ex.: Burgers, Fatias..." ${disabled}>
          </div>
        </div>

        <div class="settings-cat-flags">
          <label class="settings-check-chip ${c.controlaEstoquePadrao ? 'is-checked' : ''}">
            <input type="checkbox" class="cat-estoque-input" ${c.controlaEstoquePadrao ? 'checked' : ''} ${disabled}>
            <span>Controla Estoque</span>
          </label>
          <label class="settings-check-chip ${c.sobEncomenda ? 'is-checked' : ''}">
            <input type="checkbox" class="cat-encomenda-input" ${c.sobEncomenda ? 'checked' : ''} ${disabled}>
            <span>Sob Encomenda</span>
          </label>
          <label class="settings-check-chip ${c.usaTamanho ? 'is-checked' : ''}">
            <input type="checkbox" class="cat-tamanho-input" ${c.usaTamanho ? 'checked' : ''} ${disabled}>
            <span>Usa Tamanho</span>
          </label>
          <label class="settings-check-chip ${c.ativo ? 'is-checked' : ''}">
            <input type="checkbox" class="cat-ativo-input" ${c.ativo ? 'checked' : ''} ${disabled}>
            <span>Ativa</span>
          </label>
        </div>

        ${
          c.usaTamanho
            ? `<div class="form-field settings-cat-sizes">
                 <label>Tamanhos disponíveis (separados por vírgula)</label>
                 <input type="text" class="cat-tamanhos-input" value="${esc((c.tamanhos || []).join(', '))}" placeholder="Ex.: Mini, PP, P, M, G, GG" ${disabled}>
               </div>`
            : ''
        }
      </div>
    `)
    .join('');

  const autoDeductionEnabled = Boolean(draftSettings.identidade && draftSettings.identidade.baixaAutomaticaEstoque);

  container.innerHTML = `
    <div class="settings-card">
      <div class="settings-card-header">
        <div>
          <h3>Operação de Estoque</h3>
          <p class="settings-card-sub">Controle como o Inventário reage automaticamente às vendas e produções desta marca.</p>
        </div>
      </div>

      <label class="settings-service-row ${autoDeductionEnabled ? 'is-enabled' : 'is-disabled'}">
        <div class="settings-service-info">
          <strong>Baixa automática de insumos pela Ficha Técnica</strong>
          <span>Itens de pronta entrega abatem insumos ao registrar Produção. Itens feitos na hora / sob encomenda abatem ao Concluir Pedido. O saldo trava em 0 (nunca fica negativo).</span>
        </div>
        <div class="settings-switch">
          <input type="checkbox" id="cfg-auto-inventory-deduction" ${autoDeductionEnabled ? 'checked' : ''} ${disabled}>
          <span class="settings-switch-slider"></span>
        </div>
      </label>
    </div>

    <div class="settings-card">
      <div class="settings-card-header">
        <div>
          <h3>Categorias de Produto da Brand</h3>
          <p class="settings-card-sub">Defina as categorias vendidas por esta marca, cores no dashboard, controle de estoque e uso de tamanhos.</p>
        </div>
      </div>

      <div id="settingsCatList" class="settings-cat-list">
        ${rowsHtml}
      </div>

      ${
        canEdit
          ? `<div class="settings-add-cat-box">
               <h4>Adicionar Nova Categoria</h4>
               <div class="settings-add-cat-row">
                 <div class="form-field settings-cat-color-field">
                   <label for="new-cat-cor">Cor</label>
                   <input type="color" id="new-cat-cor" value="#e91e63">
                 </div>
                 <div class="form-field">
                   <label for="new-cat-nome">Nome (singular)</label>
                   <input type="text" id="new-cat-nome" placeholder="Ex.: Brownie">
                 </div>
                 <div class="form-field">
                   <label for="new-cat-plural">Nome (plural)</label>
                   <input type="text" id="new-cat-plural" placeholder="Ex.: Brownies">
                 </div>
                 <div class="settings-add-cat-btn-wrap">
                   <button type="button" id="btnAddCategory" class="btn btn-secondary">Adicionar</button>
                 </div>
               </div>
             </div>
             <div class="settings-actions-row">
               <button type="button" id="btnSaveCategories" class="btn btn-primary">Salvar Categorias e Operação</button>
             </div>`
          : ''
      }
    </div>
  `;

  if (!canEdit) return;

  const autoDeductInput = container.querySelector('#cfg-auto-inventory-deduction');
  autoDeductInput?.addEventListener('change', () => {
    draftSettings.identidade.baixaAutomaticaEstoque = Boolean(autoDeductInput.checked);
    const row = autoDeductInput.closest('.settings-service-row');
    if (row) {
      row.classList.toggle('is-enabled', autoDeductInput.checked);
      row.classList.toggle('is-disabled', !autoDeductInput.checked);
    }
  });

  const syncRow = (rowEl) => {
    const idx = Number(rowEl.dataset.catIndex);
    const cat = draftSettings.categorias[idx];
    if (!cat) return;
    cat.cor = rowEl.querySelector('.cat-cor-input').value;
    cat.nome = rowEl.querySelector('.cat-nome-input').value.trim();
    cat.labelPlural = rowEl.querySelector('.cat-plural-input').value.trim() || cat.nome;
    cat.controlaEstoquePadrao = rowEl.querySelector('.cat-estoque-input').checked;
    cat.sobEncomenda = rowEl.querySelector('.cat-encomenda-input').checked;
    cat.usaTamanho = rowEl.querySelector('.cat-tamanho-input').checked;
    cat.ativo = rowEl.querySelector('.cat-ativo-input').checked;
    const tamInput = rowEl.querySelector('.cat-tamanhos-input');
    if (tamInput) {
      cat.tamanhos = tamInput.value.split(',').map((t) => t.trim()).filter(Boolean);
    }
  };

  container.querySelectorAll('.settings-cat-row').forEach((rowEl) => {
    const idx = Number(rowEl.dataset.catIndex);
    rowEl.querySelectorAll('input').forEach((inp) => {
      inp.addEventListener('change', () => {
        syncRow(rowEl);
        if (inp.type === 'checkbox') {
          const chip = inp.closest('.settings-check-chip');
          if (chip) chip.classList.toggle('is-checked', inp.checked);
        }
        if (inp.classList.contains('cat-cor-input')) {
          const dot = rowEl.querySelector('.settings-cat-dot');
          if (dot) dot.style.background = inp.value;
        }
        if (inp.classList.contains('cat-nome-input')) {
          const titleEl = rowEl.querySelector('.settings-cat-title');
          if (titleEl) titleEl.textContent = inp.value.trim() || 'Nova categoria';
        }
        if (inp.classList.contains('cat-tamanho-input') || inp.classList.contains('cat-ativo-input')) {
          renderCategoriasTab(container, canEdit);
        }
      });
    });

    rowEl.querySelector('.cat-move-up')?.addEventListener('click', () => {
      if (idx <= 0) return;
      [draftSettings.categorias[idx - 1], draftSettings.categorias[idx]] = [
        draftSettings.categorias[idx],
        draftSettings.categorias[idx - 1],
      ];
      renderCategoriasTab(container, canEdit);
    });

    rowEl.querySelector('.cat-move-down')?.addEventListener('click', () => {
      if (idx >= draftSettings.categorias.length - 1) return;
      [draftSettings.categorias[idx + 1], draftSettings.categorias[idx]] = [
        draftSettings.categorias[idx],
        draftSettings.categorias[idx + 1],
      ];
      renderCategoriasTab(container, canEdit);
    });

    rowEl.querySelector('.cat-remove')?.addEventListener('click', () => {
      if (draftSettings.categorias.length <= 1) {
        showToast('Mantenha pelo menos uma categoria cadastrada.', 'error');
        return;
      }
      draftSettings.categorias.splice(idx, 1);
      renderCategoriasTab(container, canEdit);
    });
  });

  container.querySelector('#btnAddCategory')?.addEventListener('click', () => {
    const nome = container.querySelector('#new-cat-nome').value.trim();
    if (!nome) {
      showToast('Informe o nome da nova categoria.', 'error');
      return;
    }
    const plural = container.querySelector('#new-cat-plural').value.trim() || nome;
    const cor = container.querySelector('#new-cat-cor').value || '#e91e63';
    draftSettings.categorias.push(
      brandConfig.normalizeCategory({ nome, labelPlural: plural, cor, controlaEstoquePadrao: true, ativo: true }, draftSettings.categorias.length)
    );
    renderCategoriasTab(container, canEdit);
  });

  container.querySelector('#btnSaveCategories')?.addEventListener('click', async () => {
    container.querySelectorAll('.settings-cat-row').forEach(syncRow);
    const autoInp = container.querySelector('#cfg-auto-inventory-deduction');
    if (autoInp) {
      draftSettings.identidade.baixaAutomaticaEstoque = Boolean(autoInp.checked);
    }
    await persistDraft('Categorias e operação de estoque salvas!');
  });
}

/* ---------- Sub-aba 4: Serviços & Permissões da Brand ---------- */

function renderServicosTab(container, canEditServices) {
  const servicos = draftSettings.servicos;
  const disabled = canEditServices ? '' : 'disabled';

  const renderGroup = (groupKey) =>
    brandConfig.SERVICE_CATALOG.filter((s) => s.group === groupKey)
      .map((s) => {
        const checked = Boolean(servicos[s.key]);
        return `
          <label class="settings-service-row ${checked ? 'is-enabled' : 'is-disabled'}">
            <div class="settings-service-info">
              <strong>${esc(s.label)}</strong>
              <span>${esc(s.description)}</span>
            </div>
            <div class="settings-switch">
              <input type="checkbox" class="service-toggle-input" data-service-key="${esc(s.key)}" ${checked ? 'checked' : ''} ${disabled}>
              <span class="settings-switch-slider"></span>
            </div>
          </label>
        `;
      })
      .join('');

  const planButtons = Object.values(brandConfig.SERVICE_PLAN_PRESETS)
    .map((p) => `<button type="button" class="btn btn-secondary btn-sm btn-apply-plan" data-plan-id="${esc(p.id)}" title="${esc(p.descricao)}">Plano ${esc(p.nome)}</button>`)
    .join('');

  container.innerHTML = `
    <div class="settings-card">
      <div class="settings-card-header">
        <div>
          <h3>Permissões de Serviços da Brand</h3>
          <p class="settings-card-sub">
            ${
              canEditServices
                ? 'Habilite ou bloqueie módulos e recursos disponíveis para esta marca. As alterações têm efeito imediato na navegação e no banco.'
                : 'Modo somente leitura: apenas o Super Admin da plataforma pode alterar os serviços contratados para esta brand.'
            }
          </p>
        </div>
        ${canEditServices ? `<div class="settings-plan-bar">${planButtons}</div>` : ''}
      </div>

      <h4 class="settings-group-title">Módulos Principais</h4>
      <div class="settings-services-grid">
        ${renderGroup('modulo')}
      </div>

      <h4 class="settings-group-title">Recursos & Add-ons</h4>
      <div class="settings-services-grid">
        ${renderGroup('addon')}
      </div>

      ${
        canEditServices
          ? `<div class="settings-actions-row">
               <button type="button" id="btnSaveServices" class="btn btn-primary">Salvar Permissões de Serviços</button>
             </div>`
          : ''
      }
    </div>
  `;

  if (!canEditServices) return;

  container.querySelectorAll('.btn-apply-plan').forEach((btn) => {
    btn.addEventListener('click', () => {
      const planId = btn.dataset.planId;
      draftSettings = brandConfig.applyServicePlan(draftSettings, planId);
      renderServicosTab(container, canEditServices);
      showToast(`Preset "${brandConfig.SERVICE_PLAN_PRESETS[planId].nome}" aplicado. Clique em Salvar para confirmar.`, 'info');
    });
  });

  container.querySelectorAll('.service-toggle-input').forEach((inp) => {
    inp.addEventListener('change', () => {
      const key = inp.dataset.serviceKey;
      draftSettings.servicos[key] = inp.checked;
      const row = inp.closest('.settings-service-row');
      if (row) {
        row.classList.toggle('is-enabled', inp.checked);
        row.classList.toggle('is-disabled', !inp.checked);
      }
    });
  });

  container.querySelector('#btnSaveServices')?.addEventListener('click', async () => {
    await persistDraft('Permissões de serviços atualizadas!');
  });
}

/* ---------- Sub-aba 5: Usuários & Acessos (RBAC + Logs) ---------- */

let accessLogEmailFilter = '';
let accessLogEventFilter = '';

const EVENT_LABELS = {
  login: 'Login',
  acesso: 'Acesso',
  logout: 'Logout',
};

function formatDateTimeBr(isoStr) {
  if (!isoStr) return 'Sem registro';
  try {
    const dt = new Date(isoStr);
    if (Number.isNaN(dt.getTime())) return 'Sem registro';
    return dt.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Sem registro';
  }
}

function renderUsuariosTab(container, currentRole) {
  const isSuper = brandConfig.canPerformAction(currentRole, 'manage_all_users');
  const canManageOps = brandConfig.canPerformAction(currentRole, 'manage_operadores');
  const session = supabase.loadSession();
  const users = storage.getUserRoles();
  const lastAccessMap = storage.getLastAccessByEmail();
  const rawLogs = storage.getAccessLogsCache();

  const filteredLogs = rawLogs.filter((log) => {
    if (accessLogEventFilter && log.evento !== accessLogEventFilter) return false;
    if (accessLogEmailFilter) {
      const q = accessLogEmailFilter.toLowerCase();
      const hay = `${log.email || ''} ${log.nome || ''} ${log.dispositivo || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const roleOptions = isSuper
    ? `
        <option value="operador">Operador (Pedidos, Produção e Produtos)</option>
        <option value="brand_admin">Admin da Brand (Marca, Design, Categorias e Operação)</option>
        <option value="super_admin">Super Admin (Acesso total + Serviços da Brand)</option>
      `
    : `<option value="operador">Operador (Pedidos, Produção e Produtos)</option>`;

  const tableRows = users.length === 0
    ? `<tr><td colspan="6" style="text-align:center;color:var(--color-text-muted);padding:18px;">Nenhum perfil cadastrado em user_roles ainda. Vincule seu próprio e-mail como Super Admin abaixo para ativar a matriz de permissões.</td></tr>`
    : users
        .map((u) => {
          const isSelf = Boolean(session && session.email && String(u.email || '').toLowerCase() === session.email.toLowerCase());
          const canDeleteThis = !isSelf && (isSuper || (canManageOps && u.role === 'operador'));
          const lastInfo = lastAccessMap[String(u.email || '').toLowerCase()];
          const lastText = lastInfo
            ? `${formatDateTimeBr(lastInfo.created_at)} <span class="access-meta-muted">(${esc(EVENT_LABELS[lastInfo.evento] || lastInfo.evento)})</span>`
            : '<span class="access-meta-muted">Sem registro</span>';
          return `
            <tr>
              <td><strong>${esc(u.nome || 'Sem nome')}</strong></td>
              <td>${esc(u.email)}</td>
              <td><span class="role-badge role-badge--${esc(u.role)}">${esc(brandConfig.ROLE_LABELS[u.role] || u.role)}</span></td>
              <td>${u.ativo ? 'Ativo' : 'Inativo'}</td>
              <td>${lastText}</td>
              <td style="text-align:right;">
                ${
                  isSelf
                    ? '<span style="color:var(--color-text-muted);font-size:0.78rem;font-weight:600;">Você</span>'
                    : canDeleteThis
                      ? `<button type="button" class="btn btn-ghost btn-xs action-danger btn-remove-user-role" data-user-id="${esc(u.user_id)}" data-email="${esc(u.email)}">Remover</button>`
                      : '<span style="color:var(--color-text-muted);font-size:0.78rem;">Protegido</span>'
                }
              </td>
            </tr>
          `;
        })
        .join('');

  const logRows = filteredLogs.length === 0
    ? `<tr><td colspan="5" style="text-align:center;color:var(--color-text-muted);padding:18px;">Nenhum registro de acesso encontrado. Novos logins e aberturas do sistema aparecerão aqui automaticamente após aplicar a migração SQL da Fase 1.</td></tr>`
    : filteredLogs
        .slice(0, 60)
        .map((log) => {
          const ev = String(log.evento || 'acesso');
          return `
            <tr>
              <td style="white-space:nowrap;">${esc(formatDateTimeBr(log.created_at))}</td>
              <td>
                <strong>${esc(log.nome || 'Usuário')}</strong>
                <div class="access-meta-muted">${esc(log.email || '')}</div>
              </td>
              <td><span class="role-badge role-badge--${esc(log.role || 'operador')}">${esc(brandConfig.ROLE_LABELS[log.role] || log.role || '')}</span></td>
              <td><span class="access-event-pill access-event-pill--${esc(ev)}">${esc(EVENT_LABELS[ev] || ev)}</span></td>
              <td><span class="access-meta-muted">${esc(log.dispositivo || 'Navegador')}</span></td>
            </tr>
          `;
        })
        .join('');

  container.innerHTML = `
    <div class="settings-card">
      <div class="settings-card-header">
        <div>
          <h3>Seu Acesso Atual</h3>
          <p class="settings-card-sub">
            Sessão: <strong>${esc((session && session.email) || 'Modo offline')}</strong> —
            Perfil: <span class="role-badge role-badge--${esc(currentRole)}">${esc(brandConfig.ROLE_LABELS[currentRole] || currentRole)}</span>
          </p>
        </div>
      </div>

      <div class="settings-roles-legend">
        <div><strong>Super Admin:</strong> Controle total, incluindo ligar/desligar serviços da brand e todos os usuários.</div>
        <div><strong>Admin da Brand:</strong> Edita marca, design, categorias e operadores; não altera serviços contratados.</div>
        <div><strong>Operador:</strong> Acesso restrito à operação diária (Pedidos, Produção e Produtos).</div>
      </div>
    </div>

    ${
      canManageOps
        ? `<div class="settings-card">
             <div class="settings-card-header">
               <div>
                 <h3>Vincular / Atualizar Perfil de Usuário</h3>
                 <p class="settings-card-sub">O usuário precisa existir previamente em Supabase → Authentication → Users.</p>
               </div>
             </div>
             <form id="settingsUserRoleForm" class="settings-form-grid">
               <div class="form-field">
                 <label for="cfg-user-email">E-mail do Usuário *</label>
                 <input type="email" id="cfg-user-email" placeholder="usuario@marca.com" required>
               </div>
               <div class="form-field">
                 <label for="cfg-user-nome">Nome de Exibição</label>
                 <input type="text" id="cfg-user-nome" placeholder="Ex.: Maria (Balcão)">
               </div>
               <div class="form-field">
                 <label for="cfg-user-role">Perfil *</label>
                 <select id="cfg-user-role">${roleOptions}</select>
               </div>
               <div class="form-field">
                 <label for="cfg-user-ativo">Status</label>
                 <select id="cfg-user-ativo">
                   <option value="true" selected>Ativo</option>
                   <option value="false">Inativo</option>
                 </select>
               </div>
               <div class="settings-actions-row form-field-full">
                 <button type="submit" class="btn btn-primary">Salvar Perfil</button>
               </div>
             </form>
           </div>`
        : ''
    }

    <div class="settings-card">
      <div class="settings-card-header">
        <div>
          <h3>Usuários com Perfil Atribuído</h3>
        </div>
        <button type="button" id="btnReloadUserRoles" class="btn btn-ghost btn-sm">Atualizar lista</button>
      </div>
      <div class="settings-table-wrap">
        <table class="settings-table">
          <thead>
            <tr>
              <th>Nome</th>
              <th>E-mail</th>
              <th>Perfil</th>
              <th>Status</th>
              <th>Último acesso</th>
              <th style="text-align:right;">Ações</th>
            </tr>
          </thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>
    </div>

    <div class="settings-card">
      <div class="settings-card-header">
        <div>
          <h3>Histórico de Acessos</h3>
          <p class="settings-card-sub">Registro automático de login, abertura de sessão e saída (horário oficial do servidor).</p>
        </div>
        <button type="button" id="btnReloadAccessLogs" class="btn btn-ghost btn-sm">Atualizar histórico</button>
      </div>
      <div class="access-logs-filters">
        <input type="search" id="cfg-access-search" class="settings-inline-input" placeholder="Filtrar por nome, e-mail ou dispositivo..." value="${esc(accessLogEmailFilter)}">
        <select id="cfg-access-event" class="settings-inline-select">
          <option value="" ${accessLogEventFilter === '' ? 'selected' : ''}>Todos os eventos</option>
          <option value="login" ${accessLogEventFilter === 'login' ? 'selected' : ''}>Login</option>
          <option value="acesso" ${accessLogEventFilter === 'acesso' ? 'selected' : ''}>Acesso (sessão salva)</option>
          <option value="logout" ${accessLogEventFilter === 'logout' ? 'selected' : ''}>Logout</option>
        </select>
      </div>
      <div class="settings-table-wrap">
        <table class="settings-table">
          <thead>
            <tr>
              <th>Data / Hora</th>
              <th>Usuário</th>
              <th>Perfil</th>
              <th>Evento</th>
              <th>Dispositivo</th>
            </tr>
          </thead>
          <tbody>${logRows}</tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector('#btnReloadUserRoles')?.addEventListener('click', async () => {
    await Promise.all([storage.loadUserRoles(), storage.loadAccessLogs()]);
    renderUsuariosTab(container, currentRole);
  });

  container.querySelector('#btnReloadAccessLogs')?.addEventListener('click', async () => {
    await storage.loadAccessLogs({ limit: 100 });
    renderUsuariosTab(container, currentRole);
  });

  container.querySelector('#cfg-access-search')?.addEventListener('input', (e) => {
    accessLogEmailFilter = e.target.value || '';
    renderUsuariosTab(container, currentRole);
    const inp = container.querySelector('#cfg-access-search');
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  });

  container.querySelector('#cfg-access-event')?.addEventListener('change', (e) => {
    accessLogEventFilter = e.target.value || '';
    renderUsuariosTab(container, currentRole);
  });

  container.querySelector('#settingsUserRoleForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = container.querySelector('#cfg-user-email').value.trim();
    const nome = container.querySelector('#cfg-user-nome').value.trim();
    const role = container.querySelector('#cfg-user-role').value;
    const ativo = container.querySelector('#cfg-user-ativo').value === 'true';
    try {
      await storage.saveUserRoleByEmail({ email, nome, role, ativo });
      showToast(`Perfil de ${email} salvo como ${brandConfig.ROLE_LABELS[role]}.`);
      renderUsuariosTab(container, currentRole);
    } catch (err) {
      showToast(err && err.message ? err.message : 'Falha ao salvar perfil.', 'error');
    }
  });

  container.querySelectorAll('.btn-remove-user-role').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const uid = btn.dataset.userId;
      const email = btn.dataset.email;
      try {
        await storage.removeUserRole(uid);
        showToast(`Perfil de ${email} removido.`);
        renderUsuariosTab(container, currentRole);
      } catch (err) {
        showToast(err && err.message ? err.message : 'Falha ao remover perfil.', 'error');
      }
    });
  });
}

/* ---------- Persistência & Render Principal ---------- */

async function persistDraft(successMsg) {
  const validation = brandConfig.validateBrandSettings(draftSettings);
  if (!validation.valid) {
    const firstErr = Object.values(validation.errors)[0] || 'Verifique os campos informados.';
    showToast(firstErr, 'error');
    return;
  }

  try {
    const saved = await storage.saveBrandSettings(draftSettings);
    draftSettings = JSON.parse(JSON.stringify(saved));
    themeEngine.applyAllBrandSettings(saved, storage.getCurrentUserRole());
    showToast(successMsg);
    onChange(saved);
  } catch (err) {
    showToast(err && err.message ? err.message : 'Erro ao salvar configurações.', 'error');
  }
}

function bindTabEvents() {
  if (eventsBound) return;
  eventsBound = true;

  const tabsWrap = document.getElementById('settingsSubtabs');
  if (!tabsWrap) return;

  tabsWrap.addEventListener('click', (e) => {
    const btn = e.target.closest('.settings-subtab-btn');
    if (!btn) return;
    activeSubtab = btn.dataset.subtab || 'marca';
    if (activeSubtab === 'usuarios') {
      Promise.all([storage.loadUserRoles(), storage.loadAccessLogs({ limit: 100 })])
        .then(() => renderActiveSubtab())
        .catch(() => renderActiveSubtab());
    } else {
      renderActiveSubtab();
    }
  });
}

function renderActiveSubtab() {
  const role = storage.getCurrentUserRole();
  const canEditBrand = brandConfig.canPerformAction(role, 'edit_brand');
  const canEditServices = brandConfig.canPerformAction(role, 'edit_services');

  document.querySelectorAll('.settings-subtab-btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.subtab === activeSubtab);
  });

  const roleBadge = document.getElementById('settingsCurrentRoleBadge');
  if (roleBadge) {
    roleBadge.textContent = brandConfig.ROLE_LABELS[role] || role;
    roleBadge.className = `role-badge role-badge--${role}`;
  }

  const content = document.getElementById('settingsSubtabContent');
  if (!content) return;

  if (!draftSettings) {
    resetDraftFromStorage();
  }

  switch (activeSubtab) {
    case 'design':
      renderDesignTab(content, canEditBrand);
      break;
    case 'categorias':
      renderCategoriasTab(content, canEditBrand);
      break;
    case 'servicos':
      renderServicosTab(content, canEditServices);
      break;
    case 'usuarios':
      renderUsuariosTab(content, role);
      break;
    case 'marca':
    default:
      renderMarcaTab(content, canEditBrand);
      break;
  }
}

/** Inicializa eventos e renderiza a Tela de Configurações Geral. */
export function render() {
  bindTabEvents();
  resetDraftFromStorage();
  renderActiveSubtab();
  if (activeSubtab === 'usuarios') {
    Promise.all([storage.loadUserRoles(), storage.loadAccessLogs({ limit: 100 })])
      .then(() => renderActiveSubtab())
      .catch(() => {});
  }
}

/** Abre diretamente uma sub-aba específica (ex.: 'usuarios'). */
export function openSubtab(subtab) {
  activeSubtab = subtab || 'marca';
  render();
}
