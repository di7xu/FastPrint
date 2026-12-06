import * as THREE from 'three';

function createHiResCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createMonitorScreenTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createHiResCanvas(1024, 640);

  ctx.fillStyle = '#0F131A';
  ctx.fillRect(0, 0, 1024, 640);

  // Header bar
  ctx.fillStyle = '#171C26';
  ctx.fillRect(0, 0, 1024, 86);
  ctx.fillStyle = '#0D6E6E';
  ctx.beginPath();
  ctx.roundRect(36, 20, 46, 46, 10);
  ctx.fill();

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '600 26px Inter, sans-serif';
  ctx.fillText('Print & Pickup', 98, 48);
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 16px Inter, sans-serif';
  ctx.fillText('Counter Queue  •  Shop Open', 98, 70);

  // Online pill
  ctx.fillStyle = '#0F3D38';
  ctx.beginPath();
  ctx.roundRect(816, 25, 172, 36, 18);
  ctx.fill();
  ctx.fillStyle = '#34D399';
  ctx.beginPath();
  ctx.arc(838, 43, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#D1FAE5';
  ctx.font = '600 16px Inter, sans-serif';
  ctx.fillText('SHOP OPEN', 854, 49);

  // Queue cards
  const rows = [
    { token: '#A-101', label: 'Lab_Notes_Final.pdf', meta: '12 pgs • Double • B&W • ₹24', badge: 'READY', bg: '#132A27', fg: '#34D399' },
    { token: '#A-102', label: 'Project_Synopsis.docx', meta: '18 pgs • Single • Color • ₹90', badge: 'PRINTING', bg: '#2B2113', fg: '#FBBF24' },
    { token: '#A-103', label: 'Hall_Ticket_Locked.pdf', meta: '2 pgs • Unlocked • ₹4', badge: 'QUEUED', bg: '#1B2436', fg: '#60A5FA' },
  ];

  rows.forEach((row, idx) => {
    const y = 122 + idx * 144;
    ctx.fillStyle = '#181E29';
    ctx.beginPath();
    ctx.roundRect(36, y, 640, 120, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 28px monospace';
    ctx.fillText(row.token, 60, y + 48);

    ctx.fillStyle = '#E2E8F0';
    ctx.font = '600 20px Inter, sans-serif';
    ctx.fillText(row.label, 194, y + 46);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '400 17px Inter, sans-serif';
    ctx.fillText(row.meta, 194, y + 84);

    ctx.fillStyle = row.bg;
    ctx.beginPath();
    ctx.roundRect(520, y + 36, 134, 42, 21);
    ctx.fill();
    ctx.fillStyle = row.fg;
    ctx.font = '700 15px Inter, sans-serif';
    ctx.fillText(row.badge, 548, y + 63);
  });

  // Right sidebar mini QR & Printer card
  ctx.fillStyle = '#181E29';
  ctx.beginPath();
  ctx.roundRect(706, 122, 282, 408, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.stroke();

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '600 20px Inter, sans-serif';
  ctx.fillText('Counter Printer', 732, 166);
  ctx.fillStyle = '#34D399';
  ctx.font = '500 16px Inter, sans-serif';
  ctx.fillText('Printer Connected', 732, 194);

  // Mini QR box
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(756, 224, 182, 182, 12);
  ctx.fill();
  drawDeterministicQr(ctx, 774, 242, 146, '#141518');

  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 15px monospace';
  ctx.fillText('v0.1.0 • Auto Update Ready', 744, 444);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function createQrStandeeTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createHiResCanvas(512, 680);

  ctx.fillStyle = '#F9F7F1';
  ctx.fillRect(0, 0, 512, 680);

  ctx.fillStyle = '#0D6E6E';
  ctx.fillRect(0, 0, 512, 112);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 32px Inter, sans-serif';
  ctx.fillText('SCAN TO PRINT', 112, 56);
  ctx.font = '500 18px Inter, sans-serif';
  ctx.fillStyle = '#CCFBF1';
  ctx.fillText('Upload PDF or Word • Zero App Needed', 78, 88);

  // QR Container
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(66, 152, 380, 380, 24);
  ctx.fill();
  ctx.strokeStyle = '#E2DDD1';
  ctx.lineWidth = 4;
  ctx.stroke();

  drawDeterministicQr(ctx, 96, 182, 320, '#141518');

  ctx.fillStyle = '#141518';
  ctx.font = '700 24px Inter, sans-serif';
  ctx.fillText('Print & Pickup Counter', 108, 586);
  ctx.fillStyle = '#64748B';
  ctx.font = '500 18px monospace';
  ctx.fillText('Instant Token • Safe Delete', 102, 622);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function createPhoneScreenTexture(unlocked: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = createHiResCanvas(440, 860);
  ctx.fillStyle = '#F6F4EE';
  ctx.fillRect(0, 0, 440, 860);

  ctx.fillStyle = '#0D6E6E';
  ctx.fillRect(0, 0, 440, 128);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 26px Inter, sans-serif';
  ctx.fillText('Quick Upload', 34, 64);
  ctx.fillStyle = '#CCFBF1';
  ctx.font = '500 16px Inter, sans-serif';
  ctx.fillText('Counter QR Session', 34, 96);

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(28, 160, 384, 240, 20);
  ctx.fill();
  ctx.strokeStyle = '#E5E0D5';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#141518';
  ctx.font = '700 22px Inter, sans-serif';
  ctx.fillText('Exam_Admit_Card.pdf', 52, 224);
  ctx.fillStyle = unlocked ? '#0D6E6E' : '#C26A18';
  ctx.font = '600 18px Inter, sans-serif';
  ctx.fillText(unlocked ? 'Unlocked on Phone • 4 Pages' : 'Password Protected PDF', 52, 268);

  // Page preview bars
  ctx.fillStyle = '#E8E4DA';
  ctx.fillRect(52, 304, 150, 62);
  ctx.fillRect(220, 304, 150, 62);

  // Submit button
  ctx.fillStyle = '#0D6E6E';
  ctx.beginPath();
  ctx.roundRect(28, 710, 384, 78, 18);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 22px Inter, sans-serif';
  ctx.fillText('Send to Printer Queue', 92, 758);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function createSheetTexture(options: {
  colorMode: 'bw' | 'color';
  pagesPerSheet: 1 | 2;
  sideLabel: 'FRONT PAGE' | 'BACK PAGE (DUPLEX)';
}): THREE.CanvasTexture {
  const [canvas, ctx] = createHiResCanvas(512, 724);
  const { colorMode, pagesPerSheet, sideLabel } = options;

  ctx.fillStyle = '#FCFBF8';
  ctx.fillRect(0, 0, 512, 724);

  // Header strip
  ctx.fillStyle = colorMode === 'color' ? '#0D6E6E' : '#1F2329';
  ctx.fillRect(36, 36, 440, 48);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 18px monospace';
  ctx.fillText(sideLabel, 54, 66);

  const drawPagePanel = (x: number, y: number, w: number, h: number, idx: number) => {
    ctx.strokeStyle = '#D4CFC3';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);

    // Mini chart block
    const chartColors =
      colorMode === 'color'
        ? ['#0D6E6E', '#C26A18', '#1D4ED8', '#059669']
        : ['#1F2329', '#4B5563', '#6B7280', '#9CA3AF'];

    chartColors.forEach((col, i) => {
      const barH = (h * 0.25) * ((i + 1) / 4);
      ctx.fillStyle = col;
      ctx.fillRect(x + 24 + i * (w / 6), y + h * 0.44 - barH, w / 9, barH);
    });

    // Text lines
    ctx.fillStyle = '#374151';
    for (let line = 0; line < 5; line++) {
      const lw = line === 4 ? w * 0.52 : w * 0.78;
      ctx.fillRect(x + 24, y + h * 0.56 + line * (h * 0.075), lw, Math.max(6, h * 0.02));
    }

    ctx.fillStyle = '#6B7280';
    ctx.font = '600 14px monospace';
    ctx.fillText(`PAGE ${idx}`, x + 24, y + h - 18);
  };

  if (pagesPerSheet === 1) {
    drawPagePanel(36, 108, 440, 574, sideLabel.startsWith('BACK') ? 2 : 1);
  } else {
    drawPagePanel(36, 108, 440, 274, sideLabel.startsWith('BACK') ? 3 : 1);
    drawPagePanel(36, 408, 440, 274, sideLabel.startsWith('BACK') ? 4 : 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function drawDeterministicQr(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string
) {
  const cells = 15;
  const cell = size / cells;
  ctx.fillStyle = color;

  const drawFinder = (cx: number, cy: number) => {
    ctx.fillRect(x + cx * cell, y + cy * cell, 5 * cell, 5 * cell);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(x + (cx + 1) * cell, y + (cy + 1) * cell, 3 * cell, 3 * cell);
    ctx.fillStyle = color;
    ctx.fillRect(x + (cx + 2) * cell, y + (cy + 2) * cell, cell, cell);
  };

  drawFinder(0, 0);
  drawFinder(cells - 5, 0);
  drawFinder(0, cells - 5);

  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const inFinder =
        (r < 6 && c < 6) ||
        (r < 6 && c >= cells - 6) ||
        (r >= cells - 6 && c < 6);
      if (inFinder) continue;
      if ((r * 7 + c * 11 + r * c) % 3 === 0) {
        ctx.fillRect(x + c * cell, y + r * cell, cell * 0.92, cell * 0.92);
      }
    }
  }
}
