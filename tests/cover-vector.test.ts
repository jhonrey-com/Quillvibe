import { describe, expect, it } from 'vitest';
import {
  autoSmoothCatmullRom,
  buildSvgPathD,
  computePathBounds,
  convertShapeToPathLayer,
  evalCubicBezier,
  fitFreehandPointsToBezier,
  performPathfinderBoolean,
  scalePathLayerToBounds,
  splitPathAtAnchor,
  subdivideCubicSegment,
  translatePathLayer,
} from '../src/core/cover-vector';
import {
  createPathLayer,
  createShapeLayer,
  renderCoverToVectorSvg,
} from '../src/core/cover';
import { createEmptyBookProject } from '../src/core/library';

describe('Quillvibe Cover Studio bleed & Illustrator vector engine', () => {
  it('handles over-the-board negative and >100% bleed coordinates in path transforms and SVG export', () => {
    const path = createPathLayer(
      'front',
      [
        { xPct: -35, yPct: 15, pointType: 'corner' },
        { xPct: 115, yPct: 15, pointType: 'corner' },
        { xPct: 115, yPct: 120, pointType: 'corner' },
        { xPct: -35, yPct: 120, pointType: 'corner' },
      ],
      { name: 'Bleed Frame', closed: true, strokeColor: '#c7a97b', strokeWidth: 3, fillColor: '#c7a97b' },
    );

    const b0 = computePathBounds(path);
    expect(b0.left).toBe(-35);
    expect(b0.top).toBe(15);
    expect(b0.width).toBe(150);
    expect(b0.height).toBe(105);

    const shifted = translatePathLayer(path, -10, -25);
    const b1 = computePathBounds(shifted);
    expect(b1.left).toBe(-45);
    expect(b1.top).toBe(-10);

    const scaled = scalePathLayerToBounds(shifted, -50, -20, 200, 140);
    const b2 = computePathBounds(scaled);
    expect(b2.left).toBeCloseTo(-50, 2);
    expect(b2.top).toBeCloseTo(-20, 2);
    expect(b2.width).toBeCloseTo(200, 2);
    expect(b2.height).toBeCloseTo(140, 2);

    const proj = createEmptyBookProject('Bleed Test');
    proj.cover!.pathLayers = [scaled];
    const svg = renderCoverToVectorSvg(proj, 1000, 1600);
    expect(svg).toContain('M -500.00 -320.00');
  });

  it('serializes cubic Bezier curves, Catmull-Rom smoothing, freehand fit, de Casteljau split, and Scissors cut', () => {
    const p0 = { x: 10, y: 50 };
    const p1 = { x: 35, y: 10 };
    const p2 = { x: 65, y: 90 };
    const p3 = { x: 90, y: 50 };

    const pts = [
      { xPct: p0.x, yPct: p0.y, outXPct: p1.x, outYPct: p1.y, pointType: 'smooth' as const },
      { xPct: p3.x, yPct: p3.y, inXPct: p2.x, inYPct: p2.y, pointType: 'smooth' as const },
    ];
    const d = buildSvgPathD(pts, false, undefined, 100, 100);
    expect(d).toContain('C 35.00 10.00, 65.00 90.00, 90.00 50.00');

    const expectedMid = evalCubicBezier(p0, p1, p2, p3, 0.5);
    const splitPts = subdivideCubicSegment(pts, false, 0, 0.5);
    expect(splitPts.length).toBe(3);
    expect(splitPts[1].xPct).toBeCloseTo(expectedMid.x, 1);
    expect(splitPts[1].yPct).toBeCloseTo(expectedMid.y, 1);

    const smoothed = autoSmoothCatmullRom(
      [
        { xPct: 10, yPct: 50, pointType: 'smooth' },
        { xPct: 50, yPct: 20, pointType: 'smooth' },
        { xPct: 90, yPct: 50, pointType: 'smooth' },
      ],
      false,
      0.3,
    );
    expect(smoothed[1].inXPct).toBeLessThan(50);
    expect(smoothed[1].outXPct).toBeGreaterThan(50);

    const fitted = fitFreehandPointsToBezier(
      Array.from({ length: 24 }, (_, i) => ({ xPct: i * 4, yPct: 40 + Math.sin(i * 0.4) * 14 })),
      false,
      0.5,
    );
    expect(fitted.length).toBeGreaterThanOrEqual(3);
    expect(fitted.length).toBeLessThan(24);

    const openLayer = createPathLayer('front', splitPts, { closed: false });
    const pieces = splitPathAtAnchor(openLayer, 1);
    expect(pieces.length).toBe(2);
    expect(pieces[0].points.length).toBe(2);
    expect(pieces[1].points.length).toBe(2);
  });

  it('converts primitive and decorative shapes into editable Bezier paths', () => {
    for (const kind of ['circle', 'rect', 'star', 'wave', 'double-frame'] as const) {
      const shape = createShapeLayer('front', kind, '#c7a97b');
      const converted = convertShapeToPathLayer(shape);
      expect(converted.closed).toBe(true);
      expect(converted.points.length).toBeGreaterThanOrEqual(4);
      if (kind === 'double-frame') {
        expect(converted.fillRule).toBe('evenodd');
        expect(converted.subpaths?.length).toBe(1);
      }
    }
  });

  it('computes 2D Pathfinder Unite, Subtract, Intersect, and Exclude operations', () => {
    const boxA = createShapeLayer('front', 'rect', '#c7a97b');
    boxA.xPct = 40;
    boxA.yPct = 50;
    boxA.widthPct = 40;
    boxA.heightPct = 40;

    const boxB = createShapeLayer('front', 'rect', '#ffffff');
    boxB.xPct = 60;
    boxB.yPct = 50;
    boxB.widthPct = 40;
    boxB.heightPct = 40;

    const pathA = convertShapeToPathLayer(boxA);
    const pathB = convertShapeToPathLayer(boxB);

    const united = performPathfinderBoolean([pathA, pathB], 'unite');
    expect(united).not.toBeNull();
    const ub = computePathBounds(united!);
    expect(ub.left).toBeCloseTo(20, 1);
    expect(ub.width).toBeCloseTo(60, 1);

    const subtracted = performPathfinderBoolean([pathA, pathB], 'subtract');
    expect(subtracted).not.toBeNull();
    const sb = computePathBounds(subtracted!);
    expect(sb.left).toBeCloseTo(20, 1);
    expect(sb.width).toBeCloseTo(20, 1);

    const intersected = performPathfinderBoolean([pathA, pathB], 'intersect');
    expect(intersected).not.toBeNull();
    const ib = computePathBounds(intersected!);
    expect(ib.left).toBeCloseTo(40, 1);
    expect(ib.width).toBeCloseTo(20, 1);

    const excluded = performPathfinderBoolean([pathA, pathB], 'exclude');
    expect(excluded).not.toBeNull();
    expect(excluded!.fillRule).toBe('evenodd');
    expect(excluded!.subpaths?.length).toBe(1);
  });
});
