import QRCodeStyling from 'qr-code-styling';
import { jsPDF } from 'jspdf';
import { buildBadgeDataUri } from './icons.js';
import { buildQrPayload, getSuggestedFilename } from './qrPayload.js';

/**
 * Builds the qr-code-styling configuration object from our editor state.
 */
export function buildQrStylingOptions(state, size = 320, type = 'svg') {
  const payload = buildQrPayload(state.type, state.data);
  const bg = state.style.bgTransparent ? 'transparent' : state.style.bgColor;

  const dotsOptions = {
    type: state.style.dotType,
  };

  if (state.style.useGradient) {
    dotsOptions.gradient = {
      type: state.style.gradientType,
      rotation: (Number(state.style.gradientRotation) || 0) * (Math.PI / 180),
      colorStops: [
        { offset: 0, color: state.style.fgColor },
        { offset: 1, color: state.style.fgColor2 },
      ],
    };
  } else {
    dotsOptions.color = state.style.fgColor;
  }

  const cornerColor = state.style.customCornerColor
    ? state.style.cornerColor
    : state.style.fgColor;

  let image = undefined;
  if (state.logo.customDataUrl) {
    image = state.logo.customDataUrl;
  } else if (state.logo.badgeId && state.logo.badgeId !== 'none') {
    image = buildBadgeDataUri(state.logo.badgeId, state.style.fgColor, bg);
  }

  return {
    width: size,
    height: size,
    type,
    data: payload,
    margin: Math.round((state.quality.margin / 320) * size),
    qrOptions: {
      errorCorrectionLevel: state.quality.ecc,
    },
    dotsOptions,
    cornersSquareOptions: {
      type: state.style.cornerSquareType,
      color: cornerColor,
    },
    cornersDotOptions: {
      type: state.style.cornerDotType,
      color: cornerColor,
    },
    backgroundOptions: {
      color: bg,
    },
    image,
    imageOptions: {
      crossOrigin: 'anonymous',
      hideBackgroundDots: true,
      imageSize: state.logo.size,
      margin: Math.round((state.logo.margin / 320) * size),
    },
  };
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fitText(ctx, text, maxWidth, baseSize, weight = '700') {
  let size = baseSize;
  const family = '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  while (size > baseSize * 0.55) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  return size;
}

/**
 * Renders the full QR (including optional print sticker frame) onto an offscreen Canvas.
 */
export async function renderStickerCanvas(state, targetQrSize = 1024) {
  const qr = new QRCodeStyling(buildQrStylingOptions(state, targetQrSize, 'canvas'));
  const rawBlob = await qr.getRawData('png');
  const qrUrl = URL.createObjectURL(rawBlob);

  try {
    const qrImg = await loadImage(qrUrl);

    if (!state.frame.enabled || state.frame.style === 'none') {
      const canvas = document.createElement('canvas');
      canvas.width = targetQrSize;
      canvas.height = targetQrSize;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(qrImg, 0, 0, targetQrSize, targetQrSize);
      return canvas;
    }

    const scale = targetQrSize / 500;
    const pad = Math.round(36 * scale);
    const title = (state.frame.title || '').trim();
    const subtitle = (state.frame.subtitle || '').trim();
    const style = state.frame.style;

    let topSpace = pad;
    let bottomSpace = pad;

    if (style === 'banner-bottom') {
      bottomSpace = Math.round(112 * scale);
    } else if (style === 'card-full') {
      topSpace = Math.round(92 * scale);
      bottomSpace = Math.round(84 * scale);
    } else if (style === 'card-minimal') {
      topSpace = Math.round(36 * scale);
      bottomSpace = Math.round(98 * scale);
    }

    const width = targetQrSize + pad * 2;
    const height = targetQrSize + topSpace + bottomSpace;
    const radius = Math.round(36 * scale);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    const cardBg = state.frame.cardBg || '#FFFFFF';
    const accentColor = state.frame.accentColor || '#18181B';
    const textColor = state.frame.textColor || '#FFFFFF';

    // Outer card background + subtle crisp border
    drawRoundedRect(ctx, 0, 0, width, height, radius);
    ctx.fillStyle = cardBg;
    ctx.fill();

    ctx.lineWidth = Math.max(2, Math.round(4 * scale));
    ctx.strokeStyle = style === 'card-minimal' ? accentColor : 'rgba(24, 24, 27, 0.12)';
    ctx.stroke();

    if (style === 'banner-bottom') {
      // QR at top
      ctx.drawImage(qrImg, pad, pad, targetQrSize, targetQrSize);

      // Solid rounded pill banner at bottom
      const bannerX = pad;
      const bannerY = pad + targetQrSize + Math.round(14 * scale);
      const bannerW = targetQrSize;
      const bannerH = bottomSpace - Math.round(34 * scale);

      drawRoundedRect(ctx, bannerX, bannerY, bannerW, bannerH, Math.round(18 * scale));
      ctx.fillStyle = accentColor;
      ctx.fill();

      ctx.fillStyle = textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = title || 'ESCANEIE AQUI';
      fitText(ctx, label, bannerW - Math.round(36 * scale), Math.round(34 * scale), '800');
      ctx.fillText(label, width / 2, bannerY + bannerH / 2 + Math.round(2 * scale));
    } else if (style === 'card-full') {
      // Top solid header bar clipped inside card
      ctx.save();
      drawRoundedRect(ctx, 0, 0, width, height, radius);
      ctx.clip();
      ctx.fillStyle = accentColor;
      ctx.fillRect(0, 0, width, topSpace);
      ctx.restore();

      // Header title
      ctx.fillStyle = textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const headerLabel = title || 'NOSSA IGREJA';
      fitText(ctx, headerLabel, width - pad * 2, Math.round(36 * scale), '800');
      ctx.fillText(headerLabel, width / 2, topSpace / 2 + Math.round(2 * scale));

      // QR in center
      ctx.drawImage(qrImg, pad, topSpace + Math.round(10 * scale), targetQrSize, targetQrSize);

      // Bottom subtitle
      const subLabel = subtitle || 'Aponte a câmera do celular';
      ctx.fillStyle = '#3F3F46';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      fitText(ctx, subLabel, width - pad * 2, Math.round(24 * scale), '600');
      ctx.fillText(subLabel, width / 2, topSpace + targetQrSize + (bottomSpace + Math.round(10 * scale)) / 2);
    } else if (style === 'card-minimal') {
      // Clean bordered card with bold title + subtle subtitle below
      ctx.drawImage(qrImg, pad, topSpace, targetQrSize, targetQrSize);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const mainText = title || 'ESCANEIE AQUI';
      ctx.fillStyle = accentColor;
      fitText(ctx, mainText, width - pad * 2, Math.round(30 * scale), '800');
      ctx.fillText(mainText, width / 2, topSpace + targetQrSize + Math.round(32 * scale));

      if (subtitle) {
        ctx.fillStyle = '#52525B';
        fitText(ctx, subtitle, width - pad * 2, Math.round(20 * scale), '500');
        ctx.fillText(subtitle, width / 2, topSpace + targetQrSize + Math.round(68 * scale));
      }
    }

    return canvas;
  } finally {
    URL.revokeObjectURL(qrUrl);
  }
}

export async function renderStickerToDataUrl(state, targetQrSize = 800) {
  const canvas = await renderStickerCanvas(state, targetQrSize);
  return canvas.toDataURL('image/png');
}

export async function renderStickerToPngBlob(state, targetQrSize) {
  const size = targetQrSize || Number(state.quality.exportSize) || 1024;
  const canvas = await renderStickerCanvas(state, size);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates a pure vector SVG (including optional frame) for print shops.
 */
export async function renderStickerToSvgBlob(state) {
  const qrSize = 500;
  const qr = new QRCodeStyling(buildQrStylingOptions(state, qrSize, 'svg'));
  const rawBlob = await qr.getRawData('svg');
  const rawSvgText = await rawBlob.text();

  if (!state.frame.enabled || state.frame.style === 'none') {
    return new Blob([rawSvgText], { type: 'image/svg+xml;charset=utf-8' });
  }

  // Extract inner content of the generated QR SVG so we can nest it cleanly
  const innerMatch = rawSvgText.match(/<svg[^>]*>([\s\S]*?)<\/svg>/i);
  const qrInner = innerMatch ? innerMatch[1] : rawSvgText;

  const pad = 36;
  const style = state.frame.style;
  const title = escapeXml((state.frame.title || '').trim());
  const subtitle = escapeXml((state.frame.subtitle || '').trim());
  const cardBg = state.frame.cardBg || '#FFFFFF';
  const accentColor = state.frame.accentColor || '#18181B';
  const textColor = state.frame.textColor || '#FFFFFF';

  let topSpace = pad;
  let bottomSpace = pad;
  if (style === 'banner-bottom') bottomSpace = 112;
  else if (style === 'card-full') {
    topSpace = 92;
    bottomSpace = 84;
  } else if (style === 'card-minimal') {
    topSpace = 36;
    bottomSpace = 98;
  }

  const width = qrSize + pad * 2;
  const height = qrSize + topSpace + bottomSpace;
  const fontStack = 'Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';

  let frameElements = '';
  let qrY = pad;

  if (style === 'banner-bottom') {
    const bannerY = pad + qrSize + 14;
    const bannerH = bottomSpace - 34;
    frameElements = `
      <rect x="${pad}" y="${bannerY}" width="${qrSize}" height="${bannerH}" rx="18" fill="${accentColor}"/>
      <text x="${width / 2}" y="${bannerY + bannerH / 2 + 10}" text-anchor="middle" fill="${textColor}" font-family="${fontStack}" font-size="30" font-weight="800">${title || 'ESCANEIE AQUI'}</text>
    `;
  } else if (style === 'card-full') {
    qrY = topSpace + 10;
    frameElements = `
      <clipPath id="cardClip"><rect x="0" y="0" width="${width}" height="${height}" rx="36"/></clipPath>
      <rect x="0" y="0" width="${width}" height="${topSpace}" fill="${accentColor}" clip-path="url(#cardClip)"/>
      <text x="${width / 2}" y="${topSpace / 2 + 11}" text-anchor="middle" fill="${textColor}" font-family="${fontStack}" font-size="32" font-weight="800">${title || 'NOSSA IGREJA'}</text>
      <text x="${width / 2}" y="${topSpace + qrSize + (bottomSpace + 10) / 2 + 7}" text-anchor="middle" fill="#3F3F46" font-family="${fontStack}" font-size="22" font-weight="600">${subtitle || 'Aponte a câmera do celular'}</text>
    `;
  } else if (style === 'card-minimal') {
    qrY = topSpace;
    frameElements = `
      <text x="${width / 2}" y="${topSpace + qrSize + 40}" text-anchor="middle" fill="${accentColor}" font-family="${fontStack}" font-size="28" font-weight="800">${title || 'ESCANEIE AQUI'}</text>
      ${subtitle ? `<text x="${width / 2}" y="${topSpace + qrSize + 74}" text-anchor="middle" fill="#52525B" font-family="${fontStack}" font-size="19" font-weight="500">${subtitle}</text>` : ''}
    `;
  }

  const borderColor = style === 'card-minimal' ? accentColor : 'rgba(24,24,27,0.12)';
  const composedSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <rect x="2" y="2" width="${width - 4}" height="${height - 4}" rx="36" fill="${cardBg}" stroke="${borderColor}" stroke-width="4"/>
  <g transform="translate(${pad}, ${qrY})">
    ${qrInner}
  </g>
  ${frameElements}
</svg>`;

  return new Blob([composedSvg], { type: 'image/svg+xml;charset=utf-8' });
}

export function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadSinglePng(state) {
  const blob = await renderStickerToPngBlob(state);
  triggerDownload(blob, `${getSuggestedFilename(state)}.png`);
}

export async function downloadSingleSvg(state) {
  const blob = await renderStickerToSvgBlob(state);
  triggerDownload(blob, `${getSuggestedFilename(state)}.svg`);
}

export async function downloadSinglePdf(state) {
  const canvas = await renderStickerCanvas(state, 1200);
  const dataUrl = canvas.toDataURL('image/png');
  const ratio = canvas.height / canvas.width;

  // Create a crisp print-ready PDF centered on A5/sticker dimensions (120mm wide)
  const cardWidthMm = 100;
  const cardHeightMm = cardWidthMm * ratio;
  const marginMm = 15;
  const pageW = cardWidthMm + marginMm * 2;
  const pageH = cardHeightMm + marginMm * 2;

  const pdf = new jsPDF({
    orientation: pageH >= pageW ? 'portrait' : 'landscape',
    unit: 'mm',
    format: [pageW, pageH],
  });

  pdf.addImage(dataUrl, 'PNG', marginMm, marginMm, cardWidthMm, cardHeightMm, undefined, 'FAST');
  pdf.save(`${getSuggestedFilename(state)}.pdf`);
}
