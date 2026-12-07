import { jsPDF } from 'jspdf';
import { renderStickerCanvas } from './qrRenderer.js';

/**
 * Generates an A4 (210mm x 297mm) printable PDF sticker sheet.
 * Supports:
 *  - 'grid': Individual stickers arranged in 2, 4, 6, 9, or 12 per page
 *  - 'dual': Pew cards with 2 QR codes side-by-side (e.g., Site + Wi-Fi) repeated 2, 4, or 6 per page
 */
export async function generateA4StickerPdf(items, options) {
  const {
    layoutMode = 'grid', // 'grid' | 'dual'
    perPage = 6,
    showCutMarks = true,
    dualHeader = 'BEM-VINDO À NOSSA IGREJA',
    dualLeftId = null,
    dualRightId = null,
  } = options;

  if (!items || items.length === 0) return;

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const pageH = 297;
  const marginX = 12;
  const marginY = 12;
  const usableW = pageW - marginX * 2;
  const usableH = pageH - marginY * 2;

  if (layoutMode === 'dual' && items.length >= 2) {
    const leftItem = items.find((i) => i.id === dualLeftId) || items[0];
    const rightItem = items.find((i) => i.id === dualRightId) || items[1];

    const [leftCanvas, rightCanvas] = await Promise.all([
      renderStickerCanvas(leftItem.state, 900),
      renderStickerCanvas(rightItem.state, 900),
    ]);

    const leftImg = leftCanvas.toDataURL('image/png');
    const rightImg = rightCanvas.toDataURL('image/png');
    const leftRatio = leftCanvas.height / leftCanvas.width;
    const rightRatio = rightCanvas.height / rightCanvas.width;

    const rows = perPage === 2 ? 2 : perPage === 4 ? 4 : 3;
    const gapY = 8;
    const cardW = usableW;
    const cardH = (usableH - gapY * (rows - 1)) / rows;

    for (let r = 0; r < rows; r++) {
      const x = marginX;
      const y = marginY + r * (cardH + gapY);

      // Card outline / cut guide
      pdf.setDrawColor(showCutMarks ? 185 : 225);
      pdf.setLineWidth(0.3);
      if (showCutMarks) pdf.setLineDashPattern([2.5, 2.5], 0);
      pdf.roundedRect(x, y, cardW, cardH, 4, 4, 'S');
      pdf.setLineDashPattern([], 0);

      // Optional shared header at top of dual pew card
      let contentTop = y + 5;
      if (dualHeader.trim()) {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(rows >= 4 ? 10 : 12);
        pdf.setTextColor(24, 24, 27);
        pdf.text(dualHeader.trim().toUpperCase(), x + cardW / 2, y + 8.5, { align: 'center' });
        pdf.setDrawColor(230);
        pdf.setLineWidth(0.25);
        pdf.line(x + 10, y + 11.5, x + cardW - 10, y + 11.5);
        contentTop = y + 14;
      }

      const availH = y + cardH - contentTop - 4;
      const halfW = (cardW - 18) / 2;

      // Left QR fit
      let lW = halfW;
      let lH = lW * leftRatio;
      if (lH > availH) {
        lH = availH;
        lW = lH / leftRatio;
      }
      const lX = x + 6 + (halfW - lW) / 2;
      const lY = contentTop + (availH - lH) / 2;
      pdf.addImage(leftImg, 'PNG', lX, lY, lW, lH, undefined, 'FAST');

      // Subtle vertical divider between Site and Wi-Fi
      pdf.setDrawColor(235);
      pdf.setLineWidth(0.25);
      pdf.line(x + cardW / 2, contentTop + 2, x + cardW / 2, y + cardH - 5);

      // Right QR fit
      let rW = halfW;
      let rH = rW * rightRatio;
      if (rH > availH) {
        rH = availH;
        rW = rH / rightRatio;
      }
      const rX = x + cardW / 2 + 3 + (halfW - rW) / 2;
      const rY = contentTop + (availH - rH) / 2;
      pdf.addImage(rightImg, 'PNG', rX, rY, rW, rH, undefined, 'FAST');
    }

    pdf.save('folha-a4-adesivos-duplos-igreja.pdf');
    return;
  }

  // Standard individual sticker grid
  const gridMap = {
    2: { cols: 1, rows: 2 },
    4: { cols: 2, rows: 2 },
    6: { cols: 2, rows: 3 },
    9: { cols: 3, rows: 3 },
    12: { cols: 3, rows: 4 },
  };
  const { cols, rows } = gridMap[perPage] || gridMap[6];
  const gap = 6;
  const cellW = (usableW - gap * (cols - 1)) / cols;
  const cellH = (usableH - gap * (rows - 1)) / rows;

  // Render each unique item once for speed
  const renderedCache = new Map();
  for (const item of items) {
    const canvas = await renderStickerCanvas(item.state, 900);
    renderedCache.set(item.id, {
      dataUrl: canvas.toDataURL('image/png'),
      ratio: canvas.height / canvas.width,
    });
  }

  const totalCells = cols * rows;
  for (let i = 0; i < totalCells; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cellX = marginX + col * (cellW + gap);
    const cellY = marginY + row * (cellH + gap);

    const item = items[i % items.length];
    const rendered = renderedCache.get(item.id);

    if (showCutMarks) {
      pdf.setDrawColor(195);
      pdf.setLineWidth(0.25);
      pdf.setLineDashPattern([2, 2], 0);
      pdf.roundedRect(cellX, cellY, cellW, cellH, 3, 3, 'S');
      pdf.setLineDashPattern([], 0);
    }

    const innerPad = 3.5;
    const maxW = cellW - innerPad * 2;
    const maxH = cellH - innerPad * 2;

    let imgW = maxW;
    let imgH = imgW * rendered.ratio;
    if (imgH > maxH) {
      imgH = maxH;
      imgW = imgH / rendered.ratio;
    }

    const drawX = cellX + (cellW - imgW) / 2;
    const drawY = cellY + (cellH - imgH) / 2;
    pdf.addImage(rendered.dataUrl, 'PNG', drawX, drawY, imgW, imgH, undefined, 'FAST');
  }

  pdf.save(`folha-a4-qrcodes-${perPage}-por-folha.pdf`);
}
