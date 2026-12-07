/**
 * QR payload builders (RFC / ZXing compliant) and WCAG scannability diagnostics.
 */

function escapeWifiField(value) {
  return String(value || '').replace(/([\\;,:"])/g, '\\$1');
}

export function buildQrPayload(type, data) {
  switch (type) {
    case 'url': {
      const raw = (data.url || '').trim();
      if (!raw) return 'https://minhaigreja.com.br';
      if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) return raw;
      return `https://${raw}`;
    }

    case 'wifi': {
      const ssid = escapeWifiField((data.wifiSsid || '').trim() || 'Igreja_WiFi');
      const auth = data.wifiSecurity || 'WPA';
      const pass = auth === 'nopass' ? '' : escapeWifiField(data.wifiPassword || '');
      const hidden = data.wifiHidden ? 'true' : 'false';
      return `WIFI:T:${auth};S:${ssid};P:${pass};H:${hidden};;`;
    }

    case 'whatsapp': {
      const digits = String(data.waPhone || '').replace(/\D/g, '');
      const phone = digits ? (digits.startsWith('55') || digits.length > 11 ? digits : `55${digits}`) : '5511999999999';
      const msg = (data.waMessage || '').trim();
      return msg
        ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`
        : `https://wa.me/${phone}`;
    }

    case 'email': {
      const to = (data.emailTo || '').trim() || 'contato@minhaigreja.com.br';
      const params = new URLSearchParams();
      if (data.emailSubject?.trim()) params.set('subject', data.emailSubject.trim());
      if (data.emailBody?.trim()) params.set('body', data.emailBody.trim());
      const qs = params.toString();
      return qs ? `mailto:${to}?${qs}` : `mailto:${to}`;
    }

    case 'vcard': {
      const name = (data.vcardName || '').trim() || 'Secretaria da Igreja';
      const org = (data.vcardOrg || '').trim();
      const phone = (data.vcardPhone || '').trim();
      const email = (data.vcardEmail || '').trim();
      const site = (data.vcardUrl || '').trim();
      const lines = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `FN:${name}`,
        `N:;${name};;;`,
      ];
      if (org) lines.push(`ORG:${org}`);
      if (phone) lines.push(`TEL;TYPE=CELL:${phone}`);
      if (email) lines.push(`EMAIL:${email}`);
      if (site) lines.push(`URL:${/^https?:\/\//i.test(site) ? site : `https://${site}`}`);
      lines.push('END:VCARD');
      return lines.join('\n');
    }

    case 'text':
    default:
      return (data.text || '').trim() || 'Bem-vindo à nossa igreja!';
  }
}

export function getSuggestedFilename(state) {
  const slug = (str) =>
    String(str || 'qrcode')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'qrcode';

  if (state.frame.enabled && state.frame.title.trim()) {
    return `qr-${slug(state.frame.title)}`;
  }
  if (state.type === 'wifi') {
    return `qr-wifi-${slug(state.data.wifiSsid || 'rede')}`;
  }
  if (state.type === 'url') {
    const clean = (state.data.url || 'site').replace(/^https?:\/\//i, '').split('/')[0];
    return `qr-site-${slug(clean)}`;
  }
  return `qr-${state.type}`;
}

function hexToRgb(hex) {
  const clean = String(hex || '#000000').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function relativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const [rs, gs, bs] = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

export function getContrastRatio(hex1, hex2) {
  const l1 = relativeLuminance(hex1);
  const l2 = relativeLuminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Evaluates how reliably cameras will scan the QR code once printed.
 */
export function evaluateScannability(state) {
  const bgHex = state.style.bgTransparent ? '#FFFFFF' : state.style.bgColor;
  const primaryContrast = getContrastRatio(state.style.fgColor, bgHex);
  const secondaryContrast = state.style.useGradient
    ? getContrastRatio(state.style.fgColor2, bgHex)
    : primaryContrast;
  const minContrast = Math.min(primaryContrast, secondaryContrast);

  const hasLogo = Boolean(state.logo.customDataUrl || (state.logo.badgeId && state.logo.badgeId !== 'none'));
  const warnings = [];

  // Inverted QR check (foreground lighter than background)
  const fgLum = relativeLuminance(state.style.fgColor);
  const bgLum = relativeLuminance(bgHex);
  if (fgLum > bgLum) {
    warnings.push('Módulos mais claros que o fundo podem falhar em câmeras antigas.');
  }

  if (minContrast < 3.0) {
    warnings.push('Contraste muito baixo — aumente a diferença entre módulos e fundo.');
  } else if (minContrast < 4.5) {
    warnings.push('Contraste moderado — para adesivos em locais com pouca luz, prefira cores mais escuras.');
  }

  if (hasLogo && (state.quality.ecc === 'L' || state.quality.ecc === 'M')) {
    warnings.push('Com logo no centro, recomendamos Correção de Erro "Alta (H)" para leitura garantida.');
  }

  if (hasLogo && state.logo.size > 0.42) {
    warnings.push('Logo muito grande pode cobrir dados demais. Mantenha abaixo de 40%.');
  }

  let level = 'excellent';
  let label = 'Excelente para impressão';
  if (minContrast < 3.0 || (fgLum > bgLum && minContrast < 4.5)) {
    level = 'danger';
    label = 'Risco de falha na leitura';
  } else if (warnings.length > 0 || minContrast < 7.0) {
    level = 'warning';
    label = 'Boa leitura (ver dicas)';
  }

  return {
    ratio: minContrast,
    level,
    label,
    warnings,
  };
}
