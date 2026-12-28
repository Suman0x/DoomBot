import React, { Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Award, Check, Copy, Crown, Download, Shield, Sparkles, Star, X } from 'lucide-react';
import { PROFILE_AVATAR_MAP, RobotDesign, UserProfile } from '@doombot/shared';
import { EngineerAvatar } from './EngineerAvatar';
import { useUiStore } from '../store/uiStore';

const Robot3DViewport = React.lazy(() =>
  import('./Robot3DViewport').then((m) => ({ default: m.Robot3DViewport }))
);

export type VictoryCardTier = 'bronze' | 'silver' | 'gold' | 'purple';

export interface VictoryCardMeta {
  tier: VictoryCardTier;
  tierLabel: string;
  actLabel: string;
  title: string;
  level: number;
  code: string;
  gradient: string;
  ringColor: string;
  accentHex: string;
  glowRgba: string;
  pillBg: string;
  pillText: string;
  borderHex: string;
  stripeColor: string;
  ghostText: string;
  hasHolo: boolean;
}

const TIER_STAGE_DEPTH: Record<VictoryCardTier, { vignette: string }> = {
  bronze: { vignette: 'rgba(48, 20, 4, 0.22)' },
  silver: { vignette: 'rgba(15, 23, 42, 0.22)' },
  gold: { vignette: 'rgba(66, 36, 2, 0.2)' },
  purple: { vignette: 'rgba(24, 6, 48, 0.24)' },
};

export const VICTORY_CARD_META: Record<VictoryCardTier, VictoryCardMeta> = {
  bronze: {
    tier: 'bronze',
    tierLabel: 'BRONZE',
    actLabel: 'ACT I • THE PIT',
    title: 'Pit Champion',
    level: 3,
    code: 'DB-A1-003',
    gradient: 'linear-gradient(145deg, #E8A86C 0%, #B45F24 45%, #5C2B0E 100%)',
    ringColor: 'rgba(255, 224, 189, 0.28)',
    accentHex: '#F0A868',
    glowRgba: 'rgba(205, 127, 50, 0.45)',
    pillBg: '#2B1608',
    pillText: '#FCD4AA',
    borderHex: '#E09B5A',
    stripeColor: '#E09B5A',
    ghostText: 'BRONZE',
    hasHolo: false,
  },
  silver: {
    tier: 'silver',
    tierLabel: 'SILVER',
    actLabel: 'ACT II • PROVING GROUNDS',
    title: 'Gravity Breaker',
    level: 7,
    code: 'DB-A2-007',
    gradient: 'linear-gradient(145deg, #F1F5F9 0%, #94A3B8 48%, #334155 100%)',
    ringColor: 'rgba(255, 255, 255, 0.34)',
    accentHex: '#E2E8F0',
    glowRgba: 'rgba(148, 163, 184, 0.45)',
    pillBg: '#0F172A',
    pillText: '#F1F5F9',
    borderHex: '#CBD5E1',
    stripeColor: '#CBD5E1',
    ghostText: 'SILVER',
    hasHolo: false,
  },
  gold: {
    tier: 'gold',
    tierLabel: 'GOLD',
    actLabel: 'ACT III • CORE BREACH',
    title: 'Sentinel Slayer',
    level: 10,
    code: 'DB-A3-010',
    gradient: 'linear-gradient(145deg, #FEF08A 0%, #EAB308 46%, #78350F 100%)',
    ringColor: 'rgba(254, 249, 195, 0.34)',
    accentHex: '#FACC15',
    glowRgba: 'rgba(234, 179, 8, 0.52)',
    pillBg: '#241803',
    pillText: '#FEF08A',
    borderHex: '#FDE047',
    stripeColor: '#FACC15',
    ghostText: 'GOLD',
    hasHolo: true,
  },
  purple: {
    tier: 'purple',
    tierLabel: 'MYTHIC',
    actLabel: 'FINAL BOSS • LEVEL 11',
    title: 'Overlord Slayer',
    level: 11,
    code: 'DB-EX-011',
    gradient: 'linear-gradient(145deg, #D8B4FE 0%, #9333EA 46%, #2E1065 100%)',
    ringColor: 'rgba(233, 213, 255, 0.32)',
    accentHex: '#C084FC',
    glowRgba: 'rgba(168, 85, 247, 0.6)',
    pillBg: '#190A2E',
    pillText: '#F3E8FF',
    borderHex: '#C084FC',
    stripeColor: '#C084FC',
    ghostText: 'MYTHIC',
    hasHolo: true,
  },
};

export function getTierForLevel(level: number): VictoryCardTier | null {
  if (level === 3) return 'bronze';
  if (level === 7) return 'silver';
  if (level === 10) return 'gold';
  if (level === 11) return 'purple';
  return null;
}

const TIER_GRAD_STOPS: Record<VictoryCardTier, [string, string, string]> = {
  bronze: ['#E8A86C', '#B45F24', '#5C2B0E'],
  silver: ['#F1F5F9', '#94A3B8', '#334155'],
  gold: ['#FEF08A', '#EAB308', '#78350F'],
  purple: ['#D8B4FE', '#9333EA', '#2E1065'],
};

export interface VictoryCardExportOptions {
  tier: VictoryCardTier;
  user: UserProfile | null;
  robot: RobotDesign;
  score?: number;
  stars?: number;
  clearedAt?: string | Date;
  webglCanvas?: HTMLCanvasElement | null;
}

function formatClearDate(input?: string | Date): string {
  const date = input ? new Date(input) : new Date();
  if (Number.isNaN(date.getTime())) return 'DEC 2026';
  return date
    .toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
    .toUpperCase();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawCornerBrackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  len: number,
  color: string,
  lineWidth = 2.5
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'square';
  // Top-left
  ctx.beginPath();
  ctx.moveTo(x, y + len);
  ctx.lineTo(x, y);
  ctx.lineTo(x + len, y);
  ctx.stroke();
  // Top-right
  ctx.beginPath();
  ctx.moveTo(x + w - len, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + len);
  ctx.stroke();
  // Bottom-left
  ctx.beginPath();
  ctx.moveTo(x, y + h - len);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + len, y + h);
  ctx.stroke();
  // Bottom-right
  ctx.beginPath();
  ctx.moveTo(x + w - len, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y + h - len);
  ctx.stroke();
  ctx.restore();
}

export async function renderVictoryCardBlob(
  opts: VictoryCardExportOptions
): Promise<Blob | null> {
  const { tier, user, robot, score, stars = 3, clearedAt, webglCanvas } = opts;
  const meta = VICTORY_CARD_META[tier];
  const [c1, c2, c3] = TIER_GRAD_STOPS[tier];
  const clearDateLabel = formatClearDate(clearedAt);

  // Retina 1080 × 1560 canvas (1.5x vector scale of 720 × 1040 layout)
  const W = 720;
  const H = 1040;
  const SCALE = 1.5;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(W * SCALE);
  canvas.height = Math.round(H * SCALE);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(SCALE, SCALE);

  // Preload real user avatar DP image if available
  const avatarSrc = user?.avatarIcon ? PROFILE_AVATAR_MAP[user.avatarIcon]?.src : undefined;
  const avatarImg = avatarSrc ? await loadImage(avatarSrc) : null;

  // Outer chamfered acrylic collector bezel
  drawRoundRect(ctx, 0, 0, W, H, 56);
  const bezel = ctx.createLinearGradient(0, 0, W, H);
  bezel.addColorStop(0, '#52525b');
  bezel.addColorStop(0.28, '#27272a');
  bezel.addColorStop(0.68, '#18181b');
  bezel.addColorStop(1, '#3f3f46');
  ctx.fillStyle = bezel;
  ctx.fill();

  // Subtle top acrylic sheen rim
  drawRoundRect(ctx, 2, 2, W - 4, H - 4, 54);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Inner dark collector case
  const pad = 20;
  const iw = W - pad * 2;
  const ih = H - pad * 2;
  ctx.save();
  drawRoundRect(ctx, pad, pad, iw, ih, 40);
  ctx.clip();

  ctx.fillStyle = '#0e0e12';
  ctx.fillRect(pad, pad, iw, ih);

  // Top metallic gradient stage — kept vivid and saturated
  const stageH = 528;
  const stageDepth = TIER_STAGE_DEPTH[tier];
  const stageGrad = ctx.createLinearGradient(pad, pad, W - pad, pad + stageH);
  stageGrad.addColorStop(0, c1);
  stageGrad.addColorStop(0.5, c2);
  stageGrad.addColorStop(1, c3);
  ctx.fillStyle = stageGrad;
  ctx.fillRect(pad, pad, iw, stageH);

  // Subtle corner vignette only — preserves full metallic tier color
  const edgeVig = ctx.createRadialGradient(
    W / 2,
    pad + stageH * 0.48,
    stageH * 0.34,
    W / 2,
    pad + stageH * 0.5,
    stageH * 0.92
  );
  edgeVig.addColorStop(0, 'rgba(0,0,0,0)');
  edgeVig.addColorStop(1, stageDepth.vignette);
  ctx.fillStyle = edgeVig;
  ctx.fillRect(pad, pad, iw, stageH);

  // Brushed-metal diagonal grain overlay
  ctx.save();
  ctx.beginPath();
  ctx.rect(pad, pad, iw, stageH);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.065)';
  ctx.lineWidth = 1;
  for (let i = -stageH; i < iw + stageH; i += 8) {
    ctx.beginPath();
    ctx.moveTo(pad + i, pad);
    ctx.lineTo(pad + i - stageH * 0.45, pad + stageH);
    ctx.stroke();
  }

  // Micro dot-grid overlay
  ctx.fillStyle = 'rgba(0,0,0,0.09)';
  for (let gx = pad + 12; gx < W - pad; gx += 18) {
    for (let gy = pad + 12; gy < pad + stageH; gy += 18) {
      ctx.fillRect(gx, gy, 1.5, 1.5);
    }
  }

  // Prismatic holographic glint ribbon for Gold / Mythic Purple
  if (meta.hasHolo) {
    const holoGrad = ctx.createLinearGradient(pad + 60, pad, pad + 390, pad + stageH);
    holoGrad.addColorStop(0, 'rgba(255,255,255,0)');
    holoGrad.addColorStop(0.32, 'rgba(255,255,255,0.12)');
    holoGrad.addColorStop(0.5, tier === 'purple' ? 'rgba(196,181,253,0.28)' : 'rgba(254,249,195,0.32)');
    holoGrad.addColorStop(0.66, 'rgba(103,232,249,0.18)');
    holoGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = holoGrad;
    ctx.fillRect(pad, pad, iw, stageH);
  }

  // Massive ghosted background typography watermark behind 3D bot
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.font = '900 132px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(meta.ghostText, W / 2, pad + stageH * 0.54);
  ctx.restore();

  // Concentric watermark rings
  ctx.strokeStyle = meta.ringColor;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(W / 2, pad + stageH * 0.54, 178, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([12, 10]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(W / 2, pad + stageH * 0.54, 122, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Grounded elliptical contact shadow beneath the robot
  ctx.save();
  const shadowGrad = ctx.createRadialGradient(
    W / 2,
    pad + stageH * 0.72,
    12,
    W / 2,
    pad + stageH * 0.72,
    170
  );
  shadowGrad.addColorStop(0, 'rgba(0,0,0,0.72)');
  shadowGrad.addColorStop(0.55, 'rgba(0,0,0,0.34)');
  shadowGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.translate(W / 2, pad + stageH * 0.72);
  ctx.scale(1, 0.24);
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 170, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Capture live 3D robot canvas centered cleanly with depth drop shadow
  let drewBot = false;
  if (webglCanvas) {
    try {
      const rw = webglCanvas.width;
      const rh = webglCanvas.height;
      if (rw > 0 && rh > 0) {
        const targetH = stageH;
        const targetW = (rw / rh) * targetH;
        const drawX = (W - targetW) / 2;
        const drawY = pad;
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
        ctx.shadowBlur = 24;
        ctx.shadowOffsetY = 12;
        ctx.drawImage(webglCanvas, drawX, drawY, targetW, targetH);
        ctx.restore();
        drewBot = true;
      }
    } catch {
      drewBot = false;
    }
  }
  if (!drewBot) {
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.arc(W / 2, pad + stageH * 0.54, 88, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(robot.name.slice(0, 2).toUpperCase(), W / 2, pad + stageH * 0.58);
  }

  // Crisp inner metallic corner brackets around the stage
  drawCornerBrackets(ctx, pad + 18, pad + 18, iw - 36, stageH - 36, 22, 'rgba(255,255,255,0.62)', 2.5);
  ctx.restore();

  // Bottom vignette bleed between stage and matte deck
  const stageFade = ctx.createLinearGradient(0, pad + stageH - 72, 0, pad + stageH);
  stageFade.addColorStop(0, 'rgba(14,14,18,0)');
  stageFade.addColorStop(1, 'rgba(14,14,18,0.52)');
  ctx.fillStyle = stageFade;
  ctx.fillRect(pad, pad + stageH - 72, iw, 72);

  // Top Act tag + Serial code
  ctx.textAlign = 'left';
  drawRoundRect(ctx, pad + 32, pad + 30, 260, 36, 10);
  ctx.fillStyle = `${meta.pillBg}d9`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = meta.pillText;
  ctx.font = 'bold 16px monospace';
  ctx.fillText(meta.actLabel, pad + 46, pad + 53);

  drawRoundRect(ctx, W - pad - 166, pad + 30, 134, 36, 10);
  ctx.fillStyle = `${meta.pillBg}c8`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.stroke();
  ctx.fillStyle = meta.pillText;
  ctx.textAlign = 'right';
  ctx.fillText(meta.code, W - pad - 46, pad + 53);

  // Overlapping Tier Pill
  const pillW = 246;
  const pillH = 48;
  const pillY = pad + stageH - pillH / 2;
  drawRoundRect(ctx, (W - pillW) / 2, pillY, pillW, pillH, 24);
  ctx.fillStyle = meta.pillBg;
  ctx.fill();
  ctx.strokeStyle = meta.borderHex;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = meta.pillText;
  ctx.font = 'bold 21px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`| ${meta.tierLabel} |`, W / 2, pillY + 31);

  // Bottom Deck Title & Stars
  const deckY = pad + stageH + 48;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#a1a1aa';
  ctx.font = 'bold 16px monospace';
  ctx.fillText(`${meta.title.toUpperCase()}  •  ${clearDateLabel}`, pad + 36, deckY + 18);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText(robot.name.slice(0, 21), pad + 36, deckY + 64);

  // Stars
  ctx.textAlign = 'right';
  ctx.font = '32px sans-serif';
  let starsStr = '';
  for (let i = 0; i < 3; i++) starsStr += i < stars ? '★' : '☆';
  ctx.fillStyle = meta.accentHex;
  ctx.fillText(starsStr, W - pad - 36, deckY + 60);

  // Player DP Box
  const dpY = deckY + 96;
  drawRoundRect(ctx, pad + 36, dpY, iw - 72, 108, 22);
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const avX = pad + 88;
  const avY = dpY + 54;
  if (avatarImg) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(avX, avY, 34, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = '#18181b';
    ctx.fillRect(avX - 34, avY - 34, 68, 68);
    ctx.drawImage(avatarImg, avX - 34, avY - 34, 68, 68);
    ctx.restore();
    ctx.strokeStyle = meta.borderHex;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(avX, avY, 34, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.fillStyle = user?.avatarColor || meta.accentHex;
    ctx.beginPath();
    ctx.arc(avX, avY, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#09090b';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText((user?.username || 'P').slice(0, 2).toUpperCase(), avX, avY + 9);
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(user?.username || 'Pilot', pad + 140, dpY + 47);
  ctx.fillStyle = '#a1a1aa';
  ctx.font = '16px monospace';
  ctx.fillText((user?.rank || 'Commander').toUpperCase(), pad + 140, dpY + 75);

  // Diagonal chevron stripes
  for (let i = 0; i < 5; i++) {
    ctx.save();
    ctx.globalAlpha = 0.25 + i * 0.16;
    ctx.fillStyle = meta.stripeColor;
    const sx = W - pad - 160 + i * 22;
    ctx.beginPath();
    ctx.moveTo(sx + 10, dpY + 32);
    ctx.lineTo(sx + 22, dpY + 32);
    ctx.lineTo(sx + 10, dpY + 76);
    ctx.lineTo(sx - 2, dpY + 76);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // SPD · ARM · PWR Micro-Stats Bar Row
  const barY = dpY + 132;
  const spdVal = Math.round(robot.stats?.speed ?? 0);
  const armVal = Math.round(robot.stats?.durability ?? 0);
  const pwrVal = Math.round(robot.stats?.performanceScore ?? 0);

  const metrics = [
    { label: 'SPD', val: spdVal, pct: Math.min(1, Math.max(0.08, spdVal / 100)) },
    { label: 'ARM', val: armVal, pct: Math.min(1, Math.max(0.08, armVal / 100)) },
    { label: 'PWR', val: pwrVal, pct: Math.min(1, Math.max(0.08, pwrVal / 650)) },
  ];

  const colGap = 18;
  const colW = (iw - 72 - colGap * 2) / 3;
  metrics.forEach((m, idx) => {
    const mx = pad + 36 + idx * (colW + colGap);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#71717a';
    ctx.font = 'bold 14px monospace';
    ctx.fillText(m.label, mx, barY + 14);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(String(m.val), mx + colW, barY + 15);
    // track
    drawRoundRect(ctx, mx, barY + 26, colW, 7, 3.5);
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fill();
    // fill
    drawRoundRect(ctx, mx, barY + 26, colW * m.pct, 7, 3.5);
    ctx.fillStyle = idx === 2 ? meta.accentHex : '#e4e4e7';
    ctx.fill();
  });

  // Footer Row: LVL / SCORE + DoomBot Watermark + Power Badge
  const footY = barY + 64;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#71717a';
  ctx.font = 'bold 14px monospace';
  const metaLeft =
    typeof score === 'number' && score > 0
      ? `LVL ${meta.level}  •  SCORE ${Math.round(score)}`
      : `LVL ${meta.level}  •  ${clearDateLabel}`;
  ctx.fillText(metaLeft, pad + 36, footY + 22);

  // Corner DoomBot Watermark
  ctx.fillStyle = '#52525b';
  ctx.font = '900 13px monospace';
  ctx.fillText('DOOMBOT // COLLECTOR EDITION', pad + 36, footY + 50);

  // Chamfered PWR Pill
  drawRoundRect(ctx, W - pad - 226, footY + 2, 190, 56, 16);
  ctx.fillStyle = meta.pillBg;
  ctx.fill();
  ctx.strokeStyle = meta.borderHex;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = meta.pillText;
  ctx.font = 'bold 24px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${pwrVal} PWR`, W - pad - 131, footY + 38);

  ctx.restore();

  // Inner metallic border
  drawRoundRect(ctx, pad, pad, iw, ih, 40);
  ctx.strokeStyle = meta.borderHex;
  ctx.lineWidth = 3;
  ctx.stroke();

  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
}

export async function downloadVictoryCardPng(opts: VictoryCardExportOptions): Promise<boolean> {
  const blob = await renderVictoryCardBlob(opts);
  if (!blob) return false;
  const safeName =
    opts.robot.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'bot';
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = `doombot-${opts.tier}-card-${safeName}.png`;
  link.href = url;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export async function copyVictoryCardToClipboard(opts: VictoryCardExportOptions): Promise<boolean> {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    return false;
  }
  const blob = await renderVictoryCardBlob(opts);
  if (!blob) return false;
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}

interface ActVictoryCardProps {
  tier: VictoryCardTier;
  user: UserProfile | null;
  robot: RobotDesign;
  score?: number;
  stars?: number;
  clearedAt?: string | Date;
}

export const ActVictoryCard: React.FC<ActVictoryCardProps> = ({
  tier,
  user,
  robot,
  score,
  stars = 3,
  clearedAt,
}) => {
  const meta = VICTORY_CARD_META[tier];
  const cardRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, sx: 50, sy: 50 });
  const clearDateLabel = formatClearDate(clearedAt);

  const spdVal = Math.round(robot.stats?.speed ?? 0);
  const armVal = Math.round(robot.stats?.durability ?? 0);
  const pwrVal = Math.round(robot.stats?.performanceScore ?? 0);

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 14,
      ry: (px - 0.5) * 16,
      sx: px * 100,
      sy: py * 100,
    });
  };

  const handleLeave = () => setTilt({ rx: 0, ry: 0, sx: 50, sy: 50 });

  return (
    <motion.div
      ref={cardRef}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      initial={{ scale: 0.86, opacity: 0, y: 24, rotateY: -18 }}
      animate={{ scale: 1, opacity: 1, y: 0, rotateX: tilt.rx, rotateY: tilt.ry }}
      transition={{ type: 'spring', stiffness: 260, damping: 22 }}
      style={{
        perspective: 1100,
        transformStyle: 'preserve-3d',
        boxShadow: `0 28px 72px -18px ${meta.glowRgba}, 0 0 0 1px rgba(255,255,255,0.2), inset 0 1px 0 rgba(255,255,255,0.35)`,
      }}
      className="relative w-[300px] sm:w-[324px] rounded-[28px] p-[9px] bg-gradient-to-br from-zinc-400/35 via-zinc-800/50 to-zinc-500/25 select-none"
    >
      {/* Inner Chamfered Collector Case */}
      <div
        className="relative rounded-[22px] overflow-hidden bg-[#0e0e12] flex flex-col"
        style={{ border: `1.5px solid ${meta.borderHex}77` }}
      >
        {/* Dynamic pointer-reactive holographic specular sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-30 opacity-30 transition-opacity duration-200"
          style={{
            background: `radial-gradient(circle at ${tilt.sx}% ${tilt.sy}%, rgba(255,255,255,0.48), transparent 56%)`,
          }}
        />

        {/* Top Metallic 3D Robot Stage — vivid saturated tier color */}
        <div className="relative h-[248px] overflow-hidden" style={{ background: meta.gradient }}>
          {/* Subtle corner vignette only — keeps background color bright and punchy */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background: `radial-gradient(circle at 50% 48%, transparent 56%, ${TIER_STAGE_DEPTH[tier].vignette} 100%)`,
            }}
          />

          {/* Brushed-metal diagonal grain + micro dot-grid overlay */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-35"
            style={{
              backgroundImage:
                'repeating-linear-gradient(125deg, rgba(255,255,255,0.12) 0px, rgba(255,255,255,0.12) 1px, transparent 1px, transparent 7px)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-20"
            style={{
              backgroundImage: 'radial-gradient(rgba(0,0,0,0.42) 0.9px, transparent 0.9px)',
              backgroundSize: '11px 11px',
            }}
          />

          {/* Slow sweeping holographic prismatic glint for Gold & Mythic Purple */}
          {meta.hasHolo && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 w-24 z-20 victory-holo-sweep"
              style={{
                background:
                  tier === 'purple'
                    ? 'linear-gradient(90deg, transparent, rgba(233,213,255,0.55), rgba(103,232,249,0.35), transparent)'
                    : 'linear-gradient(90deg, transparent, rgba(254,249,195,0.6), rgba(255,255,255,0.42), transparent)',
              }}
            />
          )}

          {/* Massive ghosted background watermark typography */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
          >
            <span className="font-display font-black text-[68px] leading-none tracking-[-0.04em] text-white/[0.09] uppercase">
              {meta.ghostText}
            </span>
          </div>

          {/* Concentric watermark rings behind hero bot */}
          <div
            aria-hidden="true"
            className="absolute inset-0 flex items-center justify-center pointer-events-none"
          >
            <div
              className="w-48 h-48 rounded-full border-2"
              style={{ borderColor: meta.ringColor }}
            />
            <div
              className="absolute w-32 h-32 rounded-full border border-dashed"
              style={{ borderColor: meta.ringColor }}
            />
          </div>

          {/* Crisp inner metallic corner brackets */}
          <span aria-hidden="true" className="pointer-events-none absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t-2 border-l-2 border-white/60 z-20" />
          <span aria-hidden="true" className="pointer-events-none absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t-2 border-r-2 border-white/60 z-20" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b-2 border-l-2 border-white/60 z-20" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b-2 border-r-2 border-white/60 z-20" />

          {/* Bottom stage vignette */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/45 to-transparent z-[15]"
          />

          {/* Top Act Tag + Serial Code */}
          <div className="relative z-20 flex items-center justify-between px-4 pt-3.5 pointer-events-none">
            <span
              className="px-2 py-0.5 rounded-md text-[9px] font-mono-tech font-bold uppercase tracking-[0.14em] border border-white/15"
              style={{ backgroundColor: `${meta.pillBg}d9`, color: meta.pillText }}
            >
              {meta.actLabel}
            </span>
            <span
              className="px-2 py-0.5 rounded-md text-[9px] font-mono-tech font-semibold tracking-wider border border-white/15"
              style={{ backgroundColor: `${meta.pillBg}c0`, color: meta.pillText }}
            >
              {meta.code}
            </span>
          </div>

          {/* Grounded elliptical contact shadow beneath the robot */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 bottom-[42px] -translate-x-1/2 w-[168px] h-[28px] rounded-full z-[9]"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.32) 55%, transparent 82%)',
              filter: 'blur(3px)',
            }}
          />

          {/* Live 3D Battle Robot Render — crisp studio light + clean drop shadow */}
          <div
            className="absolute inset-0 z-10 pointer-events-none"
            style={{
              filter: 'drop-shadow(0 12px 16px rgba(0,0,0,0.48)) contrast(1.06)',
            }}
          >
            <Suspense
              fallback={
                <div className="w-full h-full flex items-center justify-center text-[10px] font-mono-tech text-white/75">
                  Rendering 3D Rig...
                </div>
              }
            >
              <Robot3DViewport
                chassisType={robot.chassisType}
                components={robot.components}
                appearance={robot.appearance}
                autoRotate={false}
                interactive={false}
                lockCamera
                showGrid={false}
                enableShadows={false}
                preserveDrawingBuffer
                forceTheme="light"
                lightIntensity={1.65}
                cameraView="hero"
                globalScale={0.78}
              />
            </Suspense>
          </div>
        </div>

        {/* Overlapping Tier Divider Badge */}
        <div className="relative z-20 -mt-3.5 flex justify-center">
          <div
            className="px-5 py-1 rounded-full text-[10px] font-mono-tech font-black tracking-[0.26em] uppercase border shadow-lg inline-flex items-center gap-1.5"
            style={{
              backgroundColor: meta.pillBg,
              color: meta.pillText,
              borderColor: `${meta.borderHex}99`,
            }}
          >
            {tier === 'purple' ? (
              <Crown className="h-3 w-3" />
            ) : tier === 'gold' ? (
              <Sparkles className="h-3 w-3" />
            ) : (
              <Award className="h-3 w-3" />
            )}
            <span>| {meta.tierLabel} |</span>
          </div>
        </div>

        {/* Bottom Matte Telemetry Deck */}
        <div className="relative z-10 px-4 pt-3 pb-3.5 space-y-2.5 bg-[#0e0e12]">
          {/* Title + Clear Date + Robot Name + Stars */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[9px] font-mono-tech uppercase tracking-[0.16em] text-zinc-400">
                {meta.title} • {clearDateLabel}
              </div>
              <h3 className="text-lg font-display font-extrabold text-white tracking-tight truncate leading-tight">
                {robot.name}
              </h3>
            </div>
            <div className="flex items-center gap-0.5 pt-1 shrink-0">
              {Array.from({ length: 3 }).map((_, idx) => (
                <Star
                  key={idx}
                  className="h-3.5 w-3.5"
                  style={{
                    color: idx < stars ? meta.accentHex : '#3f3f46',
                    fill: idx < stars ? meta.accentHex : 'none',
                  }}
                />
              ))}
            </div>
          </div>

          {/* Player DP + Chevron Stripes */}
          <div className="flex items-center justify-between gap-2 py-2 px-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08]">
            <div className="flex items-center gap-2.5 min-w-0">
              <EngineerAvatar
                username={user?.username || 'Pilot'}
                color={user?.avatarColor || meta.accentHex}
                icon={user?.avatarIcon}
                size="sm"
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">
                  {user?.username || 'Pilot'}
                </div>
                <div className="text-[9px] font-mono-tech uppercase tracking-wider text-zinc-400 truncate">
                  {user?.rank || 'Commander'}
                </div>
              </div>
            </div>

            {/* Diagonal Chevron Accent Stripes */}
            <div className="flex items-center gap-1 shrink-0 pr-1" aria-hidden="true">
              {Array.from({ length: 5 }).map((_, i) => (
                <span
                  key={i}
                  className="block w-1.5 h-4 -skew-x-[24deg] rounded-[1px]"
                  style={{
                    backgroundColor: meta.stripeColor,
                    opacity: 0.25 + i * 0.16,
                  }}
                />
              ))}
            </div>
          </div>

          {/* SPD · ARM · PWR Micro-Stats Bars */}
          <div className="grid grid-cols-3 gap-2 pt-0.5">
            {(
              [
                { label: 'SPD', val: spdVal, pct: Math.min(100, Math.max(8, spdVal)) },
                { label: 'ARM', val: armVal, pct: Math.min(100, Math.max(8, armVal)) },
                { label: 'PWR', val: pwrVal, pct: Math.min(100, Math.max(8, (pwrVal / 650) * 100)) },
              ] as const
            ).map((m, idx) => (
              <div key={m.label} className="space-y-1">
                <div className="flex items-center justify-between text-[9px] font-mono-tech">
                  <span className="text-zinc-500">{m.label}</span>
                  <span className="font-bold text-white">{m.val}</span>
                </div>
                <div className="h-[3px] w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${m.pct}%`,
                      backgroundColor: idx === 2 ? meta.accentHex : '#e4e4e7',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Footer: Level/Score + DoomBot Watermark + PWR Pill */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="min-w-0">
              <div className="text-[9px] font-mono-tech text-zinc-400">
                LVL {meta.level}
                {typeof score === 'number' && score > 0 ? ` • ${Math.round(score)} PTS` : ''}
              </div>
              <div className="text-[8px] font-mono-tech font-black tracking-[0.18em] text-zinc-600 uppercase">
                DoomBot Edition
              </div>
            </div>

            <div
              className="px-2.5 py-1 rounded-xl font-mono-tech text-[11px] font-extrabold inline-flex items-center gap-1 border shrink-0"
              style={{
                backgroundColor: meta.pillBg,
                color: meta.pillText,
                borderColor: `${meta.borderHex}77`,
              }}
            >
              <Shield className="h-3 w-3" style={{ color: meta.accentHex }} />
              <span>{pwrVal} PWR</span>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
};

interface ActVictoryCardModalProps {
  open: boolean;
  tier: VictoryCardTier | null;
  user: UserProfile | null;
  robot: RobotDesign | null;
  score?: number;
  stars?: number;
  clearedAt?: string | Date;
  onClose: () => void;
}

export const ActVictoryCardModal: React.FC<ActVictoryCardModalProps> = ({
  open,
  tier,
  user,
  robot,
  score,
  stars,
  clearedAt,
  onClose,
}) => {
  const modalCardWrapRef = useRef<HTMLDivElement>(null);
  const addToast = useUiStore((s) => s.addToast);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const meta = tier ? VICTORY_CARD_META[tier] : null;
  const visible = Boolean(open && tier && robot && meta);

  const handleDownload = async () => {
    if (!tier || !robot) return;
    const webglCanvas = modalCardWrapRef.current?.querySelector('canvas') ?? null;
    const ok = await downloadVictoryCardPng({ tier, user, robot, score, stars, clearedAt, webglCanvas });
    if (ok) {
      addToast({ variant: 'success', title: 'Card Saved', description: 'Exported 1080×1560 collector PNG.' });
    } else {
      addToast({ variant: 'error', title: 'Export Failed', description: 'Could not render victory card.' });
    }
  };

  const handleCopy = async () => {
    if (!tier || !robot) return;
    const webglCanvas = modalCardWrapRef.current?.querySelector('canvas') ?? null;
    const ok = await copyVictoryCardToClipboard({ tier, user, robot, score, stars, clearedAt, webglCanvas });
    if (ok) {
      setCopied(true);
      addToast({ variant: 'success', title: 'Image Copied', description: 'Collector card copied to clipboard.' });
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      addToast({ variant: 'error', title: 'Copy Unavailable', description: 'Browser blocked clipboard image write.' });
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {visible && tier && robot && meta && (
        <motion.div
          key="victory-card-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/82 backdrop-blur-md p-4 gap-5 overflow-y-auto"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="text-center space-y-1 pointer-events-none"
          >
            <p
              className="text-[10px] font-mono-tech uppercase tracking-[0.28em] font-bold"
              style={{ color: meta.accentHex }}
            >
              {meta.actLabel} Cleared
            </p>
            <h2 className="text-2xl sm:text-3xl font-display font-extrabold text-white">
              {meta.tierLabel} Collector Card
            </h2>
          </motion.div>

          <motion.div
            ref={modalCardWrapRef}
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.72, y: 28, rotateY: -14 }}
            animate={{ opacity: 1, scale: 1, y: 0, rotateY: 0 }}
            exit={{ opacity: 0, scale: 0.84, y: 18, rotateY: 10 }}
            transition={{ type: 'spring', stiffness: 290, damping: 24, mass: 0.9 }}
            style={{ perspective: 1200 }}
            className="relative"
          >
            <ActVictoryCard
              tier={tier}
              user={user}
              robot={robot}
              score={score}
              stars={stars}
              clearedAt={clearedAt}
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close card"
              className="absolute -top-3 -right-3 z-40 h-8 w-8 rounded-full bg-zinc-900 border border-white/20 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer shadow-lg transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.25, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-wrap items-center justify-center gap-2.5"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={handleDownload}
              className="px-5 py-2 rounded-full bg-zinc-900 border border-white/20 text-white text-xs font-semibold hover:bg-zinc-800 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Download className="h-3.5 w-3.5" /> Download PNG
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="px-4 py-2 rounded-full bg-zinc-900 border border-white/20 text-white text-xs font-semibold hover:bg-zinc-800 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy Image'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2 rounded-full bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 cursor-pointer transition-colors"
            >
              Continue
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
