import * as THREE from 'three';

export interface ProceduralTextureSet {
  carbonBump: THREE.CanvasTexture;
  brushedBump: THREE.CanvasTexture;
  tireBump: THREE.CanvasTexture;
  panelNormal: THREE.CanvasTexture;
  armorRoughness: THREE.CanvasTexture;
  tireNormal: THREE.CanvasTexture;
  hazardMap: THREE.CanvasTexture;
  cyberMap: THREE.CanvasTexture;
  workbenchMatMap: THREE.CanvasTexture;
  workbenchMatLightMap: THREE.CanvasTexture;
  arenaFloorMap: THREE.CanvasTexture;
  arenaFloorBump: THREE.CanvasTexture;
  arenaFloorRoughness: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  dustMoteMap: THREE.CanvasTexture;
  stadiumWallMap: THREE.CanvasTexture;
  dispose: () => void;
}

export interface JumbotronRenderOpts {
  modeLabel: string;
  p1Name: string;
  p2Name: string;
  accentCss: string;
  p1Hp?: number;
  p2Hp?: number;
  p1Score?: number;
  p2Score?: number;
  remainingSec?: number;
  suddenDeath?: boolean;
  bannerText?: string;
}

export function drawJumbotronCanvas(ctx: CanvasRenderingContext2D, opts: JumbotronRenderOpts): void {
  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, '#07140d');
  grad.addColorStop(0.5, '#0b1220');
  grad.addColorStop(1, '#1c0b0e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 160);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 0; x < 512; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 160);
    ctx.stroke();
  }

  const borderCss = opts.suddenDeath ? '#ef4444' : opts.accentCss;
  ctx.strokeStyle = borderCss;
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, 504, 152);

  ctx.fillStyle = borderCss;
  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'center';
  const topLine = opts.bannerText
    ? opts.bannerText
    : opts.suddenDeath
      ? `SUDDEN DEATH  •  ${opts.modeLabel.toUpperCase()}`
      : `DOOMBOT CHAMPIONSHIP  •  ${opts.modeLabel.toUpperCase()}`;
  ctx.fillText(topLine, 256, 26);

  const p1Hp = typeof opts.p1Hp === 'number' ? Math.max(0, Math.min(100, Math.round(opts.p1Hp))) : 100;
  const p2Hp = typeof opts.p2Hp === 'number' ? Math.max(0, Math.min(100, Math.round(opts.p2Hp))) : 100;

  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#a3e635';
  ctx.fillText(opts.p1Name.slice(0, 14).toUpperCase(), 22, 68);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#f87171';
  ctx.fillText(opts.p2Name.slice(0, 14).toUpperCase(), 490, 68);

  // Live HP bars
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(22, 80, 175, 12);
  ctx.fillRect(315, 80, 175, 12);
  ctx.fillStyle = '#a3e635';
  ctx.fillRect(22, 80, (175 * p1Hp) / 100, 12);
  ctx.fillStyle = '#f87171';
  const p2W = (175 * p2Hp) / 100;
  ctx.fillRect(315 + (175 - p2W), 80, p2W, 12);

  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#d9f99d';
  ctx.fillText(`${p1Hp}%  ${typeof opts.p1Score === 'number' ? `• ${opts.p1Score}` : ''}`, 22, 110);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fecaca';
  ctx.fillText(`${typeof opts.p2Score === 'number' ? `${opts.p2Score} • ` : ''}${p2Hp}%`, 490, 110);

  ctx.textAlign = 'center';
  ctx.fillStyle = opts.suddenDeath ? '#fca5a5' : '#fbbf24';
  ctx.font = 'bold 22px monospace';
  const centerLabel = typeof opts.remainingSec === 'number' ? `${Math.max(0, Math.ceil(opts.remainingSec))}s` : 'VS';
  ctx.fillText(centerLabel, 256, 88);

  for (let i = 0; i < 36; i++) {
    const bx = 26 + i * 13;
    const bh = 6 + ((i * 7 + p1Hp + p2Hp) % 14);
    ctx.fillStyle = i < 18 ? 'rgba(163,230,53,0.45)' : 'rgba(248,113,113,0.45)';
    ctx.fillRect(bx, 144 - bh, 8, bh);
  }

  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  for (let y = 0; y < 160; y += 4) {
    ctx.fillRect(0, y, 512, 1.5);
  }
}

export function createJumbotronTexture(opts: JumbotronRenderOpts): {
  texture: THREE.CanvasTexture;
  update: (next: JumbotronRenderOpts) => void;
} {
  const [canvas, ctx] = makeCanvas(512, 160);
  drawJumbotronCanvas(ctx, opts);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return {
    texture,
    update: (next: JumbotronRenderOpts) => {
      drawJumbotronCanvas(ctx, next);
      texture.needsUpdate = true;
    },
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createProceduralTextureSet(): ProceduralTextureSet {
  // 1. Carbon Fiber 2x2 Twill Bump/Roughness Texture
  const [cCanvas, cCtx] = makeCanvas(128, 128);
  cCtx.fillStyle = '#555';
  cCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) {
    for (let x = 0; x < 128; x += 8) {
      const diag = ((x + y) / 8) % 2 === 0;
      cCtx.fillStyle = diag ? '#9a9a9a' : '#2a2a2a';
      cCtx.fillRect(x, y, 7, 7);
      cCtx.fillStyle = diag ? '#666' : '#404040';
      cCtx.fillRect(x + 1, y + 1, 5, 5);
    }
  }
  const carbonBump = new THREE.CanvasTexture(cCanvas);
  carbonBump.wrapS = carbonBump.wrapT = THREE.RepeatWrapping;
  carbonBump.repeat.set(6, 6);

  // 2. Brushed Titanium Anisotropic Grain
  const [bCanvas, bCtx] = makeCanvas(256, 256);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const v = 105 + Math.floor(Math.random() * 50);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect(0, y, 256, 1);
  }
  const brushedBump = new THREE.CanvasTexture(bCanvas);
  brushedBump.wrapS = brushedBump.wrapT = THREE.RepeatWrapping;
  brushedBump.repeat.set(2, 4);

  // 3. Molded Rubber Tire Tread Bump
  const [tCanvas, tCtx] = makeCanvas(128, 128);
  tCtx.fillStyle = '#333';
  tCtx.fillRect(0, 0, 128, 128);
  tCtx.fillStyle = '#ccc';
  for (let y = 0; y < 128; y += 16) {
    tCtx.fillRect(6, y + 2, 50, 10);
    tCtx.fillRect(72, y + 8, 50, 10);
  }
  const tireBump = new THREE.CanvasTexture(tCanvas);
  tireBump.wrapS = tireBump.wrapT = THREE.RepeatWrapping;
  tireBump.repeat.set(1, 6);

  // 3b. 512x512 Machined Armor Panel Seam & Rivet Normal Map (Tangent-Space)
  const [pnCanvas, pnCtx] = makeCanvas(512, 512);
  pnCtx.fillStyle = 'rgb(128, 128, 255)';
  pnCtx.fillRect(0, 0, 512, 512);
  // Subtle micro-grain normal noise
  for (let i = 0; i < 4500; i++) {
    const nx = 124 + Math.floor(Math.random() * 9);
    const ny = 124 + Math.floor(Math.random() * 9);
    pnCtx.fillStyle = `rgb(${nx},${ny},255)`;
    pnCtx.fillRect(Math.random() * 512, Math.random() * 512, 4, 1);
  }
  const drawPanelGrooveRect = (x: number, y: number, w: number, h: number) => {
    // Top & Left beveled edge highlight
    pnCtx.fillStyle = 'rgb(128, 178, 240)';
    pnCtx.fillRect(x, y, w, 3);
    pnCtx.fillStyle = 'rgb(178, 128, 240)';
    pnCtx.fillRect(x, y, 3, h);
    // Bottom & Right shadow bevel
    pnCtx.fillStyle = 'rgb(128, 78, 240)';
    pnCtx.fillRect(x, y + h - 3, w, 3);
    pnCtx.fillStyle = 'rgb(78, 128, 240)';
    pnCtx.fillRect(x + w - 3, y, 3, h);
    // Dark recessed center seam
    pnCtx.strokeStyle = 'rgb(128, 128, 195)';
    pnCtx.lineWidth = 1.5;
    pnCtx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
  };
  drawPanelGrooveRect(12, 12, 232, 232);
  drawPanelGrooveRect(268, 12, 232, 232);
  drawPanelGrooveRect(12, 268, 232, 232);
  drawPanelGrooveRect(268, 268, 232, 232);
  // Louvred cooling slots in upper-right panel
  for (let slot = 0; slot < 6; slot++) {
    const sy = 56 + slot * 26;
    pnCtx.fillStyle = 'rgb(128, 70, 220)';
    pnCtx.fillRect(306, sy, 156, 7);
    pnCtx.fillStyle = 'rgb(128, 190, 240)';
    pnCtx.fillRect(306, sy + 7, 156, 4);
  }
  // Countersunk panel bolts at sub-panel corners
  const rivetCenters = [
    [28, 28], [228, 28], [28, 228], [228, 228],
    [284, 28], [484, 28], [284, 228], [484, 228],
    [28, 284], [228, 284], [28, 484], [228, 484],
    [284, 284], [484, 284], [284, 484], [484, 484],
  ];
  for (const [rx, ry] of rivetCenters) {
    pnCtx.fillStyle = 'rgb(128, 185, 240)';
    pnCtx.beginPath();
    pnCtx.arc(rx, ry - 1.5, 4.5, 0, Math.PI * 2);
    pnCtx.fill();
    pnCtx.fillStyle = 'rgb(128, 72, 225)';
    pnCtx.beginPath();
    pnCtx.arc(rx, ry + 1.5, 4.5, 0, Math.PI * 2);
    pnCtx.fill();
    pnCtx.fillStyle = 'rgb(128, 128, 255)';
    pnCtx.beginPath();
    pnCtx.arc(rx, ry, 2.5, 0, Math.PI * 2);
    pnCtx.fill();
  }
  const panelNormal = new THREE.CanvasTexture(pnCanvas);
  panelNormal.wrapS = panelNormal.wrapT = THREE.RepeatWrapping;
  panelNormal.repeat.set(1.5, 1.5);

  // 3c. 512x512 Brushed Armor Roughness Map (scuffed gloss edges + matte recessed panel seams)
  const [arArmorCanvas, arArmorCtx] = makeCanvas(512, 512);
  arArmorCtx.fillStyle = '#787878';
  arArmorCtx.fillRect(0, 0, 512, 512);
  // Edge wear shiny highlights (lower roughness) along panel boundaries
  arArmorCtx.strokeStyle = '#383838';
  arArmorCtx.lineWidth = 6;
  arArmorCtx.strokeRect(14, 14, 228, 228);
  arArmorCtx.strokeRect(270, 14, 228, 228);
  arArmorCtx.strokeRect(14, 270, 228, 228);
  arArmorCtx.strokeRect(270, 270, 228, 228);
  // Soot & seam matte lines
  arArmorCtx.strokeStyle = '#d4d4d4';
  arArmorCtx.lineWidth = 3;
  arArmorCtx.strokeRect(12, 12, 232, 232);
  arArmorCtx.strokeRect(268, 12, 232, 232);
  arArmorCtx.strokeRect(12, 268, 232, 232);
  arArmorCtx.strokeRect(268, 268, 232, 232);
  // Micro combat scratches across surface
  for (let s = 0; s < 120; s++) {
    const sx = Math.random() * 512;
    const sy = Math.random() * 512;
    const len = 8 + Math.random() * 28;
    arArmorCtx.strokeStyle = Math.random() > 0.35 ? 'rgba(55,55,55,0.45)' : 'rgba(205,205,205,0.35)';
    arArmorCtx.lineWidth = 1;
    arArmorCtx.beginPath();
    arArmorCtx.moveTo(sx, sy);
    arArmorCtx.lineTo(sx + len, sy + (Math.random() - 0.5) * 8);
    arArmorCtx.stroke();
  }
  const armorRoughness = new THREE.CanvasTexture(arArmorCanvas);
  armorRoughness.wrapS = armorRoughness.wrapT = THREE.RepeatWrapping;
  armorRoughness.repeat.set(1.5, 1.5);

  // 3d. High-Contrast Off-Road Chevron Tire Normal Map
  const [tnCanvas, tnCtx] = makeCanvas(256, 256);
  tnCtx.fillStyle = 'rgb(128, 128, 255)';
  tnCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    tnCtx.fillStyle = 'rgb(175, 185, 240)';
    tnCtx.fillRect(10, y + 4, 108, 10);
    tnCtx.fillRect(138, y + 18, 108, 10);
    tnCtx.fillStyle = 'rgb(80, 72, 225)';
    tnCtx.fillRect(10, y + 14, 108, 8);
    tnCtx.fillRect(138, y + 28, 108, 4);
  }
  const tireNormal = new THREE.CanvasTexture(tnCanvas);
  tireNormal.wrapS = tireNormal.wrapT = THREE.RepeatWrapping;
  tireNormal.repeat.set(1, 6);

  // 4. Industrial Hazard Caution Stripes
  const [hCanvas, hCtx] = makeCanvas(256, 256);
  hCtx.fillStyle = '#18181b';
  hCtx.fillRect(0, 0, 256, 256);
  hCtx.fillStyle = '#d97706';
  for (let i = -256; i < 512; i += 48) {
    hCtx.beginPath();
    hCtx.moveTo(i, 0);
    hCtx.lineTo(i + 24, 0);
    hCtx.lineTo(i - 232, 256);
    hCtx.lineTo(i - 256, 256);
    hCtx.closePath();
    hCtx.fill();
  }
  const hazardMap = new THREE.CanvasTexture(hCanvas);
  hazardMap.colorSpace = THREE.SRGBColorSpace;
  hazardMap.wrapS = hazardMap.wrapT = THREE.RepeatWrapping;
  hazardMap.repeat.set(1.5, 1.5);

  // 5. Cyber Circuit Grid Texture
  const [gCanvas, gCtx] = makeCanvas(256, 256);
  gCtx.fillStyle = '#18181b';
  gCtx.fillRect(0, 0, 256, 256);
  gCtx.strokeStyle = 'rgba(96, 165, 250, 0.25)';
  gCtx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 32) {
    gCtx.beginPath();
    gCtx.moveTo(i, 0);
    gCtx.lineTo(i, 256);
    gCtx.stroke();
    gCtx.beginPath();
    gCtx.moveTo(0, i);
    gCtx.lineTo(256, i);
    gCtx.stroke();
  }
  gCtx.fillStyle = 'rgba(163, 230, 53, 0.35)';
  for (let x = 32; x < 256; x += 64) {
    for (let y = 32; y < 256; y += 64) {
      gCtx.beginPath();
      gCtx.arc(x, y, 4, 0, Math.PI * 2);
      gCtx.fill();
    }
  }
  const cyberMap = new THREE.CanvasTexture(gCanvas);
  cyberMap.colorSpace = THREE.SRGBColorSpace;
  cyberMap.wrapS = cyberMap.wrapT = THREE.RepeatWrapping;
  cyberMap.repeat.set(2, 2);

  // 6. Anti-static ESD Workbench Mat & Turntable markings
  const [wCanvas, wCtx] = makeCanvas(1024, 1024);
  wCtx.fillStyle = '#09090b';
  wCtx.fillRect(0, 0, 1024, 1024);

  // Subtle surface grain
  wCtx.fillStyle = 'rgba(255,255,255,0.015)';
  for (let i = 0; i < 3500; i++) {
    wCtx.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2);
  }

  // Calibration grid lines
  wCtx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  wCtx.lineWidth = 1;
  for (let p = 0; p <= 1024; p += 32) {
    wCtx.beginPath();
    wCtx.moveTo(p, 0);
    wCtx.lineTo(p, 1024);
    wCtx.stroke();
    wCtx.beginPath();
    wCtx.moveTo(0, p);
    wCtx.lineTo(1024, p);
    wCtx.stroke();
  }

  // Center turntable rings & degree ticks
  const cx = 512;
  const cy = 512;
  wCtx.strokeStyle = 'rgba(100, 140, 255, 0.28)';
  wCtx.lineWidth = 2;
  wCtx.beginPath();
  wCtx.arc(cx, cy, 310, 0, Math.PI * 2);
  wCtx.stroke();

  wCtx.strokeStyle = 'rgba(138, 138, 148, 0.16)';
  wCtx.lineWidth = 1.5;
  wCtx.beginPath();
  wCtx.arc(cx, cy, 220, 0, Math.PI * 2);
  wCtx.stroke();

  for (let deg = 0; deg < 360; deg += 15) {
    const rad = (deg * Math.PI) / 180;
    const r1 = deg % 45 === 0 ? 290 : 300;
    const r2 = 310;
    wCtx.strokeStyle = deg % 90 === 0 ? 'rgba(108, 233, 158, 0.55)' : 'rgba(138, 138, 148, 0.20)';
    wCtx.beginPath();
    wCtx.moveTo(cx + Math.cos(rad) * r1, cy + Math.sin(rad) * r1);
    wCtx.lineTo(cx + Math.cos(rad) * r2, cy + Math.sin(rad) * r2);
    wCtx.stroke();
  }

  const workbenchMatMap = new THREE.CanvasTexture(wCanvas);
  workbenchMatMap.colorSpace = THREE.SRGBColorSpace;
  workbenchMatMap.anisotropy = 8;

  // 6b. Studio Light Mode CAD Workbench Mat
  const [wlCanvas, wlCtx] = makeCanvas(1024, 1024);
  wlCtx.fillStyle = '#E8EEF7';
  wlCtx.fillRect(0, 0, 1024, 1024);

  wlCtx.strokeStyle = 'rgba(15, 23, 42, 0.085)';
  wlCtx.lineWidth = 1;
  for (let p = 0; p <= 1024; p += 32) {
    wlCtx.beginPath();
    wlCtx.moveTo(p, 0);
    wlCtx.lineTo(p, 1024);
    wlCtx.stroke();
    wlCtx.beginPath();
    wlCtx.moveTo(0, p);
    wlCtx.lineTo(1024, p);
    wlCtx.stroke();
  }

  wlCtx.strokeStyle = 'rgba(37, 99, 235, 0.34)';
  wlCtx.lineWidth = 2.5;
  wlCtx.beginPath();
  wlCtx.arc(cx, cy, 310, 0, Math.PI * 2);
  wlCtx.stroke();

  wlCtx.strokeStyle = 'rgba(71, 85, 105, 0.24)';
  wlCtx.lineWidth = 1.5;
  wlCtx.beginPath();
  wlCtx.arc(cx, cy, 220, 0, Math.PI * 2);
  wlCtx.stroke();

  for (let deg = 0; deg < 360; deg += 15) {
    const rad = (deg * Math.PI) / 180;
    const r1 = deg % 45 === 0 ? 290 : 300;
    const r2 = 310;
    wlCtx.strokeStyle = deg % 90 === 0 ? 'rgba(22, 163, 74, 0.7)' : 'rgba(51, 65, 85, 0.28)';
    wlCtx.beginPath();
    wlCtx.moveTo(cx + Math.cos(rad) * r1, cy + Math.sin(rad) * r1);
    wlCtx.lineTo(cx + Math.cos(rad) * r2, cy + Math.sin(rad) * r2);
    wlCtx.stroke();
  }

  const workbenchMatLightMap = new THREE.CanvasTexture(wlCanvas);
  workbenchMatLightMap.colorSpace = THREE.SRGBColorSpace;
  workbenchMatLightMap.anisotropy = 8;

  // 7. Heavy Bolted Steel Combat Arena Floor + Matching Bump/Roughness Map
  const [afCanvas, afCtx] = makeCanvas(1024, 1024);
  const [abCanvas, abCtx] = makeCanvas(1024, 1024);

  afCtx.fillStyle = '#181e29';
  afCtx.fillRect(0, 0, 1024, 1024);
  abCtx.fillStyle = '#808080';
  abCtx.fillRect(0, 0, 1024, 1024);

  // Steel armor plate seams (4x4 plate grid) with subtle per-tile tonal variation
  const tile = 256;
  for (let ty = 0; ty < 4; ty++) {
    for (let tx = 0; tx < 4; tx++) {
      const shade = 22 + ((tx * 3 + ty * 5) % 9);
      afCtx.fillStyle = `rgb(${shade}, ${shade + 6}, ${shade + 14})`;
      afCtx.fillRect(tx * tile + 3, ty * tile + 3, tile - 6, tile - 6);

      // Diamond tread micro-dashes inside each plate
      afCtx.fillStyle = 'rgba(255,255,255,0.025)';
      abCtx.fillStyle = '#9c9c9c';
      for (let dy = ty * tile + 22; dy < (ty + 1) * tile - 16; dy += 24) {
        for (let dx = tx * tile + 22; dx < (tx + 1) * tile - 16; dx += 24) {
          afCtx.fillRect(dx, dy, 6, 2);
          afCtx.fillRect(dx + 10, dy + 10, 2, 6);
          abCtx.fillRect(dx, dy, 6, 2);
          abCtx.fillRect(dx + 10, dy + 10, 2, 6);
        }
      }

      // Recessed plate bevel border
      afCtx.strokeStyle = '#090d14';
      afCtx.lineWidth = 5;
      afCtx.strokeRect(tx * tile + 2, ty * tile + 2, tile - 4, tile - 4);
      abCtx.strokeStyle = '#202020';
      abCtx.lineWidth = 6;
      abCtx.strokeRect(tx * tile + 2, ty * tile + 2, tile - 4, tile - 4);

      // Corner rivet bolts per plate
      const boltOffsets = [
        [14, 14],
        [tile - 14, 14],
        [14, tile - 14],
        [tile - 14, tile - 14],
      ];
      boltOffsets.forEach(([ox, oy]) => {
        afCtx.fillStyle = '#334155';
        afCtx.beginPath();
        afCtx.arc(tx * tile + ox, ty * tile + oy, 4.2, 0, Math.PI * 2);
        afCtx.fill();
        abCtx.fillStyle = '#d4d4d4';
        abCtx.beginPath();
        abCtx.arc(tx * tile + ox, ty * tile + oy, 4.2, 0, Math.PI * 2);
        abCtx.fill();
      });
    }
  }

  // Battle scuff / plasma scorch marks & tire skid streaks
  for (let i = 0; i < 42; i++) {
    const sx = 80 + Math.random() * 864;
    const sy = 80 + Math.random() * 864;
    const ang = Math.random() * Math.PI * 2;
    const len = 24 + Math.random() * 68;
    afCtx.save();
    afCtx.translate(sx, sy);
    afCtx.rotate(ang);
    afCtx.fillStyle = i % 5 === 0 ? 'rgba(15, 23, 42, 0.45)' : 'rgba(148, 163, 184, 0.08)';
    afCtx.fillRect(-len / 2, -2, len, 4);
    afCtx.restore();
  }

  const arenaFloorMap = new THREE.CanvasTexture(afCanvas);
  arenaFloorMap.colorSpace = THREE.SRGBColorSpace;
  arenaFloorMap.wrapS = arenaFloorMap.wrapT = THREE.RepeatWrapping;
  arenaFloorMap.repeat.set(3, 2);
  arenaFloorMap.anisotropy = 8;

  const arenaFloorBump = new THREE.CanvasTexture(abCanvas);
  arenaFloorBump.wrapS = arenaFloorBump.wrapT = THREE.RepeatWrapping;
  arenaFloorBump.repeat.set(3, 2);

  // 7b. Arena Floor Roughness Map (polished center combat zone, sooty/matte edges & seams)
  const [arCanvas, arCtx] = makeCanvas(512, 512);
  const arGrad = arCtx.createRadialGradient(256, 256, 40, 256, 256, 310);
  arGrad.addColorStop(0, '#4a4a4a'); // ~0.29 roughness in worn steel center (reflects bots & overhead rigs)
  arGrad.addColorStop(0.65, '#7c7c7c');
  arGrad.addColorStop(1, '#c4c4c4'); // ~0.77 matte edge soot
  arCtx.fillStyle = arGrad;
  arCtx.fillRect(0, 0, 512, 512);
  arCtx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let i = 0; i < 1200; i++) {
    arCtx.fillRect(Math.random() * 512, Math.random() * 512, 8, 2);
  }
  const arenaFloorRoughness = new THREE.CanvasTexture(arCanvas);
  arenaFloorRoughness.wrapS = arenaFloorRoughness.wrapT = THREE.ClampToEdgeWrapping;

  // 7c. Soft Radial Contact Shadow Decal Map
  const [csCanvas, csCtx] = makeCanvas(128, 128);
  const csGrad = csCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  csGrad.addColorStop(0, 'rgba(0,0,0,0.72)');
  csGrad.addColorStop(0.55, 'rgba(0,0,0,0.32)');
  csGrad.addColorStop(1, 'rgba(0,0,0,0)');
  csCtx.fillStyle = csGrad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadowMap = new THREE.CanvasTexture(csCanvas);

  // 7d. Soft Atmospheric Dust Mote Texture
  const [dmCanvas, dmCtx] = makeCanvas(64, 64);
  const dmGrad = dmCtx.createRadialGradient(32, 32, 0, 32, 32, 30);
  dmGrad.addColorStop(0, 'rgba(255,255,255,0.85)');
  dmGrad.addColorStop(0.45, 'rgba(226,232,240,0.3)');
  dmGrad.addColorStop(1, 'rgba(255,255,255,0)');
  dmCtx.fillStyle = dmGrad;
  dmCtx.fillRect(0, 0, 64, 64);
  const dustMoteMap = new THREE.CanvasTexture(dmCanvas);

  // 8. Ribbed Industrial Stadium Bulkhead Wall Texture
  const [swCanvas, swCtx] = makeCanvas(512, 256);
  swCtx.fillStyle = '#0c121e';
  swCtx.fillRect(0, 0, 512, 256);
  for (let x = 0; x < 512; x += 32) {
    swCtx.fillStyle = '#151f30';
    swCtx.fillRect(x + 2, 12, 24, 232);
    swCtx.fillStyle = '#070b12';
    swCtx.fillRect(x + 26, 0, 6, 256);
  }
  swCtx.fillStyle = 'rgba(245, 158, 11, 0.28)';
  swCtx.fillRect(0, 210, 512, 8);
  const stadiumWallMap = new THREE.CanvasTexture(swCanvas);
  stadiumWallMap.colorSpace = THREE.SRGBColorSpace;
  stadiumWallMap.wrapS = stadiumWallMap.wrapT = THREE.RepeatWrapping;
  stadiumWallMap.repeat.set(6, 1);

  return {
    carbonBump,
    brushedBump,
    tireBump,
    panelNormal,
    armorRoughness,
    tireNormal,
    hazardMap,
    cyberMap,
    workbenchMatMap,
    workbenchMatLightMap,
    arenaFloorMap,
    arenaFloorBump,
    arenaFloorRoughness,
    contactShadowMap,
    dustMoteMap,
    stadiumWallMap,
    dispose: () => {
      carbonBump.dispose();
      brushedBump.dispose();
      tireBump.dispose();
      panelNormal.dispose();
      armorRoughness.dispose();
      tireNormal.dispose();
      hazardMap.dispose();
      cyberMap.dispose();
      workbenchMatMap.dispose();
      workbenchMatLightMap.dispose();
      arenaFloorMap.dispose();
      arenaFloorBump.dispose();
      arenaFloorRoughness.dispose();
      contactShadowMap.dispose();
      dustMoteMap.dispose();
      stadiumWallMap.dispose();
    },
  };
}
