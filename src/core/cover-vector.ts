import { newId } from './manuscript';
import type {
  CoverPathLayer,
  CoverPathPoint,
  CoverPathSubpath,
  CoverShapeLayer,
} from './types';

export interface Vec2 {
  x: number;
  y: number;
}

const EPS = 1e-6;
const KAPPA = 0.5522847498;

export function getInHandle(pt: CoverPathPoint): { xPct: number; yPct: number } {
  return {
    xPct: typeof pt.inXPct === 'number' && Number.isFinite(pt.inXPct) ? pt.inXPct : pt.xPct,
    yPct: typeof pt.inYPct === 'number' && Number.isFinite(pt.inYPct) ? pt.inYPct : pt.yPct,
  };
}

export function getOutHandle(pt: CoverPathPoint): { xPct: number; yPct: number } {
  return {
    xPct: typeof pt.outXPct === 'number' && Number.isFinite(pt.outXPct) ? pt.outXPct : pt.xPct,
    yPct: typeof pt.outYPct === 'number' && Number.isFinite(pt.outYPct) ? pt.outYPct : pt.yPct,
  };
}

export function pointHasHandles(pt: CoverPathPoint): boolean {
  const ih = getInHandle(pt);
  const oh = getOutHandle(pt);
  return (
    Math.hypot(ih.xPct - pt.xPct, ih.yPct - pt.yPct) > 0.01 ||
    Math.hypot(oh.xPct - pt.xPct, oh.yPct - pt.yPct) > 0.01
  );
}

export function evalCubicBezier(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const u = 1 - t;
  const uu = u * u;
  const tt = t * t;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
  };
}

function segmentHasCurve(a: CoverPathPoint, b: CoverPathPoint): boolean {
  const outA = getOutHandle(a);
  const inB = getInHandle(b);
  return (
    Math.hypot(outA.xPct - a.xPct, outA.yPct - a.yPct) > 0.01 ||
    Math.hypot(inB.xPct - b.xPct, inB.yPct - b.yPct) > 0.01
  );
}

function serializeSubpathD(
  points: CoverPathPoint[],
  closed: boolean,
  scaleX: number,
  scaleY: number,
  offsetX: number,
  offsetY: number,
): string {
  if (points.length === 0) return '';
  const tx = (v: number) => (offsetX + (v / 100) * scaleX).toFixed(2);
  const ty = (v: number) => (offsetY + (v / 100) * scaleY).toFixed(2);

  const parts: string[] = [`M ${tx(points[0].xPct)} ${ty(points[0].yPct)}`];
  const segCount = closed ? points.length : points.length - 1;
  for (let i = 0; i < segCount; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    if (segmentHasCurve(a, b)) {
      const outA = getOutHandle(a);
      const inB = getInHandle(b);
      parts.push(
        `C ${tx(outA.xPct)} ${ty(outA.yPct)}, ${tx(inB.xPct)} ${ty(inB.yPct)}, ${tx(b.xPct)} ${ty(b.yPct)}`,
      );
    } else if (i < points.length - 1) {
      parts.push(`L ${tx(b.xPct)} ${ty(b.yPct)}`);
    } else if (closed) {
      // Closed straight final edge handled by Z cleanly
    }
  }
  if (closed) parts.push('Z');
  return parts.join(' ');
}

export function buildSvgPathD(
  points: CoverPathPoint[],
  closed: boolean,
  subpaths?: CoverPathSubpath[],
  scaleX = 100,
  scaleY = 100,
  offsetX = 0,
  offsetY = 0,
): string {
  const out: string[] = [];
  const mainD = serializeSubpathD(points, closed, scaleX, scaleY, offsetX, offsetY);
  if (mainD) out.push(mainD);
  if (subpaths) {
    for (const sp of subpaths) {
      const subD = serializeSubpathD(sp.points, sp.closed, scaleX, scaleY, offsetX, offsetY);
      if (subD) out.push(subD);
    }
  }
  return out.join(' ');
}

export function sampleContourPoints(
  points: CoverPathPoint[],
  closed: boolean,
  samplesPerSeg = 16,
): Vec2[] {
  if (points.length === 0) return [];
  if (points.length === 1) return [{ x: points[0].xPct, y: points[0].yPct }];
  const sampled: Vec2[] = [{ x: points[0].xPct, y: points[0].yPct }];
  const segCount = closed ? points.length : points.length - 1;
  for (let i = 0; i < segCount; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    if (segmentHasCurve(a, b)) {
      const outA = getOutHandle(a);
      const inB = getInHandle(b);
      for (let s = 1; s <= samplesPerSeg; s++) {
        const t = s / samplesPerSeg;
        if (closed && i === segCount - 1 && s === samplesPerSeg) continue;
        sampled.push(
          evalCubicBezier(
            { x: a.xPct, y: a.yPct },
            { x: outA.xPct, y: outA.yPct },
            { x: inB.xPct, y: inB.yPct },
            { x: b.xPct, y: b.yPct },
            t,
          ),
        );
      }
    } else if (!(closed && i === segCount - 1)) {
      sampled.push({ x: b.xPct, y: b.yPct });
    }
  }
  return sampled;
}

export function computePathBounds(
  layer: Pick<CoverPathLayer, 'points' | 'closed' | 'subpaths'>,
): { left: number; top: number; width: number; height: number; cx: number; cy: number } {
  const allPts: Vec2[] = [];
  const collectContour = (pts: CoverPathPoint[], closed: boolean) => {
    for (const v of sampleContourPoints(pts, closed, 12)) allPts.push(v);
  };
  collectContour(layer.points, layer.closed);
  if (layer.subpaths) {
    for (const sp of layer.subpaths) collectContour(sp.points, sp.closed);
  }
  if (allPts.length === 0) {
    return { left: 50, top: 50, width: 10, height: 10, cx: 50, cy: 50 };
  }
  let minX = allPts[0].x;
  let minY = allPts[0].y;
  let maxX = allPts[0].x;
  let maxY = allPts[0].y;
  for (let i = 1; i < allPts.length; i++) {
    const p = allPts[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const width = Math.max(0.5, maxX - minX);
  const height = Math.max(0.5, maxY - minY);
  return {
    left: minX,
    top: minY,
    width,
    height,
    cx: minX + width / 2,
    cy: minY + height / 2,
  };
}

function mapPathPoints(
  layer: CoverPathLayer,
  fn: (pt: CoverPathPoint) => CoverPathPoint,
): CoverPathLayer {
  return {
    ...layer,
    points: layer.points.map(fn),
    subpaths: layer.subpaths?.map((sp) => ({
      ...sp,
      points: sp.points.map(fn),
    })),
  };
}

export function translatePathLayer(
  layer: CoverPathLayer,
  dxPct: number,
  dyPct: number,
): CoverPathLayer {
  return mapPathPoints(layer, (pt) => ({
    ...pt,
    xPct: Number((pt.xPct + dxPct).toFixed(3)),
    yPct: Number((pt.yPct + dyPct).toFixed(3)),
    inXPct: pt.inXPct !== undefined ? Number((pt.inXPct + dxPct).toFixed(3)) : undefined,
    inYPct: pt.inYPct !== undefined ? Number((pt.inYPct + dyPct).toFixed(3)) : undefined,
    outXPct: pt.outXPct !== undefined ? Number((pt.outXPct + dxPct).toFixed(3)) : undefined,
    outYPct: pt.outYPct !== undefined ? Number((pt.outYPct + dyPct).toFixed(3)) : undefined,
  }));
}

export function scalePathLayerToBounds(
  layer: CoverPathLayer,
  nextLeft: number,
  nextTop: number,
  nextWidth: number,
  nextHeight: number,
): CoverPathLayer {
  const b = computePathBounds(layer);
  const sx = Math.max(0.05, nextWidth) / Math.max(0.5, b.width);
  const sy = Math.max(0.05, nextHeight) / Math.max(0.5, b.height);
  const mapX = (x: number) => Number((nextLeft + (x - b.left) * sx).toFixed(3));
  const mapY = (y: number) => Number((nextTop + (y - b.top) * sy).toFixed(3));
  return mapPathPoints(layer, (pt) => ({
    ...pt,
    xPct: mapX(pt.xPct),
    yPct: mapY(pt.yPct),
    inXPct: pt.inXPct !== undefined ? mapX(pt.inXPct) : undefined,
    inYPct: pt.inYPct !== undefined ? mapY(pt.inYPct) : undefined,
    outXPct: pt.outXPct !== undefined ? mapX(pt.outXPct) : undefined,
    outYPct: pt.outYPct !== undefined ? mapY(pt.outYPct) : undefined,
  }));
}

export function flipPathLayer(layer: CoverPathLayer, axis: 'h' | 'v'): CoverPathLayer {
  const b = computePathBounds(layer);
  const fx = (x: number) => (axis === 'h' ? Number((b.cx * 2 - x).toFixed(3)) : x);
  const fy = (y: number) => (axis === 'v' ? Number((b.cy * 2 - y).toFixed(3)) : y);
  return mapPathPoints(layer, (pt) => ({
    ...pt,
    xPct: fx(pt.xPct),
    yPct: fy(pt.yPct),
    inXPct: pt.inXPct !== undefined ? fx(pt.inXPct) : undefined,
    inYPct: pt.inYPct !== undefined ? fy(pt.inYPct) : undefined,
    outXPct: pt.outXPct !== undefined ? fx(pt.outXPct) : undefined,
    outYPct: pt.outYPct !== undefined ? fy(pt.outYPct) : undefined,
  }));
}

function reverseContour(points: CoverPathPoint[]): CoverPathPoint[] {
  return [...points].reverse().map((pt) => ({
    ...pt,
    inXPct: pt.outXPct,
    inYPct: pt.outYPct,
    outXPct: pt.inXPct,
    outYPct: pt.inYPct,
  }));
}

export function reversePathDirection(layer: CoverPathLayer): CoverPathLayer {
  return {
    ...layer,
    points: reverseContour(layer.points),
    subpaths: layer.subpaths?.map((sp) => ({ ...sp, points: reverseContour(sp.points) })),
  };
}

export function autoSmoothCatmullRom(
  points: CoverPathPoint[],
  closed: boolean,
  tension = 0.25,
): CoverPathPoint[] {
  const n = points.length;
  if (n < 2) return points.map((p) => ({ ...p }));
  const factor = Math.max(0.05, Math.min(0.65, tension));

  return points.map((pt, i) => {
    if (pt.pointType === 'corner') {
      return {
        xPct: pt.xPct,
        yPct: pt.yPct,
        pointType: 'corner',
      };
    }
    const prev = i > 0 ? points[i - 1] : closed ? points[n - 1] : pt;
    const next = i < n - 1 ? points[i + 1] : closed ? points[0] : pt;

    if (!closed && (i === 0 || i === n - 1)) {
      const dx = (next.xPct - prev.xPct) * factor;
      const dy = (next.yPct - prev.yPct) * factor;
      return {
        ...pt,
        pointType: pt.pointType ?? 'smooth',
        inXPct: i === 0 ? pt.xPct : Number((pt.xPct - dx).toFixed(3)),
        inYPct: i === 0 ? pt.yPct : Number((pt.yPct - dy).toFixed(3)),
        outXPct: i === n - 1 ? pt.xPct : Number((pt.xPct + dx).toFixed(3)),
        outYPct: i === n - 1 ? pt.yPct : Number((pt.yPct + dy).toFixed(3)),
      };
    }

    const vx = next.xPct - prev.xPct;
    const vy = next.yPct - prev.yPct;
    const dPrev = Math.hypot(pt.xPct - prev.xPct, pt.yPct - prev.yPct);
    const dNext = Math.hypot(next.xPct - pt.xPct, next.yPct - pt.yPct);
    const span = Math.max(EPS, dPrev + dNext);
    const dirLen = Math.hypot(vx, vy);
    if (dirLen < EPS) return { ...pt };

    const ux = vx / dirLen;
    const uy = vy / dirLen;
    const inLen = (dPrev / span) * dirLen * factor;
    const outLen = (dNext / span) * dirLen * factor;

    return {
      ...pt,
      pointType: pt.pointType ?? 'smooth',
      inXPct: Number((pt.xPct - ux * inLen).toFixed(3)),
      inYPct: Number((pt.yPct - uy * inLen).toFixed(3)),
      outXPct: Number((pt.xPct + ux * outLen).toFixed(3)),
      outYPct: Number((pt.yPct + uy * outLen).toFixed(3)),
    };
  });
}

function perpDistance(pt: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < EPS) return Math.hypot(pt.x - a.x, pt.y - a.y);
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq));
  return Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy));
}

function douglasPeucker(pts: Vec2[], tolerance: number): Vec2[] {
  if (pts.length <= 2) return pts;
  let maxDist = 0;
  let maxIdx = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = perpDistance(pts[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }
  if (maxDist > tolerance) {
    const left = douglasPeucker(pts.slice(0, maxIdx + 1), tolerance);
    const right = douglasPeucker(pts.slice(maxIdx), tolerance);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

export function fitFreehandPointsToBezier(
  raw: Array<{ xPct: number; yPct: number }>,
  closed: boolean,
  smoothing = 0.55,
): CoverPathPoint[] {
  if (raw.length <= 2) {
    return raw.map((p) => ({ xPct: p.xPct, yPct: p.yPct, pointType: 'smooth' as const }));
  }
  const vecs = raw.map((p) => ({ x: p.xPct, y: p.yPct }));
  const tol = 0.35 + Math.max(0, Math.min(1, smoothing)) * 2.4;
  const simplified = douglasPeucker(vecs, tol);
  const base: CoverPathPoint[] = simplified.map((p) => ({
    xPct: Number(p.x.toFixed(3)),
    yPct: Number(p.y.toFixed(3)),
    pointType: 'smooth',
  }));
  return autoSmoothCatmullRom(base, closed, 0.28);
}

export function simplifyPathLayer(layer: CoverPathLayer, tolerancePct = 1.2): CoverPathLayer {
  const sampled = sampleContourPoints(layer.points, layer.closed, 10);
  const reduced = douglasPeucker(sampled, Math.max(0.15, tolerancePct));
  const nextPts: CoverPathPoint[] = reduced.map((p) => ({
    xPct: Number(p.x.toFixed(3)),
    yPct: Number(p.y.toFixed(3)),
    pointType: 'smooth',
  }));
  return {
    ...layer,
    points: autoSmoothCatmullRom(nextPts, layer.closed, 0.28),
  };
}

export function findNearestSegmentOnPath(
  points: CoverPathPoint[],
  closed: boolean,
  targetX: number,
  targetY: number,
): { segIndex: number; t: number; distance: number; xPct: number; yPct: number } | null {
  if (points.length < 2) return null;
  const segCount = closed ? points.length : points.length - 1;
  let best: { segIndex: number; t: number; distance: number; xPct: number; yPct: number } | null = null;
  const steps = 28;
  for (let i = 0; i < segCount; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const outA = getOutHandle(a);
    const inB = getInHandle(b);
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const pos = segmentHasCurve(a, b)
        ? evalCubicBezier(
            { x: a.xPct, y: a.yPct },
            { x: outA.xPct, y: outA.yPct },
            { x: inB.xPct, y: inB.yPct },
            { x: b.xPct, y: b.yPct },
            t,
          )
        : { x: a.xPct + (b.xPct - a.xPct) * t, y: a.yPct + (b.yPct - a.yPct) * t };
      const dist = Math.hypot(pos.x - targetX, pos.y - targetY);
      if (!best || dist < best.distance) {
        best = { segIndex: i, t, distance: dist, xPct: pos.x, yPct: pos.y };
      }
    }
  }
  return best;
}

export function subdivideCubicSegment(
  points: CoverPathPoint[],
  closed: boolean,
  segIndex: number,
  t: number,
): CoverPathPoint[] {
  const n = points.length;
  if (n < 2) return points.map((p) => ({ ...p }));
  const segCount = closed ? n : n - 1;
  if (segIndex < 0 || segIndex >= segCount) return points.map((p) => ({ ...p }));
  const tc = Math.max(0.02, Math.min(0.98, t));
  const nextIdx = (segIndex + 1) % n;

  const p0 = { x: points[segIndex].xPct, y: points[segIndex].yPct };
  const h0 = getOutHandle(points[segIndex]);
  const p1 = { x: h0.xPct, y: h0.yPct };
  const h1 = getInHandle(points[nextIdx]);
  const p2 = { x: h1.xPct, y: h1.yPct };
  const p3 = { x: points[nextIdx].xPct, y: points[nextIdx].yPct };

  const lerp = (a: Vec2, b: Vec2): Vec2 => ({
    x: a.x + (b.x - a.x) * tc,
    y: a.y + (b.y - a.y) * tc,
  });

  // De Casteljau split preserves exact cubic curve shape
  const q0 = lerp(p0, p1);
  const q1 = lerp(p1, p2);
  const q2 = lerp(p2, p3);
  const r0 = lerp(q0, q1);
  const r1 = lerp(q1, q2);
  const s = lerp(r0, r1);

  const out = points.map((p) => ({ ...p }));
  out[segIndex] = {
    ...out[segIndex],
    outXPct: Number(q0.x.toFixed(3)),
    outYPct: Number(q0.y.toFixed(3)),
  };
  out[nextIdx] = {
    ...out[nextIdx],
    inXPct: Number(q2.x.toFixed(3)),
    inYPct: Number(q2.y.toFixed(3)),
  };
  const inserted: CoverPathPoint = {
    xPct: Number(s.x.toFixed(3)),
    yPct: Number(s.y.toFixed(3)),
    inXPct: Number(r0.x.toFixed(3)),
    inYPct: Number(r0.y.toFixed(3)),
    outXPct: Number(r1.x.toFixed(3)),
    outYPct: Number(r1.y.toFixed(3)),
    pointType: 'smooth',
  };
  out.splice(segIndex + 1, 0, inserted);
  return out;
}

export function splitPathAtAnchor(layer: CoverPathLayer, anchorIndex: number): CoverPathLayer[] {
  const n = layer.points.length;
  if (n < 2 || anchorIndex < 0 || anchorIndex >= n) return [{ ...layer }];
  if (layer.closed) {
    const rotated: CoverPathPoint[] = [];
    for (let i = 0; i < n; i++) {
      rotated.push({ ...layer.points[(anchorIndex + i) % n] });
    }
    const endCopy = { ...rotated[0], pointType: 'corner' as const, outXPct: rotated[0].xPct, outYPct: rotated[0].yPct };
    rotated[0] = { ...rotated[0], pointType: 'corner', inXPct: rotated[0].xPct, inYPct: rotated[0].yPct };
    rotated.push(endCopy);
    return [
      {
        ...layer,
        closed: false,
        fillColor: 'transparent',
        points: rotated,
      },
    ];
  }
  if (anchorIndex === 0 || anchorIndex === n - 1) return [{ ...layer }];
  const firstPts = layer.points.slice(0, anchorIndex + 1).map((p) => ({ ...p }));
  const secondPts = layer.points.slice(anchorIndex).map((p) => ({ ...p }));
  return [
    { ...layer, points: firstPts },
    { ...layer, id: newId('cpl'), name: `${layer.name} Cut`, points: secondPts },
  ];
}

export function joinTwoOpenPaths(a: CoverPathLayer, b: CoverPathLayer): CoverPathLayer {
  const pa = a.points.map((p) => ({ ...p }));
  const pb = b.points.map((p) => ({ ...p }));
  if (pa.length === 0) return { ...b };
  if (pb.length === 0) return { ...a };
  const aStart = pa[0];
  const aEnd = pa[pa.length - 1];
  const bStart = pb[0];
  const bEnd = pb[pb.length - 1];
  const dEndStart = Math.hypot(aEnd.xPct - bStart.xPct, aEnd.yPct - bStart.yPct);
  const dEndEnd = Math.hypot(aEnd.xPct - bEnd.xPct, aEnd.yPct - bEnd.yPct);
  const dStartStart = Math.hypot(aStart.xPct - bStart.xPct, aStart.yPct - bStart.yPct);
  const dStartEnd = Math.hypot(aStart.xPct - bEnd.xPct, aStart.yPct - bEnd.yPct);
  const minD = Math.min(dEndStart, dEndEnd, dStartStart, dStartEnd);

  let merged: CoverPathPoint[];
  if (minD === dEndStart) merged = [...pa, ...pb];
  else if (minD === dEndEnd) merged = [...pa, ...reverseContour(pb)];
  else if (minD === dStartEnd) merged = [...pb, ...pa];
  else merged = [...reverseContour(pa), ...pb];

  return {
    ...a,
    id: newId('cpl'),
    name: `${a.name} + ${b.name}`.slice(0, 34),
    closed: false,
    points: merged,
  };
}

function contourSignedArea(pts: Vec2[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

export function offsetPathLayer(layer: CoverPathLayer, deltaPct: number): CoverPathLayer {
  const contour = sampleContourPoints(layer.points, layer.closed, 10);
  if (contour.length < 3) return { ...layer };
  const ccwSign = contourSignedArea(contour) >= 0 ? -1 : 1;
  const n = contour.length;
  const offsetPts: CoverPathPoint[] = [];

  for (let i = 0; i < n; i++) {
    const prev = contour[(i - 1 + n) % n];
    const curr = contour[i];
    const next = contour[(i + 1) % n];
    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const l1 = Math.max(EPS, Math.hypot(v1x, v1y));
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const l2 = Math.max(EPS, Math.hypot(v2x, v2y));

    const n1x = (v1y / l1) * ccwSign;
    const n1y = (-v1x / l1) * ccwSign;
    const n2x = (v2y / l2) * ccwSign;
    const n2y = (-v2x / l2) * ccwSign;
    const mx = n1x + n2x;
    const my = n1y + n2y;
    const mLen = Math.hypot(mx, my);
    if (mLen < 0.05) {
      offsetPts.push({
        xPct: Number((curr.x + n1x * deltaPct).toFixed(3)),
        yPct: Number((curr.y + n1y * deltaPct).toFixed(3)),
        pointType: 'corner',
      });
    } else {
      const cosHalf = Math.max(0.35, Math.min(1, (mx / mLen) * n1x + (my / mLen) * n1y));
      const scale = Math.max(-4, Math.min(4, 1 / cosHalf));
      offsetPts.push({
        xPct: Number((curr.x + (mx / mLen) * deltaPct * scale).toFixed(3)),
        yPct: Number((curr.y + (my / mLen) * deltaPct * scale).toFixed(3)),
        pointType: 'corner',
      });
    }
  }
  return {
    ...layer,
    points: douglasPeucker(
      offsetPts.map((p) => ({ x: p.xPct, y: p.yPct })),
      0.15,
    ).map((p) => ({ xPct: Number(p.x.toFixed(3)), yPct: Number(p.y.toFixed(3)), pointType: 'corner' as const })),
    subpaths: undefined,
  };
}

export function outlineStrokeToPath(layer: CoverPathLayer, strokePctWidth?: number): CoverPathLayer {
  const contour = sampleContourPoints(layer.points, layer.closed, 12);
  if (contour.length < 2) return { ...layer };
  const halfW = (strokePctWidth ?? Math.max(0.8, layer.strokeWidth * 0.45)) * 0.5;
  if (layer.closed && contour.length >= 3) {
    const outer = offsetPathLayer(layer, halfW);
    const inner = offsetPathLayer(layer, -halfW);
    return {
      ...layer,
      id: newId('cpl'),
      name: `${layer.name} Outline`,
      closed: true,
      fillRule: 'evenodd',
      fillColor: layer.strokeColor && layer.strokeColor !== 'transparent' ? layer.strokeColor : layer.fillColor,
      strokeWidth: 0,
      points: outer.points,
      subpaths: [{ points: reverseContour(inner.points), closed: true }],
    };
  }
  const leftSide: CoverPathPoint[] = [];
  const rightSide: CoverPathPoint[] = [];
  for (let i = 0; i < contour.length; i++) {
    const a = contour[Math.max(0, i - 1)];
    const b = contour[Math.min(contour.length - 1, i + 1)];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.max(EPS, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    leftSide.push({ xPct: Number((contour[i].x + nx * halfW).toFixed(3)), yPct: Number((contour[i].y + ny * halfW).toFixed(3)), pointType: 'corner' });
    rightSide.push({ xPct: Number((contour[i].x - nx * halfW).toFixed(3)), yPct: Number((contour[i].y - ny * halfW).toFixed(3)), pointType: 'corner' });
  }
  return {
    ...layer,
    id: newId('cpl'),
    name: `${layer.name} Outline`,
    closed: true,
    fillColor: layer.strokeColor && layer.strokeColor !== 'transparent' ? layer.strokeColor : '#c7a97b',
    strokeWidth: 0,
    points: [...leftSide, ...rightSide.reverse()],
    subpaths: undefined,
  };
}

function makeCircleContour(cx: number, cy: number, rx: number, ry: number): CoverPathPoint[] {
  const ox = rx * KAPPA;
  const oy = ry * KAPPA;
  return [
    { xPct: cx, yPct: cy - ry, inXPct: cx - ox, inYPct: cy - ry, outXPct: cx + ox, outYPct: cy - ry, pointType: 'symmetric' },
    { xPct: cx + rx, yPct: cy, inXPct: cx + rx, inYPct: cy - oy, outXPct: cx + rx, outYPct: cy + oy, pointType: 'symmetric' },
    { xPct: cx, yPct: cy + ry, inXPct: cx + ox, inYPct: cy + ry, outXPct: cx - ox, outYPct: cy + ry, pointType: 'symmetric' },
    { xPct: cx - rx, yPct: cy, inXPct: cx - rx, inYPct: cy + oy, outXPct: cx - rx, outYPct: cy - oy, pointType: 'symmetric' },
  ];
}

function makeRoundedRectContour(cx: number, cy: number, hw: number, hh: number, rx: number, ry: number): CoverPathPoint[] {
  if (rx <= 0.1 || ry <= 0.1) {
    return [
      { xPct: cx - hw, yPct: cy - hh, pointType: 'corner' },
      { xPct: cx + hw, yPct: cy - hh, pointType: 'corner' },
      { xPct: cx + hw, yPct: cy + hh, pointType: 'corner' },
      { xPct: cx - hw, yPct: cy + hh, pointType: 'corner' },
    ];
  }
  const kx = rx * KAPPA;
  const ky = ry * KAPPA;
  return [
    { xPct: cx - hw + rx, yPct: cy - hh, inXPct: cx - hw + rx - kx, inYPct: cy - hh, outXPct: cx - hw + rx, outYPct: cy - hh, pointType: 'corner' },
    { xPct: cx + hw - rx, yPct: cy - hh, inXPct: cx + hw - rx, inYPct: cy - hh, outXPct: cx + hw - rx + kx, outYPct: cy - hh, pointType: 'corner' },
    { xPct: cx + hw, yPct: cy - hh + ry, inXPct: cx + hw, inYPct: cy - hh + ry - ky, outXPct: cx + hw, outYPct: cy - hh + ry, pointType: 'corner' },
    { xPct: cx + hw, yPct: cy + hh - ry, inXPct: cx + hw, inYPct: cy + hh - ry, outXPct: cx + hw, outYPct: cy + hh - ry + ky, pointType: 'corner' },
    { xPct: cx + hw - rx, yPct: cy + hh, inXPct: cx + hw - rx + kx, inYPct: cy + hh, outXPct: cx + hw - rx, outYPct: cy + hh, pointType: 'corner' },
    { xPct: cx - hw + rx, yPct: cy + hh, inXPct: cx - hw + rx, inYPct: cy + hh, outXPct: cx - hw + rx - kx, outYPct: cy + hh, pointType: 'corner' },
    { xPct: cx - hw, yPct: cy + hh - ry, inXPct: cx - hw, inYPct: cy + hh - ry + ky, outXPct: cx - hw, outYPct: cy + hh - ry, pointType: 'corner' },
    { xPct: cx - hw, yPct: cy - hh + ry, inXPct: cx - hw, inYPct: cy - hh + ry, outXPct: cx - hw, outYPct: cy - hh + ry - ky, pointType: 'corner' },
  ];
}

function transformContourPt(
  pt: CoverPathPoint,
  cx: number,
  cy: number,
  rotRad: number,
  flipX: boolean,
  flipY: boolean,
): CoverPathPoint {
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);
  const xform = (x: number, y: number): Vec2 => {
    const lx = (x - cx) * (flipX ? -1 : 1);
    const ly = (y - cy) * (flipY ? -1 : 1);
    return {
      x: Number((cx + lx * cosR - ly * sinR).toFixed(3)),
      y: Number((cy + lx * sinR + ly * cosR).toFixed(3)),
    };
  };
  const base = xform(pt.xPct, pt.yPct);
  const ih = pt.inXPct !== undefined && pt.inYPct !== undefined ? xform(pt.inXPct, pt.inYPct) : undefined;
  const oh = pt.outXPct !== undefined && pt.outYPct !== undefined ? xform(pt.outXPct, pt.outYPct) : undefined;
  return {
    xPct: base.x,
    yPct: base.y,
    inXPct: ih?.x,
    inYPct: ih?.y,
    outXPct: oh?.x,
    outYPct: oh?.y,
    pointType: pt.pointType,
  };
}

export function convertShapeToPathLayer(s: CoverShapeLayer): CoverPathLayer {
  const cx = s.xPct;
  const cy = s.yPct;
  const hw = s.widthPct / 2;
  const hh = s.shape === 'line' ? 0 : s.heightPct / 2;
  let points: CoverPathPoint[] = [];
  let subpaths: CoverPathSubpath[] | undefined;
  let closed = true;
  let fillRule: 'nonzero' | 'evenodd' = 'nonzero';
  const pt = (x: number, y: number): CoverPathPoint => ({ xPct: x, yPct: y, pointType: 'corner' });

  if (s.shape === 'line') {
    closed = false;
    points = [pt(cx - hw, cy), pt(cx + hw, cy)];
  } else if (s.shape === 'circle') {
    points = makeCircleContour(cx, cy, hw, hh);
  } else if (s.shape === 'rounded-rect' || s.shape === 'badge') {
    const radPct = s.shape === 'badge' ? Math.min(hw, hh) : Math.min(hw, hh, Math.max(0, s.cornerRadius || 0) * 0.35);
    points = makeRoundedRectContour(cx, cy, hw, hh, radPct, Math.min(hh, radPct * 0.72));
  } else if (s.shape === 'double-frame') {
    fillRule = 'evenodd';
    points = makeRoundedRectContour(cx, cy, hw, hh, 0, 0);
    subpaths = [{ points: reverseContour(makeRoundedRectContour(cx, cy, Math.max(2, hw * 0.88), Math.max(2, hh * 0.88), 0, 0)), closed: true }];
  } else if (s.shape === 'triangle') {
    points = [pt(cx, cy - hh), pt(cx + hw, cy + hh), pt(cx - hw, cy + hh)];
  } else if (s.shape === 'diamond') {
    points = [pt(cx, cy - hh), pt(cx + hw, cy), pt(cx, cy + hh), pt(cx - hw, cy)];
  } else if (s.shape === 'parallelogram') {
    const sk = hw * 0.32;
    points = [pt(cx - hw + sk, cy - hh), pt(cx + hw, cy - hh), pt(cx + hw - sk, cy + hh), pt(cx - hw, cy + hh)];
  } else if (s.shape === 'cross') {
    const aw = hw * 0.34;
    const ah = hh * 0.34;
    points = [
      pt(cx - aw, cy - hh), pt(cx + aw, cy - hh), pt(cx + aw, cy - ah),
      pt(cx + hw, cy - ah), pt(cx + hw, cy + ah), pt(cx + aw, cy + ah),
      pt(cx + aw, cy + hh), pt(cx - aw, cy + hh), pt(cx - aw, cy + ah),
      pt(cx - hw, cy + ah), pt(cx - hw, cy - ah), pt(cx - aw, cy - ah),
    ];
  } else if (s.shape === 'octagon') {
    const ox = hw * 0.42;
    const oy = hh * 0.42;
    points = [
      pt(cx - ox, cy - hh), pt(cx + ox, cy - hh),
      pt(cx + hw, cy - oy), pt(cx + hw, cy + oy),
      pt(cx + ox, cy + hh), pt(cx - ox, cy + hh),
      pt(cx - hw, cy + oy), pt(cx - hw, cy - oy),
    ];
  } else if (s.shape === 'plaque') {
    const nx = Math.min(hw * 0.25, 6);
    const ny = Math.min(hh * 0.25, 6);
    points = [
      pt(cx - hw + nx, cy - hh), pt(cx + hw - nx, cy - hh),
      pt(cx + hw, cy - hh + ny), pt(cx + hw, cy + hh - ny),
      pt(cx + hw - nx, cy + hh), pt(cx - hw + nx, cy + hh),
      pt(cx - hw, cy + hh - ny), pt(cx - hw, cy - hh + ny),
    ];
  } else if (s.shape === 'ribbon') {
    const n = hw * 0.22;
    points = [pt(cx - hw, cy - hh), pt(cx + hw, cy - hh), pt(cx + hw - n, cy), pt(cx + hw, cy + hh), pt(cx - hw, cy + hh), pt(cx - hw + n, cy)];
  } else if (s.shape === 'arrow') {
    const sh = hh * 0.42;
    const hs = hw * 0.28;
    points = [pt(cx - hw, cy - sh), pt(cx + hs, cy - sh), pt(cx + hs, cy - hh), pt(cx + hw, cy), pt(cx + hs, cy + hh), pt(cx + hs, cy + sh), pt(cx - hw, cy + sh)];
  } else if (s.shape === 'arch') {
    const bodyTop = cy - hh * 0.2;
    const archH = Math.max(4, bodyTop - (cy - hh));
    points = [
      pt(cx - hw, cy + hh),
      { xPct: cx - hw, yPct: bodyTop, outXPct: cx - hw, outYPct: bodyTop - archH * KAPPA, pointType: 'corner' },
      { xPct: cx, yPct: cy - hh, inXPct: cx - hw * KAPPA, inYPct: cy - hh, outXPct: cx + hw * KAPPA, outYPct: cy - hh, pointType: 'symmetric' },
      { xPct: cx + hw, yPct: bodyTop, inXPct: cx + hw, inYPct: bodyTop - archH * KAPPA, pointType: 'corner' },
      pt(cx + hw, cy + hh),
    ];
  } else if (s.shape === 'shield') {
    points = [
      pt(cx - hw, cy - hh),
      pt(cx + hw, cy - hh),
      { xPct: cx + hw, yPct: cy + hh * 0.08, outXPct: cx + hw, outYPct: cy + hh * 0.58, pointType: 'corner' },
      { xPct: cx, yPct: cy + hh, inXPct: cx + hw * 0.55, inYPct: cy + hh * 0.85, outXPct: cx - hw * 0.55, outYPct: cy + hh * 0.85, pointType: 'corner' },
      { xPct: cx - hw, yPct: cy + hh * 0.08, inXPct: cx - hw, inYPct: cy + hh * 0.58, pointType: 'corner' },
    ];
  } else if (s.shape === 'wave') {
    const amp = hh * 0.46;
    const midTop = cy - hh + amp;
    points = [
      pt(cx - hw, cy + hh),
      { xPct: cx - hw, yPct: midTop, outXPct: cx - hw * 0.45, outYPct: cy - hh - amp * 0.45, pointType: 'corner' },
      { xPct: cx, yPct: midTop, inXPct: cx - hw * 0.4, inYPct: cy - hh + amp * 1.4, outXPct: cx + hw * 0.4, outYPct: cy - hh - amp * 0.5, pointType: 'smooth' },
      { xPct: cx + hw, yPct: midTop, inXPct: cx + hw * 0.45, inYPct: cy - hh + amp * 1.5, pointType: 'corner' },
      pt(cx + hw, cy + hh),
    ];
  } else if (s.shape === 'crescent') {
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const ang = -Math.PI * 0.42 + (i / steps) * (Math.PI * 1.65);
      points.push({ xPct: cx + Math.cos(ang) * hw, yPct: cy + Math.sin(ang) * hh, pointType: 'smooth' });
    }
    for (let i = steps; i >= 0; i--) {
      const ang = -Math.PI * 0.42 + (i / steps) * (Math.PI * 1.65);
      points.push({ xPct: cx + hw * 0.34 + Math.cos(ang) * hw * 0.72, yPct: cy - hh * 0.1 + Math.sin(ang) * hh * 0.72, pointType: 'smooth' });
    }
    points = autoSmoothCatmullRom(points, true, 0.25);
  } else if (s.shape === 'star' || s.shape === 'burst' || s.shape === 'polygon') {
    const isPoly = s.shape === 'polygon';
    const spikes = isPoly ? Math.max(3, Math.min(16, s.polygonSides ?? 6)) : s.shape === 'burst' ? Math.max(8, Math.min(24, s.starPoints ?? 12)) : Math.max(3, Math.min(16, s.starPoints ?? 5));
    const total = isPoly ? spikes : spikes * 2;
    const innerR = s.shape === 'burst' ? (s.starInnerRatio ?? 0.68) : (s.starInnerRatio ?? 0.42);
    for (let i = 0; i < total; i++) {
      const ang = (i * Math.PI * 2) / total - Math.PI / 2;
      const mul = !isPoly && i % 2 === 1 ? innerR : 1;
      points.push(pt(cx + Math.cos(ang) * hw * mul, cy + Math.sin(ang) * hh * mul));
    }
  } else {
    points = makeRoundedRectContour(cx, cy, hw, hh, 0, 0);
  }

  const rotRad = ((s.rotationDeg || 0) * Math.PI) / 180;
  const fx = Boolean(s.flipX);
  const fy = Boolean(s.flipY);
  const xformList = (list: CoverPathPoint[]) => list.map((p) => transformContourPt(p, cx, cy, rotRad, fx, fy));

  return {
    id: newId('cpl'),
    face: s.face,
    name: `${s.name} Path`,
    points: xformList(points),
    subpaths: subpaths?.map((sp) => ({ ...sp, points: xformList(sp.points) })),
    closed,
    fillRule,
    strokeColor: s.strokeColor || '#c7a97b',
    strokeWidth: s.strokeWidth ?? 0,
    strokeDash: s.strokeDash ?? 'solid',
    strokeCap: 'round',
    strokeJoin: 'round',
    fillColor: s.fillColor || 'transparent',
    gradientEndColor: s.gradientEndColor,
    gradientMode: s.gradientEndColor ? 'linear' : 'solid',
    gradientAngle: s.gradientAngle ?? 135,
    shadowBlur: s.shadowBlur,
    shadowColor: s.shadowColor,
    opacity: s.opacity,
    blendMode: s.blendMode ?? 'normal',
    rotationDeg: 0,
    visible: s.visible !== false,
    locked: Boolean(s.locked),
    groupId: s.groupId,
    zIndex: s.zIndex ?? 20,
  };
}

// --- Deterministic 2D Planar Arrangement Pathfinder Engine ---

function pointInRing(pt: Vec2, ring: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const yi = ring[i].y;
    const xj = ring[j].x;
    const yj = ring[j].y;
    const intersect = (yi > pt.y) !== (yj > pt.y) && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInPolygonRings(pt: Vec2, rings: Vec2[][]): boolean {
  let hits = 0;
  for (const r of rings) {
    if (pointInRing(pt, r)) hits += 1;
  }
  return hits % 2 === 1;
}

function segmentIntersections(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): number[] {
  const dax = a2.x - a1.x;
  const day = a2.y - a1.y;
  const dbx = b2.x - b1.x;
  const dby = b2.y - b1.y;
  const denom = dax * dby - day * dbx;
  if (Math.abs(denom) < 1e-9) return [];
  const dx = b1.x - a1.x;
  const dy = b1.y - a1.y;
  const ta = (dx * dby - dy * dbx) / denom;
  const tb = (dx * day - dy * dax) / denom;
  if (ta > 1e-5 && ta < 1 - 1e-5 && tb >= -1e-5 && tb <= 1 + 1e-5) {
    return [ta];
  }
  return [];
}

function layerToRings(layer: CoverPathLayer): Vec2[][] {
  const rings: Vec2[][] = [];
  const main = sampleContourPoints(layer.points, true, 16);
  if (main.length >= 3) rings.push(main);
  if (layer.subpaths) {
    for (const sp of layer.subpaths) {
      const sub = sampleContourPoints(sp.points, true, 16);
      if (sub.length >= 3) rings.push(sub);
    }
  }
  return rings;
}

interface DirSeg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

function booleanPair(
  ringsA: Vec2[][],
  ringsB: Vec2[][],
  op: 'unite' | 'subtract' | 'intersect',
): Vec2[][] {
  const allEdgesA: Array<[Vec2, Vec2]> = [];
  const allEdgesB: Array<[Vec2, Vec2]> = [];
  for (const r of ringsA) {
    for (let i = 0; i < r.length; i++) allEdgesA.push([r[i], r[(i + 1) % r.length]]);
  }
  for (const r of ringsB) {
    for (let i = 0; i < r.length; i++) allEdgesB.push([r[i], r[(i + 1) % r.length]]);
  }

  const splitEdgeList = (primary: Array<[Vec2, Vec2]>, against: Array<[Vec2, Vec2]>): Array<[Vec2, Vec2]> => {
    const out: Array<[Vec2, Vec2]> = [];
    for (const [p1, p2] of primary) {
      const ts = [0, 1];
      for (const [q1, q2] of against) {
        for (const t of segmentIntersections(p1, p2, q1, q2)) ts.push(t);
      }
      ts.sort((u, v) => u - v);
      for (let i = 0; i < ts.length - 1; i++) {
        if (ts[i + 1] - ts[i] < 1e-5) continue;
        const sa = { x: p1.x + (p2.x - p1.x) * ts[i], y: p1.y + (p2.y - p1.y) * ts[i] };
        const sb = { x: p1.x + (p2.x - p1.x) * ts[i + 1], y: p1.y + (p2.y - p1.y) * ts[i + 1] };
        if (Math.hypot(sb.x - sa.x, sb.y - sa.y) > 1e-4) out.push([sa, sb]);
      }
    }
    return out;
  };

  const candidates = [...splitEdgeList(allEdgesA, allEdgesB), ...splitEdgeList(allEdgesB, allEdgesA)];
  const insideRegion = (pt: Vec2): boolean => {
    const inA = pointInPolygonRings(pt, ringsA);
    const inB = pointInPolygonRings(pt, ringsB);
    if (op === 'unite') return inA || inB;
    if (op === 'subtract') return inA && !inB;
    return inA && inB;
  };

  const seenSeg = new Set<string>();
  const boundarySegs: DirSeg[] = [];
  const kCoord = (x: number, y: number) => `${Math.round(x * 1000)},${Math.round(y * 1000)}`;

  for (const [p1, p2] of candidates) {
    const k1 = kCoord(p1.x, p1.y);
    const k2 = kCoord(p2.x, p2.y);
    if (k1 === k2) continue;
    const undirKey = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
    if (seenSeg.has(undirKey)) continue;
    seenSeg.add(undirKey);

    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) continue;
    const nx = dy / len;
    const ny = -dx / len;
    const mx = (p1.x + p2.x) * 0.5;
    const my = (p1.y + p2.y) * 0.5;
    const probe = Math.min(0.02, len * 0.15);
    const leftIn = insideRegion({ x: mx + nx * probe, y: my + ny * probe });
    const rightIn = insideRegion({ x: mx - nx * probe, y: my - ny * probe });
    if (leftIn === rightIn) continue;

    if (leftIn) {
      boundarySegs.push({ ax: p1.x, ay: p1.y, bx: p2.x, by: p2.y });
    } else {
      boundarySegs.push({ ax: p2.x, ay: p2.y, bx: p1.x, by: p1.y });
    }
  }

  // Chain directed boundary segments into closed loops
  const outgoing = new Map<string, number[]>();
  boundarySegs.forEach((seg, idx) => {
    const k = kCoord(seg.ax, seg.ay);
    const arr = outgoing.get(k);
    if (arr) arr.push(idx);
    else outgoing.set(k, [idx]);
  });

  const used = new Array<boolean>(boundarySegs.length).fill(false);
  const loops: Vec2[][] = [];

  for (let startIdx = 0; startIdx < boundarySegs.length; startIdx++) {
    if (used[startIdx]) continue;
    used[startIdx] = true;
    const first = boundarySegs[startIdx];
    const startKey = kCoord(first.ax, first.ay);
    const loop: Vec2[] = [{ x: first.ax, y: first.ay }];
    let curX = first.bx;
    let curY = first.by;
    let prevAngle = Math.atan2(first.by - first.ay, first.bx - first.ax);

    for (let guard = 0; guard < boundarySegs.length + 2; guard++) {
      const curKey = kCoord(curX, curY);
      if (curKey === startKey) break;
      loop.push({ x: curX, y: curY });
      const cands = outgoing.get(curKey)?.filter((idx) => !used[idx]) ?? [];
      if (cands.length === 0) break;
      let chosen = cands[0];
      if (cands.length > 1) {
        let bestTurn = Number.POSITIVE_INFINITY;
        const backAng = prevAngle + Math.PI;
        for (const cIdx of cands) {
          const cs = boundarySegs[cIdx];
          const outAng = Math.atan2(cs.by - cs.ay, cs.bx - cs.ax);
          const turn = ((outAng - backAng) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
          if (turn > 1e-4 && turn < bestTurn) {
            bestTurn = turn;
            chosen = cIdx;
          }
        }
      }
      used[chosen] = true;
      const seg = boundarySegs[chosen];
      prevAngle = Math.atan2(seg.by - seg.ay, seg.bx - seg.ax);
      curX = seg.bx;
      curY = seg.by;
    }

    if (loop.length >= 3 && Math.abs(contourSignedArea(loop)) > 0.05) {
      loops.push(douglasPeucker(loop, 0.08));
    }
  }
  return loops;
}

export function performPathfinderBoolean(
  inputs: CoverPathLayer[],
  mode: 'unite' | 'subtract' | 'intersect' | 'exclude',
): CoverPathLayer | null {
  if (inputs.length < 2) return null;
  const base = inputs[0];

  if (mode === 'exclude') {
    const allSubpaths: CoverPathSubpath[] = [];
    for (let i = 1; i < inputs.length; i++) {
      allSubpaths.push({ points: inputs[i].points.map((p) => ({ ...p })), closed: true });
      if (inputs[i].subpaths) {
        for (const sp of inputs[i].subpaths!) {
          allSubpaths.push({ points: sp.points.map((p) => ({ ...p })), closed: true });
        }
      }
    }
    return {
      ...base,
      id: newId('pf'),
      name: `${base.name} Excluded`.slice(0, 34),
      closed: true,
      fillRule: 'evenodd',
      points: base.points.map((p) => ({ ...p })),
      subpaths: [...(base.subpaths ?? []), ...allSubpaths],
      rotationDeg: 0,
      flipX: false,
      flipY: false,
    };
  }

  let accRings = layerToRings(base);
  for (let i = 1; i < inputs.length; i++) {
    const nextRings = layerToRings(inputs[i]);
    if (accRings.length === 0 || nextRings.length === 0) continue;
    accRings = booleanPair(accRings, nextRings, mode);
  }
  if (accRings.length === 0) return null;

  const toPoints = (r: Vec2[]): CoverPathPoint[] =>
    r.map((p) => ({ xPct: Number(p.x.toFixed(3)), yPct: Number(p.y.toFixed(3)), pointType: 'corner' as const }));

  const label = mode === 'unite' ? 'United' : mode === 'subtract' ? 'Subtracted' : 'Intersected';
  return {
    ...base,
    id: newId('pf'),
    name: `${label} Path`,
    closed: true,
    fillRule: 'evenodd',
    points: toPoints(accRings[0]),
    subpaths: accRings.length > 1 ? accRings.slice(1).map((r) => ({ points: toPoints(r), closed: true })) : undefined,
    rotationDeg: 0,
    flipX: false,
    flipY: false,
  };
}
