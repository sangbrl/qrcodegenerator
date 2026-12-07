import './styles/main.css';
import QRCodeStyling from 'qr-code-styling';
import { UI_ICONS, CENTER_BADGES, buildBadgeDataUri } from './icons.js';
import { evaluateScannability, getSuggestedFilename } from './qrPayload.js';
import {
  buildQrStylingOptions,
  downloadSinglePng,
  downloadSingleSvg,
  downloadSinglePdf,
  renderStickerToDataUrl,
  renderStickerToPngBlob,
} from './qrRenderer.js';
import { generateA4StickerPdf } from './printSheet.js';

const STORAGE_KEY = 'qr_studio_queue_v1';

const QR_TYPES = [
  { id: 'url', label: 'Site / Link', icon: 'url', title: '2. Endereço do site', hint: 'Link direto para o navegador' },
  { id: 'wifi', label: 'Wi-Fi', icon: 'wifi', title: '2. Dados da rede Wi-Fi', hint: 'Conecta iOS e Android automaticamente' },
  { id: 'whatsapp', label: 'WhatsApp', icon: 'whatsapp', title: '2. Número do WhatsApp', hint: 'Abre conversa pronta no celular' },
  { id: 'text', label: 'Texto', icon: 'text', title: '2. Texto livre', hint: 'Avisos, versículos ou instruções' },
  { id: 'email', label: 'E-mail', icon: 'email', title: '2. Enviar e-mail', hint: 'Abre o app de e-mail preenchido' },
  { id: 'vcard', label: 'Contato', icon: 'vcard', title: '2. Cartão de contato (vCard)', hint: 'Salva direto na agenda do celular' },
];

const PALETTES = [
  { name: 'Clássico P&B', fg: '#18181B', fg2: '#18181B', bg: '#FFFFFF', corner: '#18181B', accent: '#18181B', gradient: false },
  { name: 'Verde Floresta', fg: '#0F5132', fg2: '#1B4332', bg: '#FFFFFF', corner: '#0B3B24', accent: '#0F5132', gradient: false },
  { name: 'Marinho Editorial', fg: '#1E3A5F', fg2: '#0F172A', bg: '#FFFFFF', corner: '#1E3A5F', accent: '#1E3A5F', gradient: true },
  { name: 'Carvão & Ouro', fg: '#27272A', fg2: '#78350F', bg: '#FFFFFF', corner: '#92400E', accent: '#27272A', gradient: false },
  { name: 'Terracota', fg: '#7C2D12', fg2: '#9A3412', bg: '#FFFFFF', corner: '#7C2D12', accent: '#7C2D12', gradient: false },
];

const DOT_TYPES = [
  { id: 'rounded', label: 'Arredondado' },
  { id: 'square', label: 'Quadrado' },
  { id: 'dots', label: 'Pontos' },
  { id: 'classy', label: 'Classy' },
  { id: 'classy-rounded', label: 'Classy Suave' },
  { id: 'extra-rounded', label: 'Extra Suave' },
];

const CORNER_SQUARE_TYPES = [
  { id: 'extra-rounded', label: 'Suave' },
  { id: 'square', label: 'Quadrado' },
  { id: 'dot', label: 'Circular' },
];

const CORNER_DOT_TYPES = [
  { id: 'dot', label: 'Redondo' },
  { id: 'square', label: 'Quadrado' },
];

const FRAME_STYLES = [
  { id: 'none', label: 'Sem moldura', sub: 'Só o QR Code' },
  { id: 'card-full', label: 'Cartão Completo', sub: 'Topo + Rodapé' },
  { id: 'banner-bottom', label: 'Faixa Inferior', sub: 'Botão destaque' },
  { id: 'card-minimal', label: 'Minimalista', sub: 'Borda limpa' },
];

const ECC_LEVELS = [
  { id: 'L', label: 'Baixa (L)', sub: '7% dano' },
  { id: 'M', label: 'Média (M)', sub: '15% dano' },
  { id: 'Q', label: 'Boa (Q)', sub: '25% dano' },
  { id: 'H', label: 'Alta (H)', sub: '30% · Ideal' },
];

// Reactive application state
const state = {
  type: 'url',
  data: {
    url: 'https://minhaigreja.com.br',
    wifiSsid: 'Igreja_Visitantes',
    wifiPassword: '',
    wifiSecurity: 'WPA',
    wifiHidden: false,
    waPhone: '',
    waMessage: 'Olá! Gostaria de mais informações sobre os cultos.',
    text: '',
    emailTo: '',
    emailSubject: '',
    emailBody: '',
    vcardName: '',
    vcardOrg: '',
    vcardPhone: '',
    vcardEmail: '',
    vcardUrl: '',
  },
  style: {
    dotType: 'rounded',
    cornerSquareType: 'extra-rounded',
    cornerDotType: 'dot',
    fgColor: '#18181B',
    fgColor2: '#0F5132',
    bgColor: '#FFFFFF',
    bgTransparent: false,
    useGradient: false,
    gradientType: 'linear',
    gradientRotation: 45,
    customCornerColor: false,
    cornerColor: '#0F5132',
  },
  logo: {
    badgeId: 'globe',
    customDataUrl: '',
    customFileName: '',
    size: 0.32,
    margin: 6,
  },
  frame: {
    enabled: true,
    style: 'card-full',
    title: 'VISITE NOSSO SITE',
    subtitle: 'Aponte a câmera do celular',
    cardBg: '#FFFFFF',
    accentColor: '#18181B',
    textColor: '#FFFFFF',
  },
  quality: {
    ecc: 'H',
    margin: 12,
    exportSize: 1024,
  },
};

const sheetState = {
  layoutMode: 'grid',
  perPage: 6,
  showCutMarks: true,
  dualHeader: 'BEM-VINDO À NOSSA IGREJA',
  dualLeftId: null,
  dualRightId: null,
};

let savedQueue = [];
let qrInstance = null;
let toastTimer = null;
let wifiPassVisible = false;

// DOM helpers
const $ = (id) => document.getElementById(id);

function showToast(message) {
  const el = $('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function loadQueue() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) savedQueue = JSON.parse(raw);
  } catch {
    savedQueue = [];
  }
}

function persistQueue() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(savedQueue));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

// Inject static UI icons
function mountStaticIcons() {
  $('iconPrinterTop').innerHTML = UI_ICONS.printer;
  $('iconPresetSite').innerHTML = UI_ICONS.url;
  $('iconPresetWifi').innerHTML = UI_ICONS.wifi;
  $('iconDownloadPng').innerHTML = UI_ICONS.download;
  $('iconCopy').innerHTML = UI_ICONS.copy;
  $('iconDownloadSvg').innerHTML = UI_ICONS.download;
  $('iconDownloadPdf').innerHTML = UI_ICONS.download;
  $('iconSaveQueue').innerHTML = UI_ICONS.plus;
  $('iconPrinterQueue').innerHTML = UI_ICONS.layers;
  $('btnClosePrintModal').innerHTML = UI_ICONS.close;
  $('iconDownloadA4').innerHTML = UI_ICONS.download;
}

// Render Type Selector
function renderTypeSelector() {
  const container = $('typeSelector');
  container.innerHTML = QR_TYPES.map(
    (t) => `
      <button type="button" class="type-btn ${state.type === t.id ? 'active' : ''}" data-type="${t.id}" role="tab" aria-selected="${state.type === t.id}">
        ${UI_ICONS[t.icon]}
        <span>${t.label}</span>
      </button>
    `
  ).join('');

  container.querySelectorAll('.type-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.type = btn.dataset.type;
      renderTypeSelector();
      renderContentForm();
      updateQrPreview();
    });
  });
}

// Render Dynamic Content Form
function renderContentForm() {
  const meta = QR_TYPES.find((t) => t.id === state.type);
  $('contentPanelTitle').textContent = meta.title;
  $('contentPanelHint').textContent = meta.hint;

  const container = $('contentFormContainer');

  if (state.type === 'url') {
    container.innerHTML = `
      <div class="field">
        <label for="inputUrl">Link do site</label>
        <input type="url" id="inputUrl" class="input input-mono" placeholder="https://suaigreja.com.br" value="${escapeAttr(state.data.url)}" />
        <p class="field-helper">Pode colar com ou sem "https://". Links curtos deixam o QR Code menos denso e mais fácil de ler à distância.</p>
      </div>
    `;
    $('inputUrl').addEventListener('input', (e) => {
      state.data.url = e.target.value;
      updateQrPreview();
    });
  } else if (state.type === 'wifi') {
    container.innerHTML = `
      <div class="form-row">
        <div class="field">
          <label for="inputWifiSsid">Nome da rede Wi-Fi (SSID)</label>
          <input type="text" id="inputWifiSsid" class="input input-mono" placeholder="Ex: Igreja_Visitantes" value="${escapeAttr(state.data.wifiSsid)}" />
        </div>
        <div class="field">
          <label for="inputWifiSecurity">Segurança</label>
          <select id="inputWifiSecurity" class="select">
            <option value="WPA" ${state.data.wifiSecurity === 'WPA' ? 'selected' : ''}>WPA / WPA2 / WPA3 (Padrão)</option>
            <option value="WEP" ${state.data.wifiSecurity === 'WEP' ? 'selected' : ''}>WEP (Antigo)</option>
            <option value="nopass" ${state.data.wifiSecurity === 'nopass' ? 'selected' : ''}>Rede Aberta (Sem senha)</option>
          </select>
        </div>
      </div>
      <div class="field" id="wifiPasswordField" style="${state.data.wifiSecurity === 'nopass' ? 'display:none' : ''}">
        <label for="inputWifiPassword">Senha do Wi-Fi</label>
        <div class="input-with-btn">
          <input type="${wifiPassVisible ? 'text' : 'password'}" id="inputWifiPassword" class="input input-mono" placeholder="Digite a senha exata da rede" value="${escapeAttr(state.data.wifiPassword)}" />
          <button type="button" id="btnToggleWifiPass" class="icon-inline-btn" aria-label="Mostrar ou ocultar senha">
            ${wifiPassVisible ? UI_ICONS.eyeOff : UI_ICONS.eye}
          </button>
        </div>
        <p class="field-helper">Maiúsculas, minúsculas e símbolos são preservados automaticamente no padrão oficial de iOS e Android.</p>
      </div>
      <label class="checkbox-row">
        <input type="checkbox" id="inputWifiHidden" ${state.data.wifiHidden ? 'checked' : ''} />
        Rede oculta (SSID não aparece na busca)
      </label>
    `;

    $('inputWifiSsid').addEventListener('input', (e) => {
      state.data.wifiSsid = e.target.value;
      updateQrPreview();
    });
    $('inputWifiSecurity').addEventListener('change', (e) => {
      state.data.wifiSecurity = e.target.value;
      $('wifiPasswordField').style.display = e.target.value === 'nopass' ? 'none' : '';
      updateQrPreview();
    });
    $('inputWifiPassword').addEventListener('input', (e) => {
      state.data.wifiPassword = e.target.value;
      updateQrPreview();
    });
    $('btnToggleWifiPass').addEventListener('click', () => {
      wifiPassVisible = !wifiPassVisible;
      const input = $('inputWifiPassword');
      input.type = wifiPassVisible ? 'text' : 'password';
      $('btnToggleWifiPass').innerHTML = wifiPassVisible ? UI_ICONS.eyeOff : UI_ICONS.eye;
    });
    $('inputWifiHidden').addEventListener('change', (e) => {
      state.data.wifiHidden = e.target.checked;
      updateQrPreview();
    });
  } else if (state.type === 'whatsapp') {
    container.innerHTML = `
      <div class="field">
        <label for="inputWaPhone">Número do WhatsApp (com DDD)</label>
        <input type="tel" id="inputWaPhone" class="input input-mono" placeholder="Ex: 11 99999-9999" value="${escapeAttr(state.data.waPhone)}" />
        <p class="field-helper">O código do Brasil (+55) é adicionado automaticamente se você digitar apenas DDD + número.</p>
      </div>
      <div class="field">
        <label for="inputWaMessage">Mensagem inicial (opcional)</label>
        <textarea id="inputWaMessage" class="textarea" placeholder="Ex: Olá! Quero fazer parte de um grupo...">${escapeHtml(state.data.waMessage)}</textarea>
      </div>
    `;
    $('inputWaPhone').addEventListener('input', (e) => {
      state.data.waPhone = e.target.value;
      updateQrPreview();
    });
    $('inputWaMessage').addEventListener('input', (e) => {
      state.data.waMessage = e.target.value;
      updateQrPreview();
    });
  } else if (state.type === 'text') {
    container.innerHTML = `
      <div class="field">
        <label for="inputText">Conteúdo do texto</label>
        <textarea id="inputText" class="textarea" placeholder="Digite qualquer mensagem, aviso ou informação...">${escapeHtml(state.data.text)}</textarea>
      </div>
    `;
    $('inputText').addEventListener('input', (e) => {
      state.data.text = e.target.value;
      updateQrPreview();
    });
  } else if (state.type === 'email') {
    container.innerHTML = `
      <div class="form-row">
        <div class="field">
          <label for="inputEmailTo">E-mail de destino</label>
          <input type="email" id="inputEmailTo" class="input" placeholder="contato@igreja.com.br" value="${escapeAttr(state.data.emailTo)}" />
        </div>
        <div class="field">
          <label for="inputEmailSubject">Assunto (opcional)</label>
          <input type="text" id="inputEmailSubject" class="input" placeholder="Pedido de oração" value="${escapeAttr(state.data.emailSubject)}" />
        </div>
      </div>
      <div class="field">
        <label for="inputEmailBody">Mensagem (opcional)</label>
        <textarea id="inputEmailBody" class="textarea" placeholder="Corpo do e-mail...">${escapeHtml(state.data.emailBody)}</textarea>
      </div>
    `;
    $('inputEmailTo').addEventListener('input', (e) => {
      state.data.emailTo = e.target.value;
      updateQrPreview();
    });
    $('inputEmailSubject').addEventListener('input', (e) => {
      state.data.emailSubject = e.target.value;
      updateQrPreview();
    });
    $('inputEmailBody').addEventListener('input', (e) => {
      state.data.emailBody = e.target.value;
      updateQrPreview();
    });
  } else if (state.type === 'vcard') {
    container.innerHTML = `
      <div class="form-row">
        <div class="field">
          <label for="inputVcardName">Nome completo</label>
          <input type="text" id="inputVcardName" class="input" placeholder="Secretaria da Igreja" value="${escapeAttr(state.data.vcardName)}" />
        </div>
        <div class="field">
          <label for="inputVcardOrg">Igreja / Organização</label>
          <input type="text" id="inputVcardOrg" class="input" placeholder="Igreja Comunidade" value="${escapeAttr(state.data.vcardOrg)}" />
        </div>
      </div>
      <div class="form-row">
        <div class="field">
          <label for="inputVcardPhone">Telefone / WhatsApp</label>
          <input type="tel" id="inputVcardPhone" class="input" placeholder="(11) 99999-9999" value="${escapeAttr(state.data.vcardPhone)}" />
        </div>
        <div class="field">
          <label for="inputVcardEmail">E-mail</label>
          <input type="email" id="inputVcardEmail" class="input" placeholder="contato@igreja.com.br" value="${escapeAttr(state.data.vcardEmail)}" />
        </div>
      </div>
      <div class="field">
        <label for="inputVcardUrl">Site (opcional)</label>
        <input type="url" id="inputVcardUrl" class="input input-mono" placeholder="https://suaigreja.com.br" value="${escapeAttr(state.data.vcardUrl)}" />
      </div>
    `;
    ['vcardName', 'vcardOrg', 'vcardPhone', 'vcardEmail', 'vcardUrl'].forEach((key) => {
      const id = 'input' + key.charAt(0).toUpperCase() + key.slice(1);
      $(id).addEventListener('input', (e) => {
        state.data[key] = e.target.value;
        updateQrPreview();
      });
    });
  }
}

function escapeAttr(str) {
  return String(str || '').replace(/"/g, '&quot;');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Render Customization Option Grids
function renderOptionControls() {
  // Palettes
  $('paletteRow').innerHTML = PALETTES.map(
    (p, idx) => `
      <button type="button" class="palette-btn" data-palette="${idx}">
        <span class="palette-swatch" style="background: ${p.gradient ? `linear-gradient(135deg, ${p.fg}, ${p.fg2})` : p.fg};"></span>
        <span>${p.name}</span>
      </button>
    `
  ).join('');

  $('paletteRow').querySelectorAll('.palette-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = PALETTES[Number(btn.dataset.palette)];
      state.style.fgColor = p.fg;
      state.style.fgColor2 = p.fg2;
      state.style.bgColor = p.bg;
      state.style.bgTransparent = false;
      state.style.useGradient = p.gradient;
      state.style.cornerColor = p.corner;
      state.style.customCornerColor = p.corner !== p.fg;
      state.frame.accentColor = p.accent;
      syncControlsFromState();
      renderBadgeGallery();
      updateQrPreview();
    });
  });

  // Dot types
  $('dotTypeGrid').innerHTML = DOT_TYPES.map(
    (d) => `<button type="button" class="opt-btn ${state.style.dotType === d.id ? 'active' : ''}" data-dot="${d.id}">${d.label}</button>`
  ).join('');
  $('dotTypeGrid').querySelectorAll('.opt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.style.dotType = btn.dataset.dot;
      renderOptionControls();
      updateQrPreview();
    });
  });

  // Corner squares
  $('cornerSquareGrid').innerHTML = CORNER_SQUARE_TYPES.map(
    (c) => `<button type="button" class="opt-btn ${state.style.cornerSquareType === c.id ? 'active' : ''}" data-csq="${c.id}">${c.label}</button>`
  ).join('');
  $('cornerSquareGrid').querySelectorAll('.opt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.style.cornerSquareType = btn.dataset.csq;
      renderOptionControls();
      updateQrPreview();
    });
  });

  // Corner dots
  $('cornerDotGrid').innerHTML = CORNER_DOT_TYPES.map(
    (c) => `<button type="button" class="opt-btn ${state.style.cornerDotType === c.id ? 'active' : ''}" data-cdot="${c.id}">${c.label}</button>`
  ).join('');
  $('cornerDotGrid').querySelectorAll('.opt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.style.cornerDotType = btn.dataset.cdot;
      renderOptionControls();
      updateQrPreview();
    });
  });

  // Frame styles
  const activeFrameStyle = state.frame.enabled ? state.frame.style : 'none';
  $('frameStyleGrid').innerHTML = FRAME_STYLES.map(
    (f) => `
      <button type="button" class="opt-btn ${activeFrameStyle === f.id ? 'active' : ''}" data-frame="${f.id}">
        <span>${f.label}</span>
        <small>${f.sub}</small>
      </button>
    `
  ).join('');
  $('frameStyleGrid').querySelectorAll('.opt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.frame;
      if (val === 'none') {
        state.frame.enabled = false;
        state.frame.style = 'none';
      } else {
        state.frame.enabled = true;
        state.frame.style = val;
      }
      $('frameFieldsWrap').style.display = state.frame.enabled ? '' : 'none';
      renderOptionControls();
      updateQrPreview();
    });
  });

  // ECC Levels
  $('eccGrid').innerHTML = ECC_LEVELS.map(
    (e) => `
      <button type="button" class="opt-btn ${state.quality.ecc === e.id ? 'active' : ''}" data-ecc="${e.id}">
        <span>${e.label}</span>
        <small>${e.sub}</small>
      </button>
    `
  ).join('');
  $('eccGrid').querySelectorAll('.opt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.quality.ecc = btn.dataset.ecc;
      renderOptionControls();
      updateQrPreview();
    });
  });
}

function renderBadgeGallery() {
  const container = $('badgeGrid');
  const activeBadge = state.logo.customDataUrl ? '__custom__' : state.logo.badgeId;

  container.innerHTML = CENTER_BADGES.map((b) => {
    const imgHtml =
      b.id === 'none'
        ? `<span style="width:28px;height:28px;display:grid;place-items:center;border-radius:7px;border:1px dashed var(--border-strong);font-size:12px;">—</span>`
        : `<img src="${buildBadgeDataUri(b.id, state.style.fgColor, '#FFFFFF')}" alt="${b.label}" />`;
    return `
      <button type="button" class="badge-btn ${activeBadge === b.id ? 'active' : ''}" data-badge="${b.id}">
        ${imgHtml}
        <span>${b.label}</span>
      </button>
    `;
  }).join('');

  container.querySelectorAll('.badge-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.logo.badgeId = btn.dataset.badge;
      state.logo.customDataUrl = '';
      state.logo.customFileName = '';
      if (state.logo.badgeId !== 'none' && state.quality.ecc !== 'H') {
        state.quality.ecc = 'H';
        renderOptionControls();
      }
      updateLogoUploadUi();
      renderBadgeGallery();
      updateQrPreview();
    });
  });
}

function updateLogoUploadUi() {
  const thumb = $('logoPreviewThumb');
  if (state.logo.customDataUrl) {
    thumb.innerHTML = `<img src="${state.logo.customDataUrl}" alt="Logo enviado" />`;
    $('logoUploadLabel').textContent = state.logo.customFileName || 'Logo personalizado ativo';
    $('btnRemoveLogo').style.display = '';
  } else {
    thumb.innerHTML = UI_ICONS.upload;
    $('logoUploadLabel').textContent = 'Enviar imagem (PNG, SVG ou JPG)';
    $('btnRemoveLogo').style.display = 'none';
  }
}

// Sync input controls from state (useful when applying presets or loading from queue)
function syncControlsFromState() {
  $('fgColorPicker').value = state.style.fgColor;
  $('fgColorHex').value = state.style.fgColor.toUpperCase();
  $('bgColorPicker').value = state.style.bgColor;
  $('bgColorHex').value = state.style.bgColor.toUpperCase();
  $('bgTransparentCheck').checked = state.style.bgTransparent;
  $('bgColorControl').style.opacity = state.style.bgTransparent ? '0.45' : '1';

  $('useGradientCheck').checked = state.style.useGradient;
  $('gradientControls').style.display = state.style.useGradient ? '' : 'none';
  $('fgColor2Picker').value = state.style.fgColor2;
  $('fgColor2Hex').value = state.style.fgColor2.toUpperCase();
  $('gradientTypeSelect').value = state.style.gradientType;

  $('customCornerColorCheck').checked = state.style.customCornerColor;
  $('cornerColorWrap').style.display = state.style.customCornerColor ? '' : 'none';
  $('cornerColorPicker').value = state.style.cornerColor;
  $('cornerColorHex').value = state.style.cornerColor.toUpperCase();

  $('logoSizeRange').value = Math.round(state.logo.size * 100);
  $('logoSizeVal').textContent = `${Math.round(state.logo.size * 100)}%`;
  $('logoMarginRange').value = state.logo.margin;
  $('logoMarginVal').textContent = `${state.logo.margin} px`;

  $('frameFieldsWrap').style.display = state.frame.enabled ? '' : 'none';
  $('frameTitleInput').value = state.frame.title;
  $('frameSubtitleInput').value = state.frame.subtitle;
  $('frameAccentPicker').value = state.frame.accentColor;
  $('frameAccentHex').value = state.frame.accentColor.toUpperCase();
  $('frameTextPicker').value = state.frame.textColor;
  $('frameTextHex').value = state.frame.textColor.toUpperCase();

  $('qrMarginRange').value = state.quality.margin;
  $('qrMarginVal').textContent = `${state.quality.margin} px`;
  $('exportSizeSelect').value = String(state.quality.exportSize);

  updateLogoUploadUi();
  renderOptionControls();
  renderBadgeGallery();
}

function bindColorPair(pickerId, hexId, onChange) {
  const picker = $(pickerId);
  const hex = $(hexId);

  picker.addEventListener('input', (e) => {
    const val = e.target.value.toUpperCase();
    hex.value = val;
    onChange(val);
  });

  hex.addEventListener('input', (e) => {
    let val = e.target.value.trim();
    if (!val.startsWith('#')) val = '#' + val;
    if (/^#[0-9A-Fa-f]{6}$/.test(val)) {
      picker.value = val;
      onChange(val.toUpperCase());
    }
  });
}

// Live QR + Frame Preview Updater
function updateQrPreview() {
  const opts = buildQrStylingOptions(state, 240, 'svg');
  const mount = $('qrCanvasMount');

  if (!qrInstance) {
    qrInstance = new QRCodeStyling(opts);
    mount.innerHTML = '';
    qrInstance.append(mount);
  } else {
    qrInstance.update(opts);
  }

  // Update live sticker frame preview around the QR
  const preview = $('stickerPreview');
  const header = $('stickerHeader');
  const bannerBottom = $('stickerBannerBottom');
  const footer = $('stickerFooter');
  const footerTitle = $('stickerFooterTitle');
  const footerSub = $('stickerFooterSub');

  header.style.display = 'none';
  bannerBottom.style.display = 'none';
  footer.style.display = 'none';
  preview.style.borderColor = '';
  preview.style.background = '';

  if (state.frame.enabled && state.frame.style !== 'none') {
    preview.classList.add('has-frame');
    preview.style.background = state.frame.cardBg;

    if (state.frame.style === 'card-full') {
      header.style.display = 'block';
      header.style.background = state.frame.accentColor;
      header.style.color = state.frame.textColor;
      header.textContent = state.frame.title.trim() || 'NOSSA IGREJA';

      footer.style.display = 'block';
      footerTitle.style.display = 'none';
      footerSub.style.display = 'block';
      footerSub.textContent = state.frame.subtitle.trim() || 'Aponte a câmera do celular';
    } else if (state.frame.style === 'banner-bottom') {
      bannerBottom.style.display = 'block';
      bannerBottom.style.background = state.frame.accentColor;
      bannerBottom.style.color = state.frame.textColor;
      bannerBottom.textContent = state.frame.title.trim() || 'ESCANEIE AQUI';
    } else if (state.frame.style === 'card-minimal') {
      preview.style.borderColor = state.frame.accentColor;
      footer.style.display = 'block';
      footerTitle.style.display = 'block';
      footerTitle.style.color = state.frame.accentColor;
      footerTitle.textContent = state.frame.title.trim() || 'ESCANEIE AQUI';

      if (state.frame.subtitle.trim()) {
        footerSub.style.display = 'block';
        footerSub.textContent = state.frame.subtitle.trim();
      } else {
        footerSub.style.display = 'none';
      }
    }
  } else {
    preview.classList.remove('has-frame');
  }

  // Update scannability diagnostics
  const diag = evaluateScannability(state);
  const scanEl = $('scanDiagnostics');
  scanEl.className = `scan-card ${diag.level}`;
  const icon = diag.level === 'excellent' ? UI_ICONS.check : UI_ICONS.alert;
  const warningsHtml = diag.warnings.length
    ? `<ul class="scan-warnings">${diag.warnings.map((w) => `<li>${w}</li>`).join('')}</ul>`
    : '';

  scanEl.innerHTML = `
    <div class="scan-head">
      <div class="scan-head-left">
        ${icon}
        <span>${diag.label}</span>
      </div>
      <span class="scan-ratio">${diag.ratio.toFixed(1)}:1 · ECC ${state.quality.ecc}</span>
    </div>
    ${warningsHtml}
  `;
}

// 1-Click Church Starter Templates
function applyChurchSiteTemplate() {
  state.type = 'url';
  state.data.url = state.data.url || 'https://suaigreja.com.br';
  state.logo.badgeId = 'globe';
  state.logo.customDataUrl = '';
  state.frame.enabled = true;
  state.frame.style = 'card-full';
  state.frame.title = 'NOSSO SITE';
  state.frame.subtitle = 'Programação, avisos e pedidos de oração';
  state.quality.ecc = 'H';
  renderTypeSelector();
  renderContentForm();
  syncControlsFromState();
  updateQrPreview();
  showToast('Modelo "Site da Igreja" carregado — edite o link e salve na fila!');
}

function applyChurchWifiTemplate() {
  state.type = 'wifi';
  state.data.wifiSsid = state.data.wifiSsid || 'Igreja_WiFi';
  state.data.wifiSecurity = 'WPA';
  state.logo.badgeId = 'wifi';
  state.logo.customDataUrl = '';
  state.frame.enabled = true;
  state.frame.style = 'card-full';
  state.frame.title = 'WI-FI DA IGREJA';
  state.frame.subtitle = 'Aponte a câmera para conectar grátis';
  state.quality.ecc = 'H';
  renderTypeSelector();
  renderContentForm();
  syncControlsFromState();
  updateQrPreview();
  showToast('Modelo "Wi-Fi da Igreja" carregado — digite o nome da rede e senha!');
}

// Saved Queue / Print Collection
function getQueueItemDisplayName(item) {
  if (item.state.frame.enabled && item.state.frame.title.trim()) {
    return item.state.frame.title.trim();
  }
  const typeObj = QR_TYPES.find((t) => t.id === item.state.type);
  return typeObj ? typeObj.label : 'QR Code';
}

function getQueueItemSummary(item) {
  const s = item.state;
  if (s.type === 'wifi') return `Wi-Fi: ${s.data.wifiSsid || 'Sem nome'}`;
  if (s.type === 'url') return s.data.url || 'Site';
  if (s.type === 'whatsapp') return `WhatsApp: ${s.data.waPhone || 'Número'}`;
  return getSuggestedFilename(s);
}

function renderQueue() {
  $('queueCount').textContent = String(savedQueue.length);
  const container = $('queueList');

  if (savedQueue.length === 0) {
    container.innerHTML = `
      <p class="queue-empty">
        Salve o QR do <strong>Site</strong> e o QR do <strong>Wi-Fi</strong> aqui para montar uma folha A4 de adesivos (individuais ou cartão duplo para os bancos).
      </p>
    `;
    return;
  }

  container.innerHTML = savedQueue
    .map(
      (item) => `
      <div class="queue-item" data-id="${item.id}">
        <img class="queue-thumb" src="${item.thumb}" alt="${escapeAttr(getQueueItemDisplayName(item))}" />
        <div class="queue-meta">
          <p class="queue-name">${escapeHtml(getQueueItemDisplayName(item))}</p>
          <p class="queue-sub">${escapeHtml(getQueueItemSummary(item))}</p>
        </div>
        <div class="queue-actions">
          <button type="button" class="btn btn-ghost btn-sm" data-load="${item.id}" title="Editar este QR">Editar</button>
          <button type="button" class="icon-btn danger" data-remove="${item.id}" aria-label="Remover">${UI_ICONS.trash}</button>
        </div>
      </div>
    `
    )
    .join('');

  container.querySelectorAll('[data-load]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const found = savedQueue.find((i) => i.id === btn.dataset.load);
      if (!found) return;
      Object.assign(state, deepClone(found.state));
      renderTypeSelector();
      renderContentForm();
      syncControlsFromState();
      updateQrPreview();
      showToast(`"${getQueueItemDisplayName(found)}" carregado no editor`);
    });
  });

  container.querySelectorAll('[data-remove]').forEach((btn) => {
    btn.addEventListener('click', () => {
      savedQueue = savedQueue.filter((i) => i.id !== btn.dataset.remove);
      persistQueue();
      renderQueue();
    });
  });
}

async function saveCurrentToQueue() {
  const thumb = await renderStickerToDataUrl(state, 420);
  const item = {
    id: `qr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    thumb,
    state: deepClone(state),
  };
  savedQueue.push(item);
  persistQueue();
  renderQueue();
  showToast(`"${getQueueItemDisplayName(item)}" salvo na fila de adesivos!`);
}

// A4 Print Sheet Modal
async function openPrintSheetModal() {
  // If queue is empty, automatically snapshot the current QR so user can print right away
  if (savedQueue.length === 0) {
    await saveCurrentToQueue();
  }

  // Default to dual mode automatically if user has >= 2 QRs saved (like Site + Wi-Fi!)
  if (savedQueue.length >= 2) {
    sheetState.layoutMode = 'dual';
    sheetState.perPage = 3;
    sheetState.dualLeftId = savedQueue[0].id;
    sheetState.dualRightId = savedQueue[1].id;
  } else {
    sheetState.layoutMode = 'grid';
    sheetState.perPage = 6;
  }

  syncPrintModalControls();
  renderA4LivePreview();
  $('printModal').classList.add('open');
}

function closePrintSheetModal() {
  $('printModal').classList.remove('open');
}

function syncPrintModalControls() {
  const isDual = sheetState.layoutMode === 'dual';
  $('sheetModeGrid').querySelectorAll('.opt-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === sheetState.layoutMode);
  });

  $('dualModeControls').style.display = isDual ? '' : 'none';
  $('dualHeaderInput').value = sheetState.dualHeader;
  $('cutMarksCheck').checked = sheetState.showCutMarks;

  // Populate left/right selects
  const optionsHtml = savedQueue
    .map((item) => `<option value="${item.id}">${escapeHtml(getQueueItemDisplayName(item))} (${escapeHtml(getQueueItemSummary(item))})</option>`)
    .join('');

  $('dualLeftSelect').innerHTML = optionsHtml;
  $('dualRightSelect').innerHTML = optionsHtml;
  if (sheetState.dualLeftId) $('dualLeftSelect').value = sheetState.dualLeftId;
  if (sheetState.dualRightId) $('dualRightSelect').value = sheetState.dualRightId;

  // Populate per-page options
  const perPageOpts = isDual
    ? [
        { val: 2, label: '2 cartões duplos grandes (18 × 13 cm)' },
        { val: 3, label: '3 cartões duplos médios (18 × 8,5 cm) · Ideal p/ bancos' },
        { val: 4, label: '4 cartões duplos compactos (18 × 6,3 cm)' },
      ]
    : [
        { val: 2, label: '2 adesivos grandes por folha A4' },
        { val: 4, label: '4 adesivos médios (2 × 2)' },
        { val: 6, label: '6 adesivos (2 × 3) · Ideal p/ bancos' },
        { val: 9, label: '9 adesivos (3 × 3)' },
        { val: 12, label: '12 adesivos compactos (3 × 4)' },
      ];

  $('perPageSelect').innerHTML = perPageOpts
    .map((o) => `<option value="${o.val}" ${sheetState.perPage === o.val ? 'selected' : ''}>${o.label}</option>`)
    .join('');

  if (isDual && savedQueue.length < 2) {
    $('sheetHelperNote').innerHTML =
      '<strong>Atenção:</strong> Você tem apenas 1 QR salvo. Salve o segundo QR (ex: Wi-Fi) para combinar 2 diferentes no Cartão Duplo.';
  } else {
    $('sheetHelperNote').innerHTML =
      'O PDF é gerado em tamanho real <strong>A4 (210 × 297 mm)</strong> pronto para imprimir em papel adesivo ou papel couchê.';
  }
}

function renderA4LivePreview() {
  const paper = $('a4PreviewPaper');
  if (savedQueue.length === 0) {
    paper.innerHTML = '';
    return;
  }

  const cutClass = sheetState.showCutMarks ? 'cut-marks' : '';

  if (sheetState.layoutMode === 'dual' && savedQueue.length >= 2) {
    const left = savedQueue.find((i) => i.id === sheetState.dualLeftId) || savedQueue[0];
    const right = savedQueue.find((i) => i.id === sheetState.dualRightId) || savedQueue[1];
    const rows = sheetState.perPage === 2 ? 2 : sheetState.perPage === 4 ? 4 : 3;

    paper.style.gridTemplateColumns = '1fr';
    paper.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;

    const headerHtml = sheetState.dualHeader.trim()
      ? `<div class="a4-dual-header">${escapeHtml(sheetState.dualHeader.trim().toUpperCase())}</div>`
      : '';

    paper.innerHTML = Array.from({ length: rows })
      .map(
        () => `
        <div class="a4-dual-card ${cutClass}">
          ${headerHtml}
          <div class="a4-dual-pair">
            <div class="a4-dual-slot"><img src="${left.thumb}" alt="QR Esquerda" /></div>
            <div class="a4-dual-divider"></div>
            <div class="a4-dual-slot"><img src="${right.thumb}" alt="QR Direita" /></div>
          </div>
        </div>
      `
      )
      .join('');
    return;
  }

  const gridMap = {
    2: { cols: 1, rows: 2 },
    4: { cols: 2, rows: 2 },
    6: { cols: 2, rows: 3 },
    9: { cols: 3, rows: 3 },
    12: { cols: 3, rows: 4 },
  };
  const { cols, rows } = gridMap[sheetState.perPage] || gridMap[6];
  const total = cols * rows;

  paper.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  paper.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;

  paper.innerHTML = Array.from({ length: total })
    .map((_, idx) => {
      const item = savedQueue[idx % savedQueue.length];
      return `<div class="a4-cell ${cutClass}"><img src="${item.thumb}" alt="QR" /></div>`;
    })
    .join('');
}

// Bind all global listeners
function bindEvents() {
  // Starter church templates
  $('presetChurchSite').addEventListener('click', applyChurchSiteTemplate);
  $('presetChurchWifi').addEventListener('click', applyChurchWifiTemplate);

  // Customization tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.tab-pane').forEach((p) => p.classList.toggle('active', p.dataset.pane === target));
    });
  });

  // Style color controls
  bindColorPair('fgColorPicker', 'fgColorHex', (val) => {
    state.style.fgColor = val;
    renderBadgeGallery();
    updateQrPreview();
  });
  bindColorPair('bgColorPicker', 'bgColorHex', (val) => {
    state.style.bgColor = val;
    state.style.bgTransparent = false;
    $('bgTransparentCheck').checked = false;
    $('bgColorControl').style.opacity = '1';
    updateQrPreview();
  });
  bindColorPair('fgColor2Picker', 'fgColor2Hex', (val) => {
    state.style.fgColor2 = val;
    updateQrPreview();
  });
  bindColorPair('cornerColorPicker', 'cornerColorHex', (val) => {
    state.style.cornerColor = val;
    updateQrPreview();
  });

  $('bgTransparentCheck').addEventListener('change', (e) => {
    state.style.bgTransparent = e.target.checked;
    $('bgColorControl').style.opacity = e.target.checked ? '0.45' : '1';
    updateQrPreview();
  });

  $('useGradientCheck').addEventListener('change', (e) => {
    state.style.useGradient = e.target.checked;
    $('gradientControls').style.display = e.target.checked ? '' : 'none';
    updateQrPreview();
  });

  $('gradientTypeSelect').addEventListener('change', (e) => {
    state.style.gradientType = e.target.value;
    updateQrPreview();
  });

  $('customCornerColorCheck').addEventListener('change', (e) => {
    state.style.customCornerColor = e.target.checked;
    $('cornerColorWrap').style.display = e.target.checked ? '' : 'none';
    updateQrPreview();
  });

  // Logo upload & sliders
  $('logoFileInput').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      state.logo.customDataUrl = String(reader.result);
      state.logo.customFileName = file.name;
      state.logo.badgeId = 'none';
      if (state.quality.ecc !== 'H') {
        state.quality.ecc = 'H';
        renderOptionControls();
      }
      updateLogoUploadUi();
      renderBadgeGallery();
      updateQrPreview();
      showToast('Logo aplicado com correção de erro Alta (H)');
    };
    reader.readAsDataURL(file);
  });

  $('btnRemoveLogo').addEventListener('click', () => {
    state.logo.customDataUrl = '';
    state.logo.customFileName = '';
    $('logoFileInput').value = '';
    updateLogoUploadUi();
    renderBadgeGallery();
    updateQrPreview();
  });

  $('logoSizeRange').addEventListener('input', (e) => {
    const pct = Number(e.target.value);
    state.logo.size = pct / 100;
    $('logoSizeVal').textContent = `${pct}%`;
    updateQrPreview();
  });

  $('logoMarginRange').addEventListener('input', (e) => {
    const px = Number(e.target.value);
    state.logo.margin = px;
    $('logoMarginVal').textContent = `${px} px`;
    updateQrPreview();
  });

  // Frame text & colors
  $('frameTitleInput').addEventListener('input', (e) => {
    state.frame.title = e.target.value;
    updateQrPreview();
  });
  $('frameSubtitleInput').addEventListener('input', (e) => {
    state.frame.subtitle = e.target.value;
    updateQrPreview();
  });
  bindColorPair('frameAccentPicker', 'frameAccentHex', (val) => {
    state.frame.accentColor = val;
    updateQrPreview();
  });
  bindColorPair('frameTextPicker', 'frameTextHex', (val) => {
    state.frame.textColor = val;
    updateQrPreview();
  });

  // Quality controls
  $('qrMarginRange').addEventListener('input', (e) => {
    const px = Number(e.target.value);
    state.quality.margin = px;
    $('qrMarginVal').textContent = `${px} px`;
    updateQrPreview();
  });
  $('exportSizeSelect').addEventListener('change', (e) => {
    state.quality.exportSize = Number(e.target.value);
  });

  // Export buttons
  $('btnDownloadPng').addEventListener('click', async () => {
    await downloadSinglePng(state);
    showToast('PNG em alta resolução baixado!');
  });
  $('btnDownloadSvg').addEventListener('click', async () => {
    await downloadSingleSvg(state);
    showToast('SVG vetorial baixado!');
  });
  $('btnDownloadPdf').addEventListener('click', async () => {
    await downloadSinglePdf(state);
    showToast('PDF pronto para impressão baixado!');
  });
  $('btnCopyPng').addEventListener('click', async () => {
    try {
      const blob = await renderStickerToPngBlob(state, 1024);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      showToast('QR Code copiado para a área de transferência!');
    } catch {
      showToast('Seu navegador bloqueou a cópia direta — use o botão Baixar PNG.');
    }
  });

  $('btnSaveToQueue').addEventListener('click', saveCurrentToQueue);

  // Print sheet modal triggers
  $('btnOpenPrintSheetTop').addEventListener('click', openPrintSheetModal);
  $('btnOpenPrintSheet').addEventListener('click', openPrintSheetModal);
  $('btnClosePrintModal').addEventListener('click', closePrintSheetModal);
  $('btnClosePrintModalFooter').addEventListener('click', closePrintSheetModal);
  $('printModal').addEventListener('click', (e) => {
    if (e.target === $('printModal')) closePrintSheetModal();
  });

  $('sheetModeGrid').querySelectorAll('.opt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode;
      if (mode === 'dual' && savedQueue.length < 2) {
        showToast('Salve pelo menos 2 QR Codes na fila (ex: Site + Wi-Fi) para usar o Cartão Duplo.');
        return;
      }
      sheetState.layoutMode = mode;
      sheetState.perPage = mode === 'dual' ? 3 : 6;
      syncPrintModalControls();
      renderA4LivePreview();
    });
  });

  $('dualHeaderInput').addEventListener('input', (e) => {
    sheetState.dualHeader = e.target.value;
    renderA4LivePreview();
  });
  $('dualLeftSelect').addEventListener('change', (e) => {
    sheetState.dualLeftId = e.target.value;
    renderA4LivePreview();
  });
  $('dualRightSelect').addEventListener('change', (e) => {
    sheetState.dualRightId = e.target.value;
    renderA4LivePreview();
  });
  $('perPageSelect').addEventListener('change', (e) => {
    sheetState.perPage = Number(e.target.value);
    renderA4LivePreview();
  });
  $('cutMarksCheck').addEventListener('change', (e) => {
    sheetState.showCutMarks = e.target.checked;
    renderA4LivePreview();
  });

  $('btnGenerateA4Pdf').addEventListener('click', async () => {
    const btn = $('btnGenerateA4Pdf');
    btn.disabled = true;
    try {
      await generateA4StickerPdf(savedQueue, sheetState);
      showToast('Folha A4 de adesivos gerada em PDF!');
    } finally {
      btn.disabled = false;
    }
  });
}

// Initialize app
function init() {
  mountStaticIcons();
  loadQueue();
  renderTypeSelector();
  renderContentForm();
  syncControlsFromState();
  renderQueue();
  bindEvents();
  updateQrPreview();
}

init();
