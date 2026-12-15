export type PolygonPoint = [number, number, number?];

/**
 * Generates an SVG path string for a rounded polygon suitable for CSS clip-path: path(...).
 * Keeps notches and chamfers proportional at any container size without objectBoundingBox distortion.
 */
export function roundedPolygon(points: PolygonPoint[], defaultRadius = 12): string {
  const n = points.length;
  if (n < 3) return '';
  let d = '';
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const v1: [number, number] = [p0[0] - p1[0], p0[1] - p1[1]];
    const v2: [number, number] = [p2[0] - p1[0], p2[1] - p1[1]];
    const l1 = Math.hypot(v1[0], v1[1]) || 1;
    const l2 = Math.hypot(v2[0], v2[1]) || 1;
    const r = Math.min(p1[2] ?? defaultRadius, l1 / 2, l2 / 2);
    const a: [number, number] = [p1[0] + (v1[0] / l1) * r, p1[1] + (v1[1] / l1) * r];
    const b: [number, number] = [p1[0] + (v2[0] / l2) * r, p1[1] + (v2[1] / l2) * r];
    d += `${i === 0 ? 'M' : 'L'}${a[0].toFixed(2)},${a[1].toFixed(2)} Q${p1[0].toFixed(2)},${p1[1].toFixed(2)} ${b[0].toFixed(2)},${b[1].toFixed(2)} `;
  }
  return `${d}Z`;
}

/**
 * Top-center trapezoid logo notch + bottom-center trapezoid tab for the hero frame (DESIGN.md §5 & §14).
 */
export function getHeroClipPath(
  width: number,
  totalHeight: number,
  mobile: boolean,
  tabOverride?: number
): string {
  if (width <= 0 || totalHeight <= 0) return 'none';
  const tab = tabOverride ?? (mobile ? 26 : 38);
  const h = totalHeight - tab;
  const cx = width / 2;
  const nTop = mobile ? Math.min(156, width * 0.44) : Math.min(168, width * 0.16);
  const nBot = Math.max(82, nTop - 48);
  const nDepth = mobile ? 34 : 40;
  const inset = width * (mobile ? 0.24 : 0.13);
  const run = width * (mobile ? 0.06 : 0.035);

  const pts: PolygonPoint[] = [
    [0, 0, 24],
    [cx - nTop / 2, 0, 8],
    [cx - nBot / 2, nDepth, 10],
    [cx + nBot / 2, nDepth, 10],
    [cx + nTop / 2, 0, 8],
    [width, 0, 24],
    [width, h, 18],
    [width - inset + run, h, 10],
    [width - inset, totalHeight, 14],
    [inset, totalHeight, 14],
    [inset - run, h, 10],
    [0, h, 18],
  ];
  return `path('${roundedPolygon(pts)}')`;
}

/**
 * Feature card silhouette with ~20px chamfered corners and a subtle bottom-center tab (DESIGN.md §5.3 & §6.7).
 */
export function getFeatureCardClipPath(width: number, height: number): string {
  if (width <= 0 || height <= 0) return 'none';
  const c = 18;
  const tabH = 12;
  const bodyH = height - tabH;
  const tabHalf = Math.min(width * 0.24, 96);
  const shoulder = 16;
  const cx = width / 2;

  const pts: PolygonPoint[] = [
    [c, 0, 6],
    [width - c, 0, 6],
    [width, c, 6],
    [width, bodyH - c, 6],
    [width - c, bodyH, 6],
    [cx + tabHalf + shoulder, bodyH, 6],
    [cx + tabHalf, height, 8],
    [cx - tabHalf, height, 8],
    [cx - tabHalf - shoulder, bodyH, 6],
    [c, bodyH, 6],
    [0, bodyH - c, 6],
    [0, c, 6],
  ];
  return `path('${roundedPolygon(pts, 6)}')`;
}

/**
 * Small chamfered UI tile / CTA clip-path (single diagonal corner cut).
 */
export function getChamferedClipPath(
  width: number,
  height: number,
  cutCorner: 'top-left' | 'top-right',
  cutSize = 12
): string {
  if (width <= 0 || height <= 0) return 'none';
  const r = 10;
  const pts: PolygonPoint[] =
    cutCorner === 'top-right'
      ? [
          [0, 0, r],
          [width - cutSize, 0, 4],
          [width, cutSize, 4],
          [width, height, r],
          [0, height, r],
        ]
      : [
          [cutSize, 0, 4],
          [width, 0, r],
          [width, height, r],
          [0, height, r],
          [0, cutSize, 4],
        ];
  return `path('${roundedPolygon(pts, r)}')`;
}
