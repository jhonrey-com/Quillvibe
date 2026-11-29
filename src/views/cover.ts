import type { AppActions } from '../core/app-context';
import { normalizeIsbn13 } from '../core/barcode-qr';
import {
  exportCoverDataUrlDownload,
  exportGenericFile,
} from '../core/bridge';
import { getActiveSessionPermissions } from '../core/collab';
import {
  BUILT_IN_COVER_ORNAMENTS,
  COVER_TEMPLATES,
  applyTemplateToCover,
  buildScannerCodeSvgMarkup,
  computeCoverBackgroundCss,
  createCoverVariantSnapshot,
  createGraphicLayerFromDataUrl,
  createPathLayer,
  createShapeLayer,
  createTextLayer,
  defaultBookCover,
  defaultCoverBarcode,
  downscaleImageFileToDataUrl,
  encodeSvgStringToDataUrl,
  ensureCoverDefaults,
  estimateSpineInches,
  loadImageUrlAsDataUrl,
  renderCoverToJpegDataUrl,
  renderCoverToPngDataUrl,
  renderCoverToVectorSvg,
  resetCoverToBlank,
  resolveFaceBackdrop,
  snapValueToGrid,
} from '../core/cover';
import {
  autoSmoothCatmullRom,
  buildSvgPathD,
  computePathBounds,
  convertShapeToPathLayer,
  findNearestSegmentOnPath,
  fitFreehandPointsToBezier,
  flipPathLayer,
  getInHandle,
  getOutHandle,
  joinTwoOpenPaths,
  offsetPathLayer,
  outlineStrokeToPath,
  performPathfinderBoolean,
  reversePathDirection,
  scalePathLayerToBounds,
  simplifyPathLayer,
  splitPathAtAnchor,
  subdivideCubicSegment,
  translatePathLayer,
} from '../core/cover-vector';
import {
  COVER_ZOOM_PRESETS,
  classifyCanvasWheelGesture,
  computeCursorAnchoredZoom,
  computeFitZoom,
} from '../core/cover-navigation';
import {
  exportCoverDesignArchive,
  importCoverDesignArchive,
} from '../core/extensions';
import {
  alignBoxes,
  type AlignMode,
  type WorldBox,
} from '../core/cover-studio-math';
import { TRIM_SPECS } from '../core/export';
import { getAllAvailableFontChoices, resolveEffectiveFontCss } from '../core/fonts';
import { ensureAuthorIdentity } from '../core/identity';
import { normalizeProjectDefaults } from '../core/library';
import { newId } from '../core/manuscript';
import type {
  BookCoverConfig,
  CoverBarcodeConfig,
  CoverBarcodeKind,
  CoverBlendMode,
  CoverElementPlacement,
  CoverFaceBlockKey,
  CoverFaceId,
  CoverGraphicLayer,
  CoverPathLayer,
  CoverPathPoint,
  CoverShapeKind,
  CoverShapeLayer,
  CoverTemplateId,
  CoverTextLayer,
  CoverUploadedAsset,
  ToolbarDisplayMode,
} from '../core/types';
import { attachContextMenu, type ContextMenuGroup } from '../ui/context-menu';
import { clearNode, el, icon, svgEl, type IconName } from '../ui/dom';
import { createVerticalResizer } from '../ui/resizer';

type CoverPreviewMode = 'front' | 'back' | 'spine' | 'full-wrap' | 'dust-jacket';
type CoverElementKey = keyof BookCoverConfig['elements'];
type SelectionKind = 'none' | 'element' | 'face-block' | 'barcode' | 'text' | 'shape' | 'graphic' | 'path';
type StudioToolTab =
  | 'templates'
  | 'text'
  | 'shapes'
  | 'ornaments'
  | 'uploads'
  | 'background'
  | 'draw'
  | 'variants'
  | 'collab';
type StudioCanvasTool =
  | 'select'
  | 'direct'
  | 'pen'
  | 'curvature'
  | 'pencil'
  | 'line'
  | 'rect-draw'
  | 'ellipse-draw'
  | 'poly-draw'
  | 'scissors'
  | 'eyedropper'
  | 'hand';
type InspectorTab = 'properties' | 'layers';

const UPLOADS_SHELF_STORAGE_KEY = 'quillvibe.coverUploadsShelf.v1';

const COVER_BLEND_MODES: Array<{ id: CoverBlendMode; label: string }> = [
  { id: 'normal', label: 'Normal' },
  { id: 'multiply', label: 'Multiply' },
  { id: 'screen', label: 'Screen' },
  { id: 'overlay', label: 'Overlay' },
  { id: 'soft-light', label: 'Soft Light' },
  { id: 'darken', label: 'Darken' },
  { id: 'lighten', label: 'Lighten' },
];

const SHAPES_CATALOG: Array<{ kind: CoverShapeKind; label: string }> = [
  { kind: 'rect', label: 'Solid Block' },
  { kind: 'rounded-rect', label: 'Rounded Box' },
  { kind: 'circle', label: 'Circle / Seal' },
  { kind: 'triangle', label: 'Triangle' },
  { kind: 'diamond', label: 'Diamond Crest' },
  { kind: 'octagon', label: 'Octagon Plate' },
  { kind: 'polygon', label: 'Polygon' },
  { kind: 'star', label: 'Star' },
  { kind: 'burst', label: 'Sunburst Seal' },
  { kind: 'wave', label: 'Editorial Wave' },
  { kind: 'crescent', label: 'Crescent Moon' },
  { kind: 'shield', label: 'Heraldic Shield' },
  { kind: 'cross', label: 'Swiss Cross' },
  { kind: 'parallelogram', label: 'Angled Slash' },
  { kind: 'arrow', label: 'Arrow Pointer' },
  { kind: 'line', label: 'Rule Line' },
  { kind: 'frame', label: 'Border Frame' },
  { kind: 'double-frame', label: 'Double Frame' },
  { kind: 'arch', label: 'Cathedral Arch' },
  { kind: 'plaque', label: 'Notched Plaque' },
  { kind: 'ribbon', label: 'Banner Ribbon' },
  { kind: 'badge', label: 'Edition Pill' },
];

interface StudioDragPayload {
  kind: 'text' | 'shape' | 'ornament' | 'upload' | 'barcode';
  label?: string;
  sample?: string;
  fontSize?: number;
  fontWeight?: '400' | '500' | '600' | '700';
  uppercase?: boolean;
  shapeKind?: CoverShapeKind;
  dataUrl?: string;
  assetKind?: 'svg' | 'image';
}

let activeAssetDrag: StudioDragPayload | null = null;
let coverWrapMode: CoverPreviewMode = 'front';
let activeEditFace: CoverFaceId = 'front';
let activeToolTab: StudioToolTab = 'templates';
let activeCanvasTool: StudioCanvasTool = 'select';
let activePathNodeIndex: number | null = null;
let activeInspectorTab: InspectorTab = 'properties';
let activeSelectionKind: SelectionKind = 'none';
let activeElementKey: CoverElementKey = 'title';
let activeFaceElementKey: CoverFaceBlockKey | '' = '';
let activeLayerId = '';
let drawStrokeColor = '#c7a97b';
let drawStrokeWidth = 3;
let drawStrokeDash: NonNullable<CoverPathLayer['strokeDash']> = 'solid';
let drawFillColor = 'transparent';
let drawClosedPath = false;
let drawBlendMode: CoverBlendMode = 'normal';
let pencilSmoothing = 0.55;
let pendingPenPoints: CoverPathPoint[] = [];
let commentPinMode = false;
let compareLeftVariantId = '';
let compareRightVariantId = '';
const selectedLayerKeys = new Set<string>();
let studioZoom = 1.0;
let studioPanX = 0;
let studioPanY = 0;
let studioClipboard: Array<
  | { kind: 'text'; layer: CoverTextLayer }
  | { kind: 'shape'; layer: CoverShapeLayer }
  | { kind: 'graphic'; layer: CoverGraphicLayer }
  | { kind: 'path'; layer: CoverPathLayer }
> = [];
let sliderUndoBaseline: BookCoverConfig | null = null;
let activeCoverKeyHandler: ((e: KeyboardEvent) => void) | null = null;
let activeCoverKeyUpHandler: ((e: KeyboardEvent) => void) | null = null;
let activeCoverWheelHandler: ((e: WheelEvent) => void) | null = null;

let savedStudioLeftScroll = 0;
let savedStudioRightScroll = 0;
let savedStudioStageScrollTop = 0;

const undoStack: BookCoverConfig[] = [];
const redoStack: BookCoverConfig[] = [];
const MAX_UNDO = 100;

function keyForSelection(kind: SelectionKind, idOrKey: string): string {
  if (kind === 'none') return '';
  return `${kind}:${idOrKey}`;
}

function readUploadedShelf(): CoverUploadedAsset[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(UPLOADS_SHELF_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CoverUploadedAsset =>
        Boolean(item && typeof item === 'object' && typeof (item as CoverUploadedAsset).dataUrl === 'string'),
    );
  } catch {
    return [];
  }
}

function writeUploadedShelf(list: CoverUploadedAsset[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(UPLOADS_SHELF_STORAGE_KEY, JSON.stringify(list.slice(0, 20)));
  } catch {
    // Graceful no-op when localStorage quota is tight
  }
}

function mergeUploadedAssets(coverAssets: CoverUploadedAsset[]): CoverUploadedAsset[] {
  const shelf = readUploadedShelf();
  const seen = new Set<string>();
  const out: CoverUploadedAsset[] = [];
  for (const item of [...coverAssets, ...shelf]) {
    if (!item?.dataUrl || seen.has(item.dataUrl)) continue;
    seen.add(item.dataUrl);
    out.push(item);
  }
  return out.slice(0, 24);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function setSingleSelection(
  cover: BookCoverConfig,
  kind: SelectionKind,
  idOrKey: string,
  additive = false,
): void {
  if (kind === 'none') {
    clearCoverSelection();
    return;
  }
  if (!additive) selectedLayerKeys.clear();
  activeSelectionKind = kind;
  if (kind === 'element') {
    activeEditFace = 'front';
    activeElementKey = idOrKey as CoverElementKey;
    activeFaceElementKey = '';
    activeLayerId = '';
    selectedLayerKeys.add(keyForSelection('element', idOrKey));
    return;
  }
  if (kind === 'face-block') {
    const blockKey = idOrKey as CoverFaceBlockKey;
    activeFaceElementKey = blockKey;
    activeLayerId = '';
    activeEditFace =
      blockKey === 'spine-title'
        ? 'spine'
        : blockKey === 'front-flap'
          ? 'front-flap'
          : blockKey === 'back-flap'
            ? 'back-flap'
            : 'back';
    selectedLayerKeys.add(keyForSelection('face-block', idOrKey));
    return;
  }
  if (kind === 'barcode') {
    activeFaceElementKey = '';
    activeLayerId = 'main';
    activeEditFace = cover.barcode?.face ?? 'back';
    selectedLayerKeys.add('barcode:main');
    return;
  }
  activeFaceElementKey = '';
  activeLayerId = idOrKey;
  selectedLayerKeys.add(keyForSelection(kind, idOrKey));
  const faceOwner =
    (cover.shapeLayers ?? []).find((s) => s.id === idOrKey)?.face ??
    (cover.graphicLayers ?? []).find((g) => g.id === idOrKey)?.face ??
    (cover.textLayers ?? []).find((t) => t.id === idOrKey)?.face ??
    (cover.pathLayers ?? []).find((p) => p.id === idOrKey)?.face;
  if (faceOwner) activeEditFace = faceOwner;

  const grouped = [
    ...(cover.shapeLayers ?? []).map((s) => ({ kind: 'shape' as const, id: s.id, groupId: s.groupId })),
    ...(cover.graphicLayers ?? []).map((g) => ({ kind: 'graphic' as const, id: g.id, groupId: g.groupId })),
    ...(cover.textLayers ?? []).map((t) => ({ kind: 'text' as const, id: t.id, groupId: t.groupId })),
    ...(cover.pathLayers ?? []).map((p) => ({ kind: 'path' as const, id: p.id, groupId: p.groupId })),
  ];
  const clicked = grouped.find((l) => l.kind === kind && l.id === idOrKey);
  if (clicked?.groupId) {
    for (const sibling of grouped) {
      if (sibling.groupId === clicked.groupId) {
        selectedLayerKeys.add(keyForSelection(sibling.kind, sibling.id));
      }
    }
  }
}

function clearCoverSelection(): void {
  activeSelectionKind = 'none';
  activeLayerId = '';
  activeFaceElementKey = '';
  activePathNodeIndex = null;
  selectedLayerKeys.clear();
}

function recordSliderBaseline(cover: BookCoverConfig): void {
  if (!sliderUndoBaseline) {
    sliderUndoBaseline = structuredClone(cover);
  }
}

function commitSliderBaseline(): void {
  if (!sliderUndoBaseline) return;
  undoStack.push(sliderUndoBaseline);
  if (undoStack.length > MAX_UNDO) undoStack.shift();
  redoStack.length = 0;
  sliderUndoBaseline = null;
}

function activeTargetFace(): CoverFaceId {
  if (coverWrapMode === 'front') return 'front';
  if (coverWrapMode === 'back') return 'back';
  if (coverWrapMode === 'spine') return 'spine';
  if (coverWrapMode === 'full-wrap') {
    return activeEditFace === 'back' || activeEditFace === 'spine' ? activeEditFace : 'front';
  }
  return activeEditFace;
}

function recordCoverUndoSnapshot(cover: BookCoverConfig): void {
  undoStack.push(structuredClone(cover));
  if (undoStack.length > MAX_UNDO) undoStack.shift();
  redoStack.length = 0;
}

function captureStudioScroll(root?: HTMLElement): void {
  const scope = root ?? document;
  const left = scope.querySelector('.qv-studio-left-body') as HTMLElement | null;
  const right = scope.querySelector('.qv-studio-right-body') as HTMLElement | null;
  const stage = scope.querySelector('.qv-studio-canvas-scroll') as HTMLElement | null;
  if (left) savedStudioLeftScroll = left.scrollTop;
  if (right) savedStudioRightScroll = right.scrollTop;
  if (stage) savedStudioStageScrollTop = stage.scrollTop;
}

function mutateCover(
  actions: AppActions,
  updater: (cover: BookCoverConfig) => BookCoverConfig,
  rerender = true,
  pushUndo = true,
): void {
  captureStudioScroll();
  actions.mutateProject((prev) => {
    const next = normalizeProjectDefaults(prev);
    const currentCover = ensureCoverDefaults(next.cover ?? defaultBookCover(next), next);
    if (pushUndo) {
      recordCoverUndoSnapshot(currentCover);
    }
    next.cover = ensureCoverDefaults(updater(currentCover), next);
    return next;
  }, rerender);
}

export function hasCoverHistory(): { undo: boolean; redo: boolean } {
  return { undo: undoStack.length > 0, redo: redoStack.length > 0 };
}

export function performCoverUndo(actions: AppActions): boolean {
  if (undoStack.length === 0) {
    actions.notify('Nothing to undo in Cover Studio.');
    return false;
  }
  const previous = undoStack.pop()!;
  const current = actions.getState().project.cover;
  if (current) {
    redoStack.push(structuredClone(current));
  }
  captureStudioScroll();
  actions.mutateProject((prev) => {
    const next = normalizeProjectDefaults(prev);
    next.cover = ensureCoverDefaults(structuredClone(previous), next);
    return next;
  }, true);
  actions.notify('Undid cover edit');
  return true;
}

export function performCoverRedo(actions: AppActions): boolean {
  if (redoStack.length === 0) {
    actions.notify('Nothing to redo in Cover Studio.');
    return false;
  }
  const restored = redoStack.pop()!;
  const current = actions.getState().project.cover;
  if (current) {
    undoStack.push(structuredClone(current));
  }
  captureStudioScroll();
  actions.mutateProject((prev) => {
    const next = normalizeProjectDefaults(prev);
    next.cover = ensureCoverDefaults(structuredClone(restored), next);
    return next;
  }, true);
  actions.notify('Redid cover edit');
  return true;
}

function applyDragToStyle(
  node: HTMLElement,
  xPct: number,
  yPct: number,
  rotDeg = 0,
  flipX = false,
  flipY = false,
): void {
  node.style.left = `${xPct}%`;
  node.style.top = `${yPct}%`;
  const sx = flipX ? -1 : 1;
  const sy = flipY ? -1 : 1;
  node.style.transform = `translate(-50%, -50%) rotate(${rotDeg}deg) scale(${sx}, ${sy})`;
}

function renderMiniShapeIcon(kind: CoverShapeKind): SVGSVGElement {
  const svg = svgEl('svg', { viewBox: '0 0 28 22', width: 28, height: 22, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6 });
  if (kind === 'circle') svg.appendChild(svgEl('circle', { cx: 14, cy: 11, r: 7 }));
  else if (kind === 'line') svg.appendChild(svgEl('line', { x1: 3, y1: 11, x2: 25, y2: 11, 'stroke-width': 2 }));
  else if (kind === 'triangle') svg.appendChild(svgEl('polygon', { points: '14,3 24,19 4,19' }));
  else if (kind === 'diamond') svg.appendChild(svgEl('polygon', { points: '14,2 24,11 14,20 4,11' }));
  else if (kind === 'octagon') svg.appendChild(svgEl('polygon', { points: '10,3 18,3 23,8 23,14 18,19 10,19 5,14 5,8' }));
  else if (kind === 'polygon') svg.appendChild(svgEl('polygon', { points: '14,2 22,6.5 22,15.5 14,20 6,15.5 6,6.5' }));
  else if (kind === 'star') svg.appendChild(svgEl('polygon', { points: '14,2 17,8 24,9 19,13.5 20,20 14,17 8,20 9,13.5 4,9 11,8' }));
  else if (kind === 'burst') svg.appendChild(svgEl('polygon', { points: '14,2 16,6 20,4 19,8 24,9 21,12 24,15 19,16 20,20 16,18 14,21 12,18 8,20 9,16 4,15 7,12 4,9 9,8 8,4 12,6' }));
  else if (kind === 'wave') svg.appendChild(svgEl('path', { d: 'M3 18V10c3-4 7-4 11 0s8 4 11 0v8Z', fill: 'currentColor', 'fill-opacity': 0.25 }));
  else if (kind === 'crescent') svg.appendChild(svgEl('path', { d: 'M16 4a8 8 0 1 0 5 14 6 6 0 1 1-5-14Z', fill: 'currentColor', 'fill-opacity': 0.25 }));
  else if (kind === 'shield') svg.appendChild(svgEl('path', { d: 'M6 3h16v8c0 5-8 9-8 9s-8-4-8-9V3Z', fill: 'currentColor', 'fill-opacity': 0.25 }));
  else if (kind === 'cross') svg.appendChild(svgEl('polygon', { points: '11,3 17,3 17,8 22,8 22,14 17,14 17,19 11,19 11,14 6,14 6,8 11,8', fill: 'currentColor', 'fill-opacity': 0.25 }));
  else if (kind === 'parallelogram') svg.appendChild(svgEl('polygon', { points: '8,4 24,4 20,18 4,18', fill: 'currentColor', 'fill-opacity': 0.25 }));
  else if (kind === 'arrow') svg.appendChild(svgEl('polygon', { points: '3,8 16,8 16,4 25,11 16,18 16,14 3,14' }));
  else if (kind === 'arch') svg.appendChild(svgEl('path', { d: 'M6 19V10a8 8 0 0 1 16 0v9Z' }));
  else if (kind === 'double-frame') {
    svg.append(
      svgEl('rect', { x: 3, y: 3, width: 22, height: 16 }),
      svgEl('rect', { x: 6, y: 6, width: 16, height: 10 }),
    );
  } else if (kind === 'plaque') {
    svg.appendChild(svgEl('polygon', { points: '6,3 22,3 25,6 25,16 22,19 6,19 3,16 3,6' }));
  } else if (kind === 'ribbon') {
    svg.appendChild(svgEl('polygon', { points: '3,5 25,5 22,11 25,17 3,17 6,11' }));
  } else if (kind === 'rounded-rect') {
    svg.appendChild(svgEl('rect', { x: 4, y: 4, width: 20, height: 14, rx: 4, fill: 'currentColor', 'fill-opacity': 0.25 }));
  } else if (kind === 'badge') {
    svg.appendChild(svgEl('rect', { x: 4, y: 6, width: 20, height: 10, rx: 5, fill: 'currentColor', 'fill-opacity': 0.25 }));
  } else if (kind === 'frame') {
    svg.appendChild(svgEl('rect', { x: 4, y: 3, width: 20, height: 16, rx: 1 }));
  } else {
    svg.appendChild(svgEl('rect', { x: 4, y: 4, width: 20, height: 14, fill: 'currentColor', 'fill-opacity': 0.25 }));
  }
  return svg;
}

function buildTemplateSwatchThumb(preset: (typeof COVER_TEMPLATES)[number]): HTMLElement {
  const thumb = el('span', {
    className: 'qv-swatch-chip qv-template-mini',
    style: {
      background:
        preset.bgMode === 'linear-gradient'
          ? `linear-gradient(${preset.bgGradientAngle ?? 155}deg, ${preset.backgroundColor}, ${preset.gradientEndColor ?? preset.accentColor})`
          : preset.bgMode === 'radial-gradient'
            ? `radial-gradient(circle at 50% 35%, ${preset.gradientEndColor ?? preset.accentColor}, ${preset.backgroundColor})`
            : preset.backgroundColor,
      borderColor: preset.accentColor,
      color: preset.accentColor,
    },
  });

  const miniSvg = svgEl('svg', { viewBox: '0 0 80 120', width: 80, height: 120, fill: 'none' });
  miniSvg.style.width = '100%';
  miniSvg.style.height = '100%';
  miniSvg.style.display = 'block';
  const a = preset.accentColor;
  const t = preset.textColor;
  const isLeft = preset.typography?.titleAlign === 'left';

  if (preset.id === 'blank') {
    miniSvg.appendChild(
      svgEl('rect', { x: 8, y: 8, width: 64, height: 104, rx: 2, stroke: 'currentColor', 'stroke-opacity': 0.35, 'stroke-dasharray': '3 3', 'stroke-width': 1.2 }),
    );
  } else {
    if (preset.id === 'obsidian-foil') {
      miniSvg.append(
        svgEl('rect', { x: 6, y: 6, width: 68, height: 108, stroke: a, 'stroke-width': 1.4 }),
        svgEl('rect', { x: 9, y: 9, width: 62, height: 102, stroke: a, 'stroke-opacity': 0.45, 'stroke-width': 0.8 }),
        svgEl('circle', { cx: 40, cy: 73, r: 15, fill: a, 'fill-opacity': 0.14, stroke: a, 'stroke-width': 0.9 }),
        svgEl('polygon', { points: '40,61 43,70 52,73 43,76 40,85 37,76 28,73 37,70', stroke: a, 'stroke-width': 1 }),
      );
    } else if (preset.id === 'ivory-classic') {
      miniSvg.append(
        svgEl('rect', { x: 0, y: 0, width: 8, height: 120, fill: a }),
        svgEl('rect', { x: 13, y: 7, width: 60, height: 106, stroke: a, 'stroke-width': 1.2 }),
        svgEl('rect', { x: 32, y: 67, width: 20, height: 18, rx: 3, stroke: a, 'stroke-width': 1.1 }),
      );
    } else if (preset.id === 'art-deco-arch') {
      miniSvg.append(
        svgEl('path', { d: 'M9 112V38a31 31 0 0 1 62 0v74Z', stroke: a, 'stroke-width': 1.5 }),
        svgEl('path', { d: 'M14 108V42a26 26 0 0 1 52 0v66Z', fill: a, 'fill-opacity': 0.12, stroke: a, 'stroke-width': 0.8 }),
        svgEl('path', { d: 'M14 84Q40 65 66 84V108H14Z', fill: a, 'fill-opacity': 0.25 }),
      );
    } else if (preset.id === 'celestial-astrolabe') {
      miniSvg.append(
        svgEl('circle', { cx: 40, cy: 70, r: 22, fill: a, 'fill-opacity': 0.12 }),
        svgEl('ellipse', { cx: 40, cy: 70, rx: 31, ry: 12, transform: 'rotate(-16 40 70)', stroke: a, 'stroke-dasharray': '2 2', 'stroke-width': 1 }),
        svgEl('circle', { cx: 40, cy: 70, r: 14, stroke: a, 'stroke-width': 1.2 }),
        svgEl('circle', { cx: 40, cy: 70, r: 4, fill: a }),
      );
    } else if (preset.id === 'botanical-emblem') {
      miniSvg.append(
        svgEl('path', { d: 'M0 88Q24 78 42 86T80 82V120H0Z', fill: a, 'fill-opacity': 0.22 }),
        svgEl('rect', { x: 6, y: 6, width: 68, height: 108, stroke: a, 'stroke-width': 1.2 }),
        svgEl('circle', { cx: 40, cy: 68, r: 16, stroke: a, 'stroke-width': 1 }),
        svgEl('path', { d: 'M40 55C34 62 34 74 40 81C46 74 46 62 40 55Z', fill: a, 'fill-opacity': 0.65 }),
      );
    } else if (preset.id === 'noir-thriller') {
      miniSvg.append(
        svgEl('polygon', { points: '80,44 80,120 14,120', fill: a, 'fill-opacity': 0.34 }),
        svgEl('rect', { x: 6, y: 16, width: 2.5, height: 86, fill: a }),
        svgEl('rect', { x: 14, y: 58, width: 52, height: 2.5, fill: a }),
      );
    } else if (preset.id === 'swiss-grid') {
      miniSvg.append(
        svgEl('rect', { x: 0, y: 0, width: 80, height: 21, fill: a }),
        svgEl('rect', { x: 7, y: 26, width: 1.8, height: 84, fill: t, 'fill-opacity': 0.3 }),
        svgEl('circle', { cx: 60, cy: 78, r: 12, fill: a }),
        svgEl('line', { x1: 12, y1: 94, x2: 72, y2: 94, stroke: t, 'stroke-width': 1.4 }),
      );
    } else if (preset.id === 'imperial-crest') {
      miniSvg.append(
        svgEl('polygon', { points: '15,6 65,6 73,14 73,106 65,114 15,114 7,106 7,14', stroke: a, 'stroke-width': 1.3 }),
        svgEl('circle', { cx: 40, cy: 72, r: 18, fill: a, 'fill-opacity': 0.16 }),
        svgEl('path', { d: 'M29 62h22v14l-11 9-11-9V62Z', stroke: a, 'stroke-width': 1.4 }),
      );
    } else if (preset.id === 'sci-fi-monolith') {
      miniSvg.append(
        svgEl('path', { d: 'M0 80Q40 60 80 80V120H0Z', fill: a, 'fill-opacity': 0.28, stroke: a, 'stroke-width': 1.2 }),
        svgEl('polygon', { points: '28,55 52,55 58,64 58,76 52,85 28,85 22,76 22,64', stroke: a, 'stroke-width': 1.2 }),
        svgEl('polygon', { points: '40,60 47,70 40,80 33,70', fill: a, 'fill-opacity': 0.65 }),
      );
    } else if (preset.id === 'vintage-manuscript') {
      miniSvg.append(
        svgEl('rect', { x: 7, y: 7, width: 66, height: 106, stroke: a, 'stroke-width': 1.4 }),
        svgEl('rect', { x: 22, y: 61, width: 36, height: 28, rx: 4, fill: a, 'fill-opacity': 0.18, stroke: a, 'stroke-width': 1 }),
        svgEl('circle', { cx: 63, cy: 99, r: 6, stroke: a, 'stroke-width': 1.2 }),
      );
    } else if (preset.id === 'editorial-band') {
      miniSvg.append(
        svgEl('path', { d: 'M0 78Q28 68 50 78T80 73V120H0Z', fill: a, 'fill-opacity': 0.22, stroke: a, 'stroke-width': 1.2 }),
        svgEl('rect', { x: 16, y: 63, width: 48, height: 2.2, fill: a }),
      );
    } else if (preset.id === 'full-bleed') {
      miniSvg.append(
        svgEl('rect', { x: 0, y: 72, width: 80, height: 48, fill: '#000000', 'fill-opacity': 0.35 }),
        svgEl('line', { x1: 26, y1: 23, x2: 54, y2: 23, stroke: a, 'stroke-width': 1.3 }),
        svgEl('line', { x1: 30, y1: 88, x2: 50, y2: 88, stroke: a, 'stroke-width': 1.3 }),
      );
    } else {
      miniSvg.append(
        svgEl('rect', { x: 5, y: 0, width: 3.5, height: 120, fill: a }),
        svgEl('circle', { cx: 60, cy: 78, r: 11, fill: a, 'fill-opacity': 0.25, stroke: a, 'stroke-width': 1 }),
        svgEl('line', { x1: 15, y1: 90, x2: 72, y2: 90, stroke: t, 'stroke-opacity': 0.45, 'stroke-width': 1.2 }),
      );
    }

    const tx = isLeft ? 15 : 40;
    const w1 = isLeft ? 48 : 50;
    const x1 = isLeft ? tx : tx - w1 / 2;
    const w2 = isLeft ? 34 : 32;
    const x2 = isLeft ? tx : tx - w2 / 2;
    miniSvg.append(
      svgEl('rect', { x: x1, y: 31, width: w1, height: 4.5, rx: 1.5, fill: t }),
      svgEl('rect', { x: x2, y: 39, width: w2, height: 3, rx: 1.2, fill: t, 'fill-opacity': 0.65 }),
      svgEl('rect', { x: isLeft ? tx : tx - 14, y: 97, width: 28, height: 2.5, rx: 1, fill: t, 'fill-opacity': 0.85 }),
    );
  }
  thumb.appendChild(miniSvg);
  return thumb;
}

export function renderCoverStudio(container: HTMLElement, rawActions: AppActions): void {
  captureStudioScroll(container);
  clearNode(container);

  const coverPerms = getActiveSessionPermissions(rawActions.getState().project);
  const actions: AppActions = coverPerms.canEditCoverAndTypeset
    ? rawActions
    : {
        ...rawActions,
        mutateProject: () => {
          rawActions.notify('Cover Studio editing is disabled for your collaborator role.');
        },
      };

  const state = actions.getState();
  const project = normalizeProjectDefaults(state.project);
  const cover = ensureCoverDefaults(project.cover ?? defaultBookCover(project), project);
  const identity = ensureAuthorIdentity(project);
  const penName = identity.penName || project.author;
  const trim = TRIM_SPECS[project.typography.trimSize];

  const graphicLayers = cover.graphicLayers ?? [];
  const shapeLayers = cover.shapeLayers ?? [];
  const textLayers = cover.textLayers ?? [];
  const pathLayers = cover.pathLayers ?? [];
  const variants = cover.variants ?? [];
  const comments = cover.comments ?? [];
  const uploadedAssets = mergeUploadedAssets(cover.uploadedAssets ?? []);
  const isDesktopProCover = true;

  const frontW = Math.round(trim.widthIn * 64);
  const frontH = Math.round(trim.heightIn * 64);
  const spineInches = estimateSpineInches(project);
  const snapGridEnabled = cover.snapToGrid !== false;
  const showGridOverlay = Boolean(cover.showGrid);
  const showBleedGuides = cover.showGuides !== false;
  const clipToBoard = cover.clipToBoard !== false;
  const gridStepPct = clamp(cover.gridSizePx ?? 4, 2, 10);
  const detailMode: ToolbarDisplayMode = state.settings.toolbarDisplayMode;

  const selectedTextLayer =
    activeSelectionKind === 'text' ? textLayers.find((t) => t.id === activeLayerId) ?? null : null;
  const selectedShapeLayer =
    activeSelectionKind === 'shape' ? shapeLayers.find((s) => s.id === activeLayerId) ?? null : null;
  const selectedGraphicLayer =
    activeSelectionKind === 'graphic' ? graphicLayers.find((g) => g.id === activeLayerId) ?? null : null;
  const selectedPathLayer =
    activeSelectionKind === 'path' ? pathLayers.find((p) => p.id === activeLayerId) ?? null : null;

  if (
    (activeSelectionKind === 'text' && !selectedTextLayer) ||
    (activeSelectionKind === 'shape' && !selectedShapeLayer) ||
    (activeSelectionKind === 'graphic' && !selectedGraphicLayer) ||
    (activeSelectionKind === 'path' && !selectedPathLayer) ||
    (activeSelectionKind === 'barcode' && !cover.barcode)
  ) {
    clearCoverSelection();
  }

  const getSelectedLayersList = (): string[] => {
    const keys = new Set(Array.from(selectedLayerKeys));
    if (activeSelectionKind === 'element' && activeElementKey) {
      keys.add(keyForSelection('element', activeElementKey));
    } else if (activeSelectionKind === 'face-block' && activeFaceElementKey) {
      keys.add(keyForSelection('face-block', activeFaceElementKey));
    } else if (activeSelectionKind === 'barcode') {
      keys.add('barcode:main');
    } else if (activeSelectionKind !== 'none' && activeLayerId) {
      keys.add(keyForSelection(activeSelectionKind, activeLayerId));
    }
    return Array.from(keys);
  };

  const selectedKeysList = getSelectedLayersList();
  const hasSelection = selectedKeysList.length > 0 && activeSelectionKind !== 'none';

  const setActiveCanvasTool = (tool: StudioCanvasTool) => {
    activeCanvasTool = tool;
    activePathNodeIndex = null;
    commentPinMode = false;
    pendingPenPoints = [];
    renderCoverStudio(container, actions);
  };

  const getSelectedShapesAndPaths = () => {
    const keys = new Set(selectedKeysList);
    const shapes = shapeLayers.filter((s) => keys.has(`shape:${s.id}`));
    const paths = pathLayers.filter((p) => keys.has(`path:${p.id}`));
    return { shapes, paths };
  };

  const convertSelectedShapesToPaths = () => {
    const { shapes } = getSelectedShapesAndPaths();
    if (shapes.length === 0) return;
    const shapeIds = new Set(shapes.map((s) => s.id));
    const converted = shapes.map((s) => convertShapeToPathLayer(s));
    selectedLayerKeys.clear();
    for (const p of converted) selectedLayerKeys.add(`path:${p.id}`);
    activeSelectionKind = 'path';
    activeLayerId = converted[converted.length - 1].id;
    activePathNodeIndex = null;
    mutateCover(actions, (c) => ({
      ...c,
      shapeLayers: (c.shapeLayers ?? []).filter((s) => !shapeIds.has(s.id)),
      pathLayers: [...(c.pathLayers ?? []), ...converted],
    }));
    actions.notify(`Converted ${converted.length} shape${converted.length > 1 ? 's' : ''} to editable path`);
  };

  const runPathfinderOnSelection = (mode: 'unite' | 'subtract' | 'intersect' | 'exclude') => {
    const { shapes, paths } = getSelectedShapesAndPaths();
    const combined: CoverPathLayer[] = [
      ...paths,
      ...shapes.map((s) => convertShapeToPathLayer(s)),
    ];
    if (combined.length < 2) {
      actions.notify('Shift+Click or marquee 2+ shapes/paths on the same face for Pathfinder.');
      return;
    }
    const targetFace = combined[0].face;
    const sameFaceInputs = combined.filter((p) => p.face === targetFace);
    if (sameFaceInputs.length < 2) {
      actions.notify('Pathfinder operates on shapes/paths placed on the same cover face.');
      return;
    }
    const result = performPathfinderBoolean(sameFaceInputs, mode);
    if (!result) {
      actions.notify('Pathfinder produced an empty region (shapes may not overlap).');
      return;
    }
    const consumedShapeIds = new Set(shapes.filter((s) => s.face === targetFace).map((s) => s.id));
    const consumedPathIds = new Set(paths.filter((p) => p.face === targetFace).map((p) => p.id));
    selectedLayerKeys.clear();
    selectedLayerKeys.add(`path:${result.id}`);
    activeSelectionKind = 'path';
    activeLayerId = result.id;
    activePathNodeIndex = null;
    mutateCover(actions, (c) => ({
      ...c,
      shapeLayers: (c.shapeLayers ?? []).filter((s) => !consumedShapeIds.has(s.id)),
      pathLayers: [...(c.pathLayers ?? []).filter((p) => !consumedPathIds.has(p.id)), result],
    }));
  };

  const joinSelectedOpenPaths = () => {
    const { paths } = getSelectedShapesAndPaths();
    const openPaths = paths.filter((p) => !p.closed && p.points.length >= 2);
    if (openPaths.length < 2) {
      actions.notify('Select 2+ open paths on the same face to join endpoints.');
      return;
    }
    let merged = openPaths[0];
    for (let i = 1; i < openPaths.length; i++) {
      merged = joinTwoOpenPaths(merged, openPaths[i]);
    }
    const consumed = new Set(openPaths.map((p) => p.id));
    selectedLayerKeys.clear();
    selectedLayerKeys.add(`path:${merged.id}`);
    activeSelectionKind = 'path';
    activeLayerId = merged.id;
    mutateCover(actions, (c) => ({
      ...c,
      pathLayers: [...(c.pathLayers ?? []).filter((p) => !consumed.has(p.id)), merged],
    }));
  };

  // Persist upload onto project cover + localStorage shelf
  const registerUploadedAsset = (c: BookCoverConfig, name: string, url: string, kind: 'svg' | 'image'): BookCoverConfig => {
    const cleanName = name.replace(/\.(svg|png|jpe?g|webp)$/i, '').slice(0, 38) || 'Artwork';
    const nextAsset: CoverUploadedAsset = {
      id: newId('up'),
      name: cleanName,
      dataUrl: url,
      kind,
      addedAt: new Date().toISOString(),
    };
    const merged = [nextAsset, ...mergeUploadedAssets(c.uploadedAssets ?? []).filter((a) => a.dataUrl !== url)].slice(0, 24);
    writeUploadedShelf(merged);
    return { ...c, uploadedAssets: merged };
  };

  const addDroppedGraphicToFace = async (face: CoverFaceId, file: File, xPct = 50, yPct = 50) => {
    try {
      const isSvg = file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');
      const url = await downscaleImageFileToDataUrl(file, 1000);
      const layer = createGraphicLayerFromDataUrl(face, file.name, url, isSvg ? 'svg' : 'image');
      layer.xPct = clamp(Math.round(xPct), -40, 140);
      layer.yPct = clamp(Math.round(yPct), -40, 140);
      layer.zIndex = 24;
      setSingleSelection(cover, 'graphic', layer.id, false);
      mutateCover(actions, (c) => {
        const updated = registerUploadedAsset(c, file.name, url, isSvg ? 'svg' : 'image');
        return {
          ...updated,
          graphicLayers: [...(updated.graphicLayers ?? []), layer],
        };
      });
      actions.notify(`Placed "${layer.name}" on ${face} cover`);
    } catch (err) {
      actions.notify(err instanceof Error ? err.message : 'Unsupported image or SVG file.');
    }
  };

  const placeStudioPayloadAt = (face: CoverFaceId, payload: StudioDragPayload, xPct = 50, yPct = 50) => {
    const cx = clamp(Number(xPct.toFixed(1)), -40, 140);
    const cy = clamp(Number(yPct.toFixed(1)), -40, 140);
    if (payload.kind === 'text') {
      const created = createTextLayer(face, payload.sample || 'Display Copy', cover.textColor);
      created.fontSize = payload.fontSize ?? 22;
      created.fontWeight = payload.fontWeight ?? '600';
      created.uppercase = Boolean(payload.uppercase);
      created.widthPct = 72;
      created.xPct = cx;
      created.yPct = cy;
      created.zIndex = 28;
      setSingleSelection(cover, 'text', created.id, false);
      activeInspectorTab = 'properties';
      mutateCover(actions, (c) => ({ ...c, textLayers: [...(c.textLayers ?? []), created] }));
      return;
    }
    if (payload.kind === 'shape' && payload.shapeKind) {
      const shape = createShapeLayer(face, payload.shapeKind, cover.accentColor);
      shape.xPct = cx;
      shape.yPct = cy;
      shape.zIndex = 22;
      setSingleSelection(cover, 'shape', shape.id, false);
      activeInspectorTab = 'properties';
      mutateCover(actions, (c) => ({ ...c, shapeLayers: [...(c.shapeLayers ?? []), shape] }));
      return;
    }
    if ((payload.kind === 'ornament' || payload.kind === 'upload') && payload.dataUrl) {
      const layer = createGraphicLayerFromDataUrl(face, payload.label || 'Artwork', payload.dataUrl, payload.assetKind ?? 'svg');
      layer.xPct = cx;
      layer.yPct = cy;
      layer.zIndex = 24;
      setSingleSelection(cover, 'graphic', layer.id, false);
      activeInspectorTab = 'properties';
      mutateCover(actions, (c) => ({ ...c, graphicLayers: [...(c.graphicLayers ?? []), layer] }));
      return;
    }
    if (payload.kind === 'barcode') {
      const nextBc: CoverBarcodeConfig = {
        ...(cover.barcode ?? defaultCoverBarcode(project)),
        visible: true,
        face,
        xPct: cx,
        yPct: cy,
      };
      activeSelectionKind = 'barcode';
      activeEditFace = face;
      activeInspectorTab = 'properties';
      selectedLayerKeys.clear();
      selectedLayerKeys.add('barcode:main');
      mutateCover(actions, (c) => ({ ...c, showBarcodeBox: true, barcode: nextBc }));
    }
  };

  // Hidden file pickers
  const scopeBackdropTarget = (): 'all' | 'front' | 'back' | 'spine' => cover.bgApplyScope ?? 'all';
  const artFileInput = el('input', {
    attrs: { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/svg+xml,.svg' },
    style: { display: 'none' },
    on: {
      change: async () => {
        const file = artFileInput.files?.[0];
        artFileInput.value = '';
        if (!file) return;
        try {
          const url = await downscaleImageFileToDataUrl(file, 1400);
          const sc = scopeBackdropTarget();
          mutateCover(actions, (c) => {
            const withShelf = registerUploadedAsset(c, file.name, url, file.type === 'image/svg+xml' ? 'svg' : 'image');
            if (sc === 'back') return { ...withShelf, backBackgroundImageDataUrl: url };
            if (sc === 'spine') return { ...withShelf, spineBackgroundImageDataUrl: url };
            return { ...withShelf, backgroundImageDataUrl: url };
          });
          actions.notify(`Updated backdrop image (${sc === 'all' ? 'All Cover Parts' : sc})`);
        } catch (err) {
          actions.notify(err instanceof Error ? err.message : 'Cover upload failed.');
        }
      },
    },
  });

  const layerFileInput = el('input', {
    attrs: { type: 'file', accept: '.svg,image/svg+xml,image/png,image/webp,image/jpeg' },
    style: { display: 'none' },
    on: {
      change: async () => {
        const file = layerFileInput.files?.[0];
        layerFileInput.value = '';
        if (!file) return;
        await addDroppedGraphicToFace(activeTargetFace(), file);
      },
    },
  });

  // --- Studio Top Command Bar ---
  const wrapModeSel = el(
    'select',
    {
      className: 'bv-select',
      attrs: { 'aria-label': 'Cover face view' },
      on: {
        change: () => {
          coverWrapMode = wrapModeSel.value as CoverPreviewMode;
          if (coverWrapMode === 'front' || coverWrapMode === 'back' || coverWrapMode === 'spine') {
            activeEditFace = coverWrapMode;
          }
          renderCoverStudio(container, actions);
        },
      },
    },
    el('option', { text: 'Front Cover', attrs: { value: 'front', selected: coverWrapMode === 'front' } }),
    el('option', { text: 'Back Cover', attrs: { value: 'back', selected: coverWrapMode === 'back' } }),
    el('option', { text: `Spine (${spineInches}")`, attrs: { value: 'spine', selected: coverWrapMode === 'spine' } }),
    el('option', { text: 'Full Print Wrap', attrs: { value: 'full-wrap', selected: coverWrapMode === 'full-wrap' } }),
    el('option', { text: 'Dust Jacket (+ Flaps)', attrs: { value: 'dust-jacket', selected: coverWrapMode === 'dust-jacket' } }),
  );

  const detailModeSel = el(
    'select',
    {
      className: 'bv-select',
      attrs: { 'aria-label': 'Studio tool detail level' },
      on: {
        change: () => {
          actions.updateSettings({ toolbarDisplayMode: detailModeSel.value as ToolbarDisplayMode });
        },
      },
    },
    el('option', { text: 'Icons Only', attrs: { value: 'icons', selected: detailMode === 'icons' } }),
    el('option', { text: 'Balanced Labels', attrs: { value: 'balanced', selected: detailMode === 'balanced' } }),
    el('option', { text: 'Full Details', attrs: { value: 'detailed', selected: detailMode === 'detailed' } }),
  );

  const makeToolToggleBtn = (
    ic: IconName,
    label: string,
    active: boolean,
    titleTip: string,
    onClick: () => void,
    disabled = false,
  ) =>
    el(
      'button',
      {
        className: `bv-fmt-btn qv-studio-toolbtn${active ? ' is-active' : ''}`,
        attrs: { type: 'button', 'aria-label': label, disabled: disabled ? true : undefined },
        tooltip: { title: label, short: titleTip },
        on: { click: onClick },
      },
      icon(ic, 14),
      detailMode !== 'icons' ? el('span', { className: 'qv-tool-label', text: label }) : null,
    );

  const openExportPopover = (anchor: HTMLElement) => {
    const existing = document.getElementById('qv-cover-export-popover');
    if (existing) {
      existing.remove();
      return;
    }
    const closePop = () => {
      pop.remove();
      document.removeEventListener('pointerdown', onOutside, true);
      document.removeEventListener('keydown', onEsc);
    };
    const onOutside = (ev: PointerEvent) => {
      const t = ev.target as Node | null;
      if (t && !pop.contains(t) && !anchor.contains(t)) closePop();
    };
    const onEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') closePop();
    };
    const addItem = (label: string, onClick: () => void | Promise<void>) =>
      el(
        'button',
        {
          className: 'qv-tab-picker-item',
          attrs: { type: 'button' },
          on: {
            click: () => {
              closePop();
              void onClick();
            },
          },
        },
        el('span', { className: 'qv-tab-picker-title', text: label }),
      );

    const pop = el(
      'div',
      { className: 'qv-export-popover', id: 'qv-cover-export-popover' },
      addItem('PNG 1x (600 x 960)', async () => {
        const url = await renderCoverToPngDataUrl(project, 600, 960, false);
        if (url) await exportCoverDataUrlDownload(url, project.title, 'png', 'front');
        actions.notify('Exported 1x PNG cover');
      }),
      addItem('PNG 2x Print (1200 x 1920)', () => actions.exportCoverPng()),
      addItem('PNG 3x Ultra (1800 x 2880)', async () => {
        const url = await renderCoverToPngDataUrl(project, 1800, 2880, false);
        if (url) await exportCoverDataUrlDownload(url, project.title, 'png', 'front');
        actions.notify('Exported 3x Ultra PNG cover');
      }),
      addItem('Transparent PNG (No Background)', async () => {
        const url = await renderCoverToPngDataUrl(project, 1200, 1920, true);
        if (url) await exportCoverDataUrlDownload(url, project.title, 'png', 'front');
        actions.notify('Exported transparent layer PNG');
      }),
      addItem('JPEG (92% Quality)', async () => {
        const url = await renderCoverToJpegDataUrl(project, 1200, 1920, 0.92);
        if (url) await exportCoverDataUrlDownload(url, project.title, 'jpeg', 'front');
        actions.notify('Exported JPEG cover');
      }),
      addItem('Vector SVG (.svg)', async () => {
        const svg = renderCoverToVectorSvg(project, 1200, 1920);
        await exportCoverDataUrlDownload(svg, project.title, 'svg', 'front');
        actions.notify('Exported Vector SVG cover');
      }),
      el('div', { className: 'qv-tab-picker-sep' }),
      ...(isDesktopProCover
        ? [
            addItem('Editable Cover Design (.qvdesign)', () =>
              actions.exportAsExtension('.qvdesign', { skipPartialConfirm: true }),
            ),
          ]
        : []),
      addItem('Full Print Wrap PNG (Back + Spine + Front)', () => actions.exportFullWrapPng()),
      addItem('Print Interior PDF', () => actions.exportPdf()),
    );
    document.body.appendChild(pop);
    const rect = anchor.getBoundingClientRect();
    const popW = pop.offsetWidth || 288;
    const popLeft = Math.max(8, Math.min(rect.right - popW, window.innerWidth - popW - 8));
    pop.style.left = `${Math.round(popLeft)}px`;
    pop.style.top = `${Math.round(rect.bottom + 4)}px`;
    window.setTimeout(() => {
      document.addEventListener('pointerdown', onOutside, true);
      document.addEventListener('keydown', onEsc);
    }, 0);
  };

  let zoomNavController: {
    applyZoom: (nextZoom: number, anchorX?: number, anchorY?: number) => void;
    fitArtboard: () => void;
    fitArtwork: () => void;
    resetView: () => void;
  } | null = null;

  let exportMenuBtn!: HTMLButtonElement;
  const studioBar = el(
    'div',
    { className: 'qv-studio-topbar' },
    el(
      'div',
      { className: 'bv-subbar-group' },
      wrapModeSel,
      makeToolToggleBtn('undo', 'Undo', false, 'Undo last cover edit (Ctrl+Z)', () => performCoverUndo(actions), undoStack.length === 0),
      makeToolToggleBtn('redo', 'Redo', false, 'Redo undone cover edit (Ctrl+Y)', () => performCoverRedo(actions), redoStack.length === 0),
      makeToolToggleBtn(
        'grid-snap',
        'Grid',
        showGridOverlay,
        'Toggle visual alignment grid overlay',
        () => mutateCover(actions, (c) => ({ ...c, showGrid: !showGridOverlay }), true, false),
      ),
      makeToolToggleBtn(
        'magnet',
        'Snap',
        snapGridEnabled,
        'Magnetic grid snapping (hold Ctrl while dragging to bypass)',
        () => mutateCover(actions, (c) => ({ ...c, snapToGrid: !snapGridEnabled }), true, false),
      ),
      makeToolToggleBtn(
        'guides',
        'Bleed',
        showBleedGuides,
        'Show print trim and safe-zone margin border',
        () => mutateCover(actions, (c) => ({ ...c, showGuides: !showBleedGuides }), true, false),
      ),
      makeToolToggleBtn(
        'trim-clip',
        'Trim View',
        clipToBoard,
        'Toggle board edge clipping (off reveals full pasteboard bleed)',
        () => mutateCover(actions, (c) => ({ ...c, clipToBoard: !clipToBoard }), true, false),
      ),
    ),
    el(
      'div',
      { className: 'bv-subbar-group' },
      makeToolToggleBtn('zoom-out', 'Zoom Out', false, 'Zoom canvas out (min 10%)', () => {
        const step = studioZoom <= 0.5 ? 0.05 : 0.15;
        const target = Math.max(0.1, Number((studioZoom - step).toFixed(2)));
        zoomNavController?.applyZoom(target);
      }),
      el('button', {
        className: 'bv-mini-btn',
        dataset: { coverZoomReadout: '1' },
        text: `${Math.round(studioZoom * 100)}%`,
        tooltip: { title: 'Reset Zoom (Ctrl/Cmd + 0)', short: 'Click to reset zoom to 100% and center canvas.' },
        attrs: { type: 'button' },
        on: { click: () => zoomNavController?.resetView() },
      }),
      el(
        'select',
        {
          className: 'bv-select qv-cover-zoom-select',
          dataset: { coverZoomSelect: '1' },
          attrs: { 'aria-label': 'Zoom level preset' },
          style: { minWidth: '82px' },
          on: {
            change: (ev) => {
              const sel = ev.currentTarget as HTMLSelectElement;
              if (sel.value === 'fit') {
                zoomNavController?.fitArtboard();
                return;
              }
              const parsed = Number.parseFloat(sel.value);
              if (Number.isFinite(parsed) && parsed > 0) zoomNavController?.applyZoom(parsed);
            },
          },
        },
        el('option', {
          text: `${Math.round(studioZoom * 100)}%`,
          attrs: {
            value: 'custom',
            selected: !COVER_ZOOM_PRESETS.some((p) => Math.abs(p - studioZoom) < 0.005),
            hidden: COVER_ZOOM_PRESETS.some((p) => Math.abs(p - studioZoom) < 0.005),
          },
        }),
        ...COVER_ZOOM_PRESETS.map((preset) =>
          el('option', {
            text: `${Math.round(preset * 100)}%`,
            attrs: { value: String(preset), selected: Math.abs(preset - studioZoom) < 0.005 },
          }),
        ),
        el('option', { text: 'Fit to Window', attrs: { value: 'fit' } }),
      ),
      makeToolToggleBtn('zoom-in', 'Zoom In', false, 'Zoom canvas in (max 500%)', () => {
        const step = studioZoom < 0.5 ? 0.05 : 0.25;
        const target = Math.min(5, Number((studioZoom + step).toFixed(2)));
        zoomNavController?.applyZoom(target);
      }),
      el('button', {
        className: 'bv-mini-btn',
        text: 'Fit',
        tooltip: { title: 'Fit Cover to Viewport', short: 'Scale artboard cleanly to available canvas space.' },
        attrs: { type: 'button' },
        on: { click: () => zoomNavController?.fitArtboard() },
      }),
      detailModeSel,
      el(
        'button',
        {
          className: 'bv-btn',
          attrs: { type: 'button' },
          tooltip: { title: 'Print Interior PDF', short: 'Print formatted pages or save to PDF.' },
          on: { click: () => actions.printTypeset() },
        },
        icon('printer', 13),
        'Print',
      ),
      (exportMenuBtn = el(
        'button',
        {
          className: 'bv-btn bv-btn-primary',
          attrs: { type: 'button' },
          on: { click: () => openExportPopover(exportMenuBtn) },
        },
        icon('download', 13),
        'Export',
        icon('chevron-down', 12),
      )),
    ),
  );

  // --- Left Rail (no Jacket tab; hover tooltips placed to the RIGHT) ---
  const toolTabs: Array<{ id: StudioToolTab; ic: IconName; label: string; desc: string }> = [
    { id: 'templates', ic: 'cover', label: 'Templates', desc: 'Blank canvas, cover designs, fonts & palettes' },
    { id: 'text', ic: 'type-tool', label: 'Text', desc: 'Click or drag typography layers onto any face' },
    { id: 'shapes', ic: 'shapes', label: 'Shapes', desc: 'Click or drag shapes & frames onto any face' },
    { id: 'ornaments', ic: 'ornament', label: 'Ornaments', desc: 'Emblems, dividers & scanner code blocks' },
    { id: 'uploads', ic: 'image', label: 'Uploads', desc: 'Uploaded artwork shelf & drag-and-drop placement' },
    { id: 'background', ic: 'palette', label: 'Backdrop', desc: 'Gradients, colors & photo FX for all cover parts' },
    ...(isDesktopProCover
      ? [
          { id: 'draw' as const, ic: 'pen-tool' as const, label: 'Vector', desc: 'Pen, Curvature, Node Editor, Pencil & Pathfinder' },
          { id: 'variants' as const, ic: 'split' as const, label: 'Drafts', desc: 'Save & compare cover drafts' },
          { id: 'collab' as const, ic: 'collab' as const, label: 'Collab', desc: 'Review pins & .qvdesign exchange' },
        ]
      : []),
  ];

  const rail = el('nav', { className: 'qv-studio-rail', attrs: { 'aria-label': 'Cover design tools' } });
  for (const t of toolTabs) {
    rail.appendChild(
      el(
        'button',
        {
          className: `qv-rail-btn${activeToolTab === t.id ? ' is-active' : ''}`,
          attrs: { type: 'button', 'aria-label': t.label },
          tooltip: { title: t.label, short: t.desc, placement: 'right' },
          on: {
            click: () => {
              activeToolTab = t.id;
              renderCoverStudio(container, actions);
            },
          },
        },
        icon(t.ic, 17),
        detailMode !== 'icons' ? el('span', { className: 'qv-rail-label', text: t.label }) : null,
      ),
    );
  }

  const leftBody = el('div', { className: 'qv-studio-left-body' });
  const fontChoices = getAllAvailableFontChoices();

  const wireDraggableAsset = (node: HTMLElement, payload: StudioDragPayload) => {
    node.setAttribute('draggable', 'true');
    node.addEventListener('dragstart', (e) => {
      activeAssetDrag = payload;
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'copy';
        try {
          e.dataTransfer.setData('application/x-quillvibe-asset', JSON.stringify(payload));
        } catch {
          // Fallback to activeAssetDrag
        }
      }
    });
    node.addEventListener('dragend', () => {
      activeAssetDrag = null;
    });
  };

  if (activeToolTab === 'templates') {
    const presetGrid = el('div', { className: 'qv-template-grid' });
    for (const preset of COVER_TEMPLATES) {
      presetGrid.appendChild(
        el(
          'button',
          {
            className: `qv-template-swatch${cover.template === preset.id ? ' is-active' : ''}`,
            attrs: { type: 'button' },
            tooltip: {
              title: preset.label,
              short: preset.id === 'blank' ? 'Switch to an unadorned cover template.' : `Apply ${preset.label} colors, shapes & emblems.`,
              placement: 'right',
            },
            on: {
              click: () => mutateCover(actions, (c) => applyTemplateToCover(c, preset.id as CoverTemplateId, project)),
            },
          },
          buildTemplateSwatchThumb(preset),
          el('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1px', width: '100%' } },
            el('span', { className: 'qv-swatch-name', text: preset.label }),
            el('span', { className: 'qv-swatch-cat', text: preset.category }),
          ),
        ),
      );
    }

    const coverFontSel = el(
      'select',
      {
        className: 'bv-input',
        on: {
          change: () =>
            mutateCover(actions, (c) => ({
              ...c,
              customFontFamily: coverFontSel.value || undefined,
            })),
        },
      },
      el('option', { text: 'Use Interior Book Typeface', attrs: { value: '', selected: !cover.customFontFamily } }),
      ...fontChoices.map((f) => el('option', { text: f.label, attrs: { value: f.id, selected: cover.customFontFamily === f.id } })),
    );

    const colorInput = (val: string, cb: (hex: string) => void) =>
      el('input', {
        attrs: { type: 'color', value: val },
        style: { width: '100%', height: '30px', border: '1px solid var(--border-hairline)', background: 'transparent', borderRadius: '4px', cursor: 'pointer' },
        on: { change: (e) => cb((e.target as HTMLInputElement).value) },
      });

    leftBody.append(
      el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' } },
        el('span', { className: 'bv-panel-title', text: 'Templates & Palettes' }),
        el('button', {
          className: 'bv-mini-btn',
          text: 'Clear All Layers',
          tooltip: { title: 'Start Fresh Blank Design', short: 'Remove all placed shapes, graphics, paths & custom text.', placement: 'right' },
          attrs: { type: 'button' },
          on: {
            click: () => {
              clearCoverSelection();
              mutateCover(actions, (c) => resetCoverToBlank(c, project));
              actions.notify('Reset cover studio to clean blank canvas');
            },
          },
        }),
      ),
      presetGrid,
      el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Master Cover Font' }), coverFontSel),
      el(
        'div',
        { style: { display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '6px' } },
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Front' }), colorInput(cover.backgroundColor, (v) => mutateCover(actions, (c) => ({ ...c, backgroundColor: v })))),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Back' }), colorInput(cover.backBackgroundColor || cover.backgroundColor, (v) => mutateCover(actions, (c) => ({ ...c, backBackgroundColor: v })))),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Spine' }), colorInput(cover.spineBackgroundColor || cover.backgroundColor, (v) => mutateCover(actions, (c) => ({ ...c, spineBackgroundColor: v })))),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Accent' }), colorInput(cover.accentColor, (v) => mutateCover(actions, (c) => ({ ...c, accentColor: v })))),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Ink' }), colorInput(cover.textColor, (v) => mutateCover(actions, (c) => ({ ...c, textColor: v })))),
      ),
    );
  } else if (activeToolTab === 'text') {
    const addTextCard = (label: string, sample: string, size: number, weight: '400' | '500' | '600' | '700', upper = false) => {
      const btn = el(
        'button',
        {
          className: 'bv-btn qv-drag-asset-btn',
          style: { justifyContent: 'space-between', width: '100%' },
          attrs: { type: 'button' },
          tooltip: { title: label, short: 'Click to add or drag onto any cover face.', placement: 'right' },
          on: {
            click: () =>
              placeStudioPayloadAt(activeTargetFace(), {
                kind: 'text',
                sample,
                fontSize: size,
                fontWeight: weight,
                uppercase: upper,
              }),
          },
        },
        el('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '8px', minWidth: '0', overflow: 'hidden', textOverflow: 'ellipsis' } }, icon('type-tool', 14), label),
        el('span', { className: 'bv-mono-tag', text: `${size}px` }),
      );
      wireDraggableAsset(btn, { kind: 'text', sample, fontSize: size, fontWeight: weight, uppercase: upper });
      return btn;
    };

    leftBody.append(
      el('span', { className: 'bv-panel-title', text: 'Typography Layers' }),
      el('p', { className: 'bv-label', text: 'Click a style or drag directly onto any cover face.' }),
      addTextCard('Display Title', 'A NEW EDITION', 30, '700', true),
      addTextCard('Chapter / Series Kicker', 'BOOK ONE · COLLECTOR PRESS', 12, '600', true),
      addTextCard('Subheading / Tagline', 'An Unforgettable Literary Tale', 17, '500', false),
      addTextCard('Praise / Review Quote', '“Luminous prose from the opening line.”', 13, '400', false),
      addTextCard('Body Paragraph Block', 'Add custom commentary, notes, or edition credits anywhere on your cover.', 12, '400', false),
      el('span', { className: 'bv-panel-title', text: 'Core Book Fields', style: { marginTop: '8px' } }),
      ...(['title', 'subtitle', 'author', 'edition', 'signature'] as CoverElementKey[]).map((key) =>
        el('button', {
          className: `bv-mini-btn${activeSelectionKind === 'element' && activeElementKey === key ? ' is-active' : ''}`,
          text: key.charAt(0).toUpperCase() + key.slice(1),
          attrs: { type: 'button' },
          on: {
            click: () => {
              setSingleSelection(cover, 'element', key, false);
              activeInspectorTab = 'properties';
              renderCoverStudio(container, actions);
            },
          },
        }),
      ),
    );
  } else if (activeToolTab === 'shapes') {
    const grid = el('div', { className: 'qv-asset-grid' });
    for (const item of SHAPES_CATALOG) {
      const btn = el(
        'button',
        {
          className: 'qv-asset-tile',
          attrs: { type: 'button' },
          tooltip: { title: item.label, short: 'Click to insert or drag directly onto the cover.', placement: 'right' },
          on: { click: () => placeStudioPayloadAt(activeTargetFace(), { kind: 'shape', shapeKind: item.kind }) },
        },
        renderMiniShapeIcon(item.kind),
        el('span', { className: 'qv-asset-tile-label', text: item.label }),
      );
      wireDraggableAsset(btn, { kind: 'shape', shapeKind: item.kind });
      grid.appendChild(btn);
    }
    leftBody.append(
      el('span', { className: 'bv-panel-title', text: 'SHAPES & FRAMES' }),
      el('p', { className: 'bv-label', text: 'Drag any shape or frame directly onto the cover board.' }),
      grid,
    );
  } else if (activeToolTab === 'ornaments') {
    const grid = el('div', { className: 'qv-asset-grid' });
    for (const orn of BUILT_IN_COVER_ORNAMENTS) {
      const svgUrl = encodeSvgStringToDataUrl(orn.svgMarkup);
      const btn = el(
        'button',
        {
          className: 'qv-asset-tile',
          attrs: { type: 'button' },
          tooltip: { title: orn.name, short: 'Click to place or drag directly onto the cover.', placement: 'right' },
          on: {
            click: () =>
              placeStudioPayloadAt(activeTargetFace(), {
                kind: 'ornament',
                label: orn.name,
                dataUrl: svgUrl,
                assetKind: 'svg',
              }),
          },
        },
        el('img', {
          attrs: { src: svgUrl, alt: orn.name },
          style: { width: '34px', height: '24px', objectFit: 'contain', pointerEvents: 'none' },
        }),
        el('span', { className: 'qv-asset-tile-label', text: orn.name }),
      );
      wireDraggableAsset(btn, { kind: 'ornament', label: orn.name, dataUrl: svgUrl, assetKind: 'svg' });
      grid.appendChild(btn);
    }

    const bcTile = el(
      'button',
      {
        className: 'qv-asset-tile',
        attrs: { type: 'button' },
        tooltip: { title: 'Scanner / ISBN Barcode', short: 'Add or select the movable ISBN / Code-128 / QR block.', placement: 'right' },
        on: {
          click: () =>
            placeStudioPayloadAt(activeTargetFace() === 'spine' ? 'back' : activeTargetFace(), {
              kind: 'barcode',
              label: 'Scanner Code',
            }),
        },
      },
      icon('barcode', 22),
      el('span', { className: 'qv-asset-tile-label', text: 'Scanner Code' }),
    );
    wireDraggableAsset(bcTile, { kind: 'barcode', label: 'Scanner Code' });
    grid.appendChild(bcTile);

    leftBody.append(
      el('span', { className: 'bv-panel-title', text: 'ORNAMENTS & EMBLEMS' }),
      el('p', { className: 'bv-label', text: 'Drag emblems, dividers, or scanner codes onto any cover face.' }),
      grid,
    );
  } else if (activeToolTab === 'uploads') {
    const pasteUrlIn = el('input', {
      className: 'bv-input',
      attrs: { type: 'url', placeholder: 'https://example.com/artwork.png', 'aria-label': 'Paste image URL' },
    });
    const pasteStatusEl = el('div', { className: 'bv-label' });
    const applyPastedUrl = async (asBackground: boolean) => {
      const raw = pasteUrlIn.value.trim();
      if (!raw) {
        pasteStatusEl.textContent = 'Enter an https:// image URL or data:image URI first.';
        return;
      }
      pasteStatusEl.textContent = 'Downloading & embedding locally…';
      try {
        const embeddedUrl = await loadImageUrlAsDataUrl(raw, 1400);
        if (asBackground) {
          const sc = scopeBackdropTarget();
          mutateCover(actions, (c) => {
            const withShelf = registerUploadedAsset(c, 'Remote Artwork', embeddedUrl, 'image');
            if (sc === 'back') return { ...withShelf, backBackgroundImageDataUrl: embeddedUrl };
            if (sc === 'spine') return { ...withShelf, spineBackgroundImageDataUrl: embeddedUrl };
            return { ...withShelf, backgroundImageDataUrl: embeddedUrl };
          });
          actions.notify('Embedded remote image as cover backdrop');
        } else {
          const face = activeTargetFace();
          const layer = createGraphicLayerFromDataUrl(face, 'Embedded Artwork', embeddedUrl, 'image');
          setSingleSelection(cover, 'graphic', layer.id, false);
          mutateCover(actions, (c) => {
            const withShelf = registerUploadedAsset(c, 'Embedded Artwork', embeddedUrl, 'image');
            return { ...withShelf, graphicLayers: [...(withShelf.graphicLayers ?? []), layer] };
          });
          actions.notify(`Placed image on ${face} cover`);
        }
        pasteUrlIn.value = '';
        pasteStatusEl.textContent = 'Saved in Uploads library.';
      } catch (err) {
        pasteStatusEl.textContent = err instanceof Error ? err.message : 'Unable to load image URL.';
      }
    };

    const shelfGrid = el('div', { className: 'qv-uploads-shelf' });
    if (uploadedAssets.length === 0) {
      shelfGrid.appendChild(
        el('p', {
          className: 'bv-label',
          text: 'Uploaded SVGs, PNGs, and artworks appear here so you can drag and reuse them across faces.',
        }),
      );
    } else {
      for (const asset of uploadedAssets) {
        const card = el('div', { className: 'qv-upload-card' });
        const thumbBtn = el(
          'button',
          {
            className: 'qv-upload-thumb-btn',
            attrs: { type: 'button' },
            tooltip: { title: asset.name, short: 'Click to place on active face or drag directly onto cover.', placement: 'right' },
            on: {
              click: () =>
                placeStudioPayloadAt(activeTargetFace(), {
                  kind: 'upload',
                  label: asset.name,
                  dataUrl: asset.dataUrl,
                  assetKind: asset.kind,
                }),
            },
          },
          el('img', {
            attrs: { src: asset.dataUrl, alt: asset.name },
            style: { width: '100%', height: '62px', objectFit: 'contain', display: 'block', pointerEvents: 'none' },
          }),
          el('span', { className: 'qv-asset-tile-label', text: asset.name }),
        );
        wireDraggableAsset(thumbBtn, { kind: 'upload', label: asset.name, dataUrl: asset.dataUrl, assetKind: asset.kind });
        const actionsRow = el(
          'div',
          { className: 'qv-upload-card-actions' },
          el('button', {
            className: 'bv-mini-btn',
            text: 'Backdrop',
            tooltip: { title: 'Use as Cover Backdrop', short: 'Apply this upload to the selected Backdrop part.', placement: 'right' },
            attrs: { type: 'button' },
            on: {
              click: () => {
                const sc = scopeBackdropTarget();
                mutateCover(actions, (c) => {
                  if (sc === 'back') return { ...c, backBackgroundImageDataUrl: asset.dataUrl };
                  if (sc === 'spine') return { ...c, spineBackgroundImageDataUrl: asset.dataUrl };
                  return { ...c, backgroundImageDataUrl: asset.dataUrl };
                });
                actions.notify(`Applied "${asset.name}" as backdrop`);
              },
            },
          }),
          el(
            'button',
            {
              className: 'bv-icon-tiny',
              attrs: { type: 'button', 'aria-label': `Remove ${asset.name} from shelf` },
              tooltip: { title: 'Remove from Uploads Shelf', short: 'Removes thumbnail from library without deleting placed canvas layers.', placement: 'right' },
              on: {
                click: () => {
                  const nextShelf = uploadedAssets.filter((x) => x.id !== asset.id && x.dataUrl !== asset.dataUrl);
                  writeUploadedShelf(nextShelf);
                  mutateCover(actions, (c) => ({ ...c, uploadedAssets: nextShelf }), true, false);
                },
              },
            },
            icon('trash', 12),
          ),
        );
        card.append(thumbBtn, actionsRow);
        shelfGrid.appendChild(card);
      }
    }

    leftBody.append(
      el('span', { className: 'bv-panel-title', text: 'Uploaded Graphics & Artworks' }),
      el(
        'button',
        {
          className: 'bv-btn bv-btn-primary',
          attrs: { type: 'button' },
          on: { click: () => layerFileInput.click() },
        },
        icon('image', 14),
        'Upload Graphic / Photo Layer…',
      ),
      el(
        'button',
        {
          className: 'bv-btn',
          attrs: { type: 'button' },
          on: { click: () => artFileInput.click() },
        },
        'Upload Cover Backdrop Photo…',
      ),
      shelfGrid,
      ...(isDesktopProCover
        ? [
            el('hr', { style: { border: '0', borderTop: '1px solid var(--border-subtle)', margin: '6px 0' } }),
            el('span', { className: 'bv-panel-title', text: 'Paste Image URL (HTTPS)' }),
            pasteUrlIn,
            el(
              'div',
              { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
              el('button', { className: 'bv-mini-btn bv-btn-primary', text: 'Add Layer', attrs: { type: 'button' }, on: { click: () => void applyPastedUrl(false) } }),
              el('button', { className: 'bv-mini-btn', text: 'Set Backdrop', attrs: { type: 'button' }, on: { click: () => void applyPastedUrl(true) } }),
            ),
            pasteStatusEl,
          ]
        : []),
      artFileInput,
      layerFileInput,
    );
  } else if (activeToolTab === 'background') {
    const scope = scopeBackdropTarget();
    const scopeSel = el(
      'select',
      {
        className: 'bv-input',
        on: {
          change: () =>
            mutateCover(
              actions,
              (c) => ({ ...c, bgApplyScope: scopeSel.value as 'all' | 'front' | 'back' | 'spine' }),
              true,
              false,
            ),
        },
      },
      el('option', { text: 'All Cover Parts (Front, Back, Spine & Flaps)', attrs: { value: 'all', selected: scope === 'all' } }),
      el('option', { text: 'Front Cover Only', attrs: { value: 'front', selected: scope === 'front' } }),
      el('option', { text: 'Back Cover & Flaps Only', attrs: { value: 'back', selected: scope === 'back' } }),
      el('option', { text: 'Spine Only', attrs: { value: 'spine', selected: scope === 'spine' } }),
    );

    const activeFaceForScope: CoverFaceId = scope === 'back' ? 'back' : scope === 'spine' ? 'spine' : 'front';
    const currentBd = resolveFaceBackdrop(cover, activeFaceForScope);

    const spanWrapChk = el('input', {
      className: 'bv-lever',
      attrs: { type: 'checkbox', role: 'switch', checked: Boolean(cover.bgImageSpanWrap) },
      on: { change: () => mutateCover(actions, (c) => ({ ...c, bgImageSpanWrap: spanWrapChk.checked })) },
    });

    const baseColorIn = el('input', {
      attrs: { type: 'color', value: currentBd.baseColor },
      style: { width: '100%', height: '30px', border: '1px solid var(--border-hairline)', background: 'transparent', borderRadius: '4px' },
      on: {
        change: () =>
          mutateCover(actions, (c) => {
            if (scope === 'back') return { ...c, backBackgroundColor: baseColorIn.value };
            if (scope === 'spine') return { ...c, spineBackgroundColor: baseColorIn.value };
            if (scope === 'front') return { ...c, backgroundColor: baseColorIn.value };
            return {
              ...c,
              backgroundColor: baseColorIn.value,
              backBackgroundColor: baseColorIn.value,
              spineBackgroundColor: baseColorIn.value,
            };
          }),
      },
    });

    const bgModeSel = el(
      'select',
      {
        className: 'bv-input',
        on: {
          change: () =>
            mutateCover(actions, (c) => {
              const modeVal = bgModeSel.value as 'solid' | 'linear-gradient' | 'radial-gradient';
              if (scope === 'back') return { ...c, backBgMode: modeVal };
              if (scope === 'spine') return { ...c, spineBgMode: modeVal };
              if (scope === 'front') return { ...c, bgMode: modeVal };
              return { ...c, bgMode: modeVal, backBgMode: modeVal, spineBgMode: modeVal };
            }),
        },
      },
      el('option', { text: 'Solid Color', attrs: { value: 'solid', selected: currentBd.bgMode === 'solid' } }),
      el('option', { text: 'Linear Gradient', attrs: { value: 'linear-gradient', selected: currentBd.bgMode === 'linear-gradient' } }),
      el('option', { text: 'Radial Vignette', attrs: { value: 'radial-gradient', selected: currentBd.bgMode === 'radial-gradient' } }),
    );

    const gradEndIn = el('input', {
      attrs: { type: 'color', value: currentBd.gradientEnd },
      style: { width: '100%', height: '30px', border: '1px solid var(--border-hairline)', background: 'transparent', borderRadius: '4px' },
      on: {
        change: () =>
          mutateCover(actions, (c) => {
            if (scope === 'back') return { ...c, backBgGradientEnd: gradEndIn.value };
            if (scope === 'spine') return { ...c, spineBgGradientEnd: gradEndIn.value };
            if (scope === 'front') return { ...c, bgGradientEnd: gradEndIn.value };
            return { ...c, bgGradientEnd: gradEndIn.value, backBgGradientEnd: gradEndIn.value, spineBgGradientEnd: gradEndIn.value };
          }),
      },
    });

    let angleLbl: HTMLElement | null = null;
    const angleRange = el('input', {
      attrs: { type: 'range', min: 0, max: 360, step: 5, value: cover.bgGradientAngle ?? 155 },
      on: {
        input: () => {
          const val = Number(angleRange.value);
          if (angleLbl) angleLbl.textContent = `Gradient Angle (${val}°)`;
        },
        change: () => mutateCover(actions, (c) => ({ ...c, bgGradientAngle: Number(angleRange.value) })),
      },
    });

    const syncBackdropFiltersDom = (b: number, ct: number, sat: number, blur: number, op: number, vig: number) => {
      const fStr = `brightness(${b}%) contrast(${ct}%) saturate(${sat}%) blur(${blur}px)`;
      container.querySelectorAll<HTMLElement>('.bv-cover-bg-img').forEach((n) => {
        n.style.filter = fStr;
      });
      container.querySelectorAll<HTMLElement>('.bv-cover-bg-dim').forEach((n) => {
        n.style.opacity = String(op);
      });
      container.querySelectorAll<HTMLElement>('.bv-cover-bg-vignette').forEach((n) => {
        n.style.opacity = String(vig / 100);
      });
    };

    let dimLabelEl: HTMLElement | null = null;
    let brightLabelEl: HTMLElement | null = null;
    let contrastLabelEl: HTMLElement | null = null;
    let satLabelEl: HTMLElement | null = null;
    let vigLabelEl: HTMLElement | null = null;
    let blurLabelEl: HTMLElement | null = null;

    const getCurFx = () => ({
      op: Number(overlayRange.value),
      b: Number(brightIn.value),
      ct: Number(contrastIn.value),
      sat: Number(satIn.value),
      vig: Number(vigIn.value),
      bl: Number(blurIn.value),
    });

    const overlayRange = el('input', {
      attrs: { type: 'range', min: 0, max: 0.85, step: 0.05, value: cover.imageOverlayOpacity },
      on: {
        pointerdown: () => recordSliderBaseline(cover),
        input: () => {
          const fx = getCurFx();
          if (dimLabelEl) dimLabelEl.textContent = `Overlay Dim (${Math.round(fx.op * 100)}%)`;
          syncBackdropFiltersDom(fx.b, fx.ct, fx.sat, fx.bl, fx.op, fx.vig);
          mutateCover(actions, (c) => ({ ...c, imageOverlayOpacity: fx.op }), false, false);
        },
        change: () => {
          mutateCover(actions, (c) => ({ ...c, imageOverlayOpacity: Number(overlayRange.value) }), true, false);
          commitSliderBaseline();
        },
      },
    });
    const brightIn = el('input', {
      attrs: { type: 'range', min: 50, max: 160, step: 5, value: cover.bgBrightnessPct ?? 100 },
      on: {
        pointerdown: () => recordSliderBaseline(cover),
        input: () => {
          const fx = getCurFx();
          if (brightLabelEl) brightLabelEl.textContent = `Brightness (${fx.b}%)`;
          syncBackdropFiltersDom(fx.b, fx.ct, fx.sat, fx.bl, fx.op, fx.vig);
          mutateCover(actions, (c) => ({ ...c, bgBrightnessPct: fx.b }), false, false);
        },
        change: () => {
          mutateCover(actions, (c) => ({ ...c, bgBrightnessPct: Number(brightIn.value) }), true, false);
          commitSliderBaseline();
        },
      },
    });
    const contrastIn = el('input', {
      attrs: { type: 'range', min: 60, max: 160, step: 5, value: cover.bgContrastPct ?? 100 },
      on: {
        pointerdown: () => recordSliderBaseline(cover),
        input: () => {
          const fx = getCurFx();
          if (contrastLabelEl) contrastLabelEl.textContent = `Contrast (${fx.ct}%)`;
          syncBackdropFiltersDom(fx.b, fx.ct, fx.sat, fx.bl, fx.op, fx.vig);
          mutateCover(actions, (c) => ({ ...c, bgContrastPct: fx.ct }), false, false);
        },
        change: () => {
          mutateCover(actions, (c) => ({ ...c, bgContrastPct: Number(contrastIn.value) }), true, false);
          commitSliderBaseline();
        },
      },
    });
    const satIn = el('input', {
      attrs: { type: 'range', min: 0, max: 200, step: 5, value: cover.bgSaturationPct ?? 100 },
      on: {
        pointerdown: () => recordSliderBaseline(cover),
        input: () => {
          const fx = getCurFx();
          if (satLabelEl) satLabelEl.textContent = `Saturation (${fx.sat}%)`;
          syncBackdropFiltersDom(fx.b, fx.ct, fx.sat, fx.bl, fx.op, fx.vig);
          mutateCover(actions, (c) => ({ ...c, bgSaturationPct: fx.sat }), false, false);
        },
        change: () => {
          mutateCover(actions, (c) => ({ ...c, bgSaturationPct: Number(satIn.value) }), true, false);
          commitSliderBaseline();
        },
      },
    });
    const vigIn = el('input', {
      attrs: { type: 'range', min: 0, max: 90, step: 5, value: cover.bgVignettePct ?? 0 },
      on: {
        pointerdown: () => recordSliderBaseline(cover),
        input: () => {
          const fx = getCurFx();
          if (vigLabelEl) vigLabelEl.textContent = `Edge Vignette (${fx.vig}%)`;
          syncBackdropFiltersDom(fx.b, fx.ct, fx.sat, fx.bl, fx.op, fx.vig);
          mutateCover(actions, (c) => ({ ...c, bgVignettePct: fx.vig }), false, false);
        },
        change: () => {
          mutateCover(actions, (c) => ({ ...c, bgVignettePct: Number(vigIn.value) }), true, false);
          commitSliderBaseline();
        },
      },
    });
    const blurIn = el('input', {
      attrs: { type: 'range', min: 0, max: 14, step: 1, value: cover.bgBlurPx ?? 0 },
      on: {
        pointerdown: () => recordSliderBaseline(cover),
        input: () => {
          const fx = getCurFx();
          if (blurLabelEl) blurLabelEl.textContent = `Background Blur (${fx.bl}px)`;
          syncBackdropFiltersDom(fx.b, fx.ct, fx.sat, fx.bl, fx.op, fx.vig);
          mutateCover(actions, (c) => ({ ...c, bgBlurPx: fx.bl }), false, false);
        },
        change: () => {
          mutateCover(actions, (c) => ({ ...c, bgBlurPx: Number(blurIn.value) }), true, false);
          commitSliderBaseline();
        },
      },
    });

    leftBody.append(
      el('span', { className: 'bv-panel-title', text: 'Backdrop & Photo FX' }),
      el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Apply Backdrop To' }), scopeSel),
      el('label', { className: 'bv-check-row' }, spanWrapChk, el('span', { text: 'Span Image Across Full Wrap' })),
      el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Base Color' }), baseColorIn),
      el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Fill Style' }), bgModeSel),
      el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Gradient Secondary Color' }), gradEndIn),
      el('div', { className: 'bv-field' }, (angleLbl = el('label', { className: 'bv-label', text: `Gradient Angle (${cover.bgGradientAngle ?? 155}°)` })), angleRange),
      el(
        'div',
        { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
        el('button', {
          className: 'bv-mini-btn bv-btn-primary',
          text: currentBd.imageDataUrl ? 'Replace Photo…' : 'Set Backdrop Photo…',
          attrs: { type: 'button' },
          on: { click: () => artFileInput.click() },
        }),
        ...(currentBd.imageDataUrl
          ? [
              el('button', {
                className: 'bv-mini-btn',
                text: 'Clear Photo',
                attrs: { type: 'button' },
                on: {
                  click: () =>
                    mutateCover(actions, (c) => {
                      if (scope === 'back') return { ...c, backBackgroundImageDataUrl: '' };
                      if (scope === 'spine') return { ...c, spineBackgroundImageDataUrl: '' };
                      if (scope === 'front') return { ...c, backgroundImageDataUrl: '' };
                      return { ...c, backgroundImageDataUrl: '', backBackgroundImageDataUrl: '', spineBackgroundImageDataUrl: '' };
                    }),
                },
              }),
            ]
          : []),
      ),
      el('div', { className: 'bv-field' }, (dimLabelEl = el('label', { className: 'bv-label', text: `Overlay Dim (${Math.round(cover.imageOverlayOpacity * 100)}%)` })), overlayRange),
      el('div', { className: 'bv-field' }, (brightLabelEl = el('label', { className: 'bv-label', text: `Brightness (${cover.bgBrightnessPct ?? 100}%)` })), brightIn),
      el('div', { className: 'bv-field' }, (contrastLabelEl = el('label', { className: 'bv-label', text: `Contrast (${cover.bgContrastPct ?? 100}%)` })), contrastIn),
      el('div', { className: 'bv-field' }, (satLabelEl = el('label', { className: 'bv-label', text: `Saturation (${cover.bgSaturationPct ?? 100}%)` })), satIn),
      el('div', { className: 'bv-field' }, (vigLabelEl = el('label', { className: 'bv-label', text: `Edge Vignette (${cover.bgVignettePct ?? 0}%)` })), vigIn),
      el('div', { className: 'bv-field' }, (blurLabelEl = el('label', { className: 'bv-label', text: `Background Blur (${cover.bgBlurPx ?? 0}px)` })), blurIn),
      el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Grid Spacing' }), el('input', {
        attrs: { type: 'range', min: 2, max: 10, step: 1, value: gridStepPct },
        on: { change: (e) => mutateCover(actions, (c) => ({ ...c, gridSizePx: Number((e.target as HTMLInputElement).value) })) },
      })),
      artFileInput,
    );
  } else if (isDesktopProCover && activeToolTab === 'draw') {
    const strokeColIn = el('input', {
      attrs: { type: 'color', value: drawStrokeColor },
      on: { change: () => { drawStrokeColor = strokeColIn.value; } },
    });
    const fillColIn = el('input', {
      attrs: { type: 'color', value: drawFillColor === 'transparent' ? cover.accentColor : drawFillColor },
      on: { change: () => { drawFillColor = fillColIn.value; } },
    });
    const strokeWIn = el('input', {
      attrs: { type: 'range', min: 1, max: 24, step: 1, value: drawStrokeWidth },
      on: { input: () => { drawStrokeWidth = Number(strokeWIn.value); } },
    });
    const dashIn = el(
      'select',
      { className: 'bv-input', on: { change: () => { drawStrokeDash = dashIn.value as NonNullable<CoverPathLayer['strokeDash']>; } } },
      el('option', { text: 'Solid Stroke', attrs: { value: 'solid', selected: drawStrokeDash === 'solid' } }),
      el('option', { text: 'Dashed', attrs: { value: 'dashed', selected: drawStrokeDash === 'dashed' } }),
      el('option', { text: 'Dotted', attrs: { value: 'dotted', selected: drawStrokeDash === 'dotted' } }),
      el('option', { text: 'Dash-Dot', attrs: { value: 'dash-dot', selected: drawStrokeDash === 'dash-dot' } }),
      el('option', { text: 'Long Dash', attrs: { value: 'long-dash', selected: drawStrokeDash === 'long-dash' } }),
    );
    const blendSel = el(
      'select',
      { className: 'bv-input', on: { change: () => { drawBlendMode = blendSel.value as CoverBlendMode; } } },
      ...COVER_BLEND_MODES.map((m) => el('option', { text: m.label, attrs: { value: m.id, selected: drawBlendMode === m.id } })),
    );
    const closedChk = el('input', {
      className: 'bv-lever',
      attrs: { type: 'checkbox', role: 'switch', checked: drawClosedPath },
      on: { change: () => { drawClosedPath = closedChk.checked; } },
    });
    const smoothRange = el('input', {
      attrs: { type: 'range', min: 0.1, max: 1, step: 0.05, value: pencilSmoothing },
      on: { change: () => { pencilSmoothing = Number(smoothRange.value); } },
    });

    const toolBtn = (t: StudioCanvasTool, lbl: string) =>
      el('button', {
        className: `bv-mini-btn${activeCanvasTool === t ? ' is-active' : ''}`,
        text: lbl,
        attrs: { type: 'button' },
        on: { click: () => setActiveCanvasTool(t) },
      });

    const commitPendingPen = (forceClose: boolean) => {
      if (pendingPenPoints.length < 2) return;
      const pts = activeCanvasTool === 'curvature'
        ? autoSmoothCatmullRom(pendingPenPoints, forceClose || drawClosedPath, 0.28)
        : pendingPenPoints.map((p) => ({ ...p }));
      const created = createPathLayer(activeTargetFace(), pts, {
        name: `Vector Path ${(cover.pathLayers?.length ?? 0) + 1}`,
        closed: forceClose || drawClosedPath,
        strokeColor: drawStrokeColor,
        strokeWidth: drawStrokeWidth,
        fillColor: forceClose || drawClosedPath ? fillColIn.value : 'transparent',
        blendMode: drawBlendMode,
      });
      created.strokeDash = drawStrokeDash;
      pendingPenPoints = [];
      setSingleSelection(cover, 'path', created.id, false);
      activeCanvasTool = 'select';
      mutateCover(actions, (c) => ({ ...c, pathLayers: [...(c.pathLayers ?? []), created] }));
    };

    const { shapes: selShapes, paths: selPaths } = getSelectedShapesAndPaths();
    const canPathfinder = selShapes.length + selPaths.length >= 2;

    leftBody.append(
      el('span', { className: 'bv-panel-title', text: 'Vector Tools & Drawing' }),
      el('p', { className: 'bv-label', text: 'Drag past board borders freely. Click or drag handles in Pen (P) to curve Béziers; press Enter to finish.' }),
      el(
        'div',
        { style: { display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '5px' } },
        toolBtn('pen', 'Pen (P)'),
        toolBtn('curvature', 'Curvature (C)'),
        toolBtn('pencil', 'Pencil (N)'),
        toolBtn('direct', 'Direct Node (A)'),
        toolBtn('line', 'Line (\\)'),
        toolBtn('scissors', 'Scissors (K)'),
        toolBtn('eyedropper', 'Eyedropper (I)'),
        toolBtn('select', 'Select (V)'),
      ),
      ...((activeCanvasTool === 'pen' || activeCanvasTool === 'curvature') && pendingPenPoints.length >= 1
        ? [
            el(
              'div',
              { style: { display: 'flex', gap: '5px', flexWrap: 'wrap' } },
              ...(pendingPenPoints.length >= 2
                ? [
                    el('button', {
                      className: 'bv-mini-btn bv-btn-primary',
                      text: `Commit (${pendingPenPoints.length} pts)`,
                      attrs: { type: 'button' },
                      on: { click: () => commitPendingPen(false) },
                    }),
                    el('button', {
                      className: 'bv-mini-btn',
                      text: 'Close Path',
                      attrs: { type: 'button' },
                      on: { click: () => commitPendingPen(true) },
                    }),
                  ]
                : []),
              el('button', {
                className: 'bv-mini-btn',
                text: 'Undo Pt',
                attrs: { type: 'button' },
                on: {
                  click: () => {
                    pendingPenPoints.pop();
                    renderCoverStudio(container, actions);
                  },
                },
              }),
              el('button', {
                className: 'bv-mini-btn',
                text: 'Discard',
                attrs: { type: 'button' },
                on: {
                  click: () => {
                    pendingPenPoints = [];
                    renderCoverStudio(container, actions);
                  },
                },
              }),
            ),
          ]
        : []),
      el('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' } },
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Stroke Color' }), strokeColIn),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Fill Color' }), fillColIn),
      ),
      el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Stroke Width (${drawStrokeWidth}px)` }), strokeWIn),
      el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Stroke Dash' }), dashIn),
      el('label', { className: 'bv-check-row' }, closedChk, el('span', { text: 'Close Path & Fill Interior' })),
      el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Pencil Smoothing (${Math.round(pencilSmoothing * 100)}%)` }), smoothRange),
      el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Layer Blend Mode' }), blendSel),
      el('hr', { style: { border: '0', borderTop: '1px solid var(--border-subtle)', margin: '6px 0' } }),
      el('span', { className: 'bv-panel-title', text: 'Pathfinder & Vector Ops' }),
      el(
        'div',
        { style: { display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '5px' } },
        el('button', {
          className: 'bv-mini-btn',
          text: 'Shape → Path',
          attrs: { type: 'button', disabled: selShapes.length > 0 ? undefined : true },
          on: { click: convertSelectedShapesToPaths },
        }),
        el('button', {
          className: 'bv-mini-btn',
          text: 'Join Paths',
          attrs: { type: 'button', disabled: selPaths.filter((p) => !p.closed).length >= 2 ? undefined : true },
          on: { click: joinSelectedOpenPaths },
        }),
        el('button', {
          className: 'bv-mini-btn',
          text: 'Unite',
          attrs: { type: 'button', disabled: canPathfinder ? undefined : true },
          on: { click: () => runPathfinderOnSelection('unite') },
        }),
        el('button', {
          className: 'bv-mini-btn',
          text: 'Minus Front',
          attrs: { type: 'button', disabled: canPathfinder ? undefined : true },
          on: { click: () => runPathfinderOnSelection('subtract') },
        }),
        el('button', {
          className: 'bv-mini-btn',
          text: 'Intersect',
          attrs: { type: 'button', disabled: canPathfinder ? undefined : true },
          on: { click: () => runPathfinderOnSelection('intersect') },
        }),
        el('button', {
          className: 'bv-mini-btn',
          text: 'Exclude (XOR)',
          attrs: { type: 'button', disabled: canPathfinder ? undefined : true },
          on: { click: () => runPathfinderOnSelection('exclude') },
        }),
      ),
    );
  } else if (isDesktopProCover && activeToolTab === 'variants') {
    const variantNameIn = el('input', {
      className: 'bv-input',
      attrs: { type: 'text', placeholder: `Draft Concept ${variants.length + 1}` },
    });
    const openCompareModal = () => {
      if (variants.length < 1) {
        actions.notify('Save at least 1 cover draft variant first to compare.');
        return;
      }
      document.getElementById('qv-cover-compare-modal')?.remove();
      const allOptions = [
        { id: '__current__', name: 'Current Cover', snap: createCoverVariantSnapshot(cover) },
        ...variants.map((v) => ({ id: v.id, name: v.name, snap: v.snapshot })),
      ];
      if (!compareLeftVariantId) compareLeftVariantId = allOptions[0].id;
      if (!compareRightVariantId) compareRightVariantId = allOptions[Math.min(1, allOptions.length - 1)].id;
      const previewHost = el('div', { className: 'qv-cover-compare-grid' });
      const closeCmp = () => cmpBackdrop.remove();
      const rebuildCompare = () => {
        clearNode(previewHost);
        const lItem = allOptions.find((o) => o.id === compareLeftVariantId) ?? allOptions[0];
        const rItem = allOptions.find((o) => o.id === compareRightVariantId) ?? allOptions[allOptions.length - 1];
        for (const item of [lItem, rItem]) {
          previewHost.appendChild(
            el('div', { className: 'qv-cover-compare-col' },
              el('div', { className: 'qv-cover-compare-preview', style: { background: computeCoverBackgroundCss({ ...cover, ...item.snap }, item.snap.backgroundColor), color: item.snap.textColor } },
                el('div', { className: 'qv-cover-compare-meta' },
                  el('span', { style: { fontSize: '10px', letterSpacing: '0.14em', textTransform: 'uppercase', color: item.snap.accentColor }, text: item.snap.editionLabel }),
                  el('strong', { style: { fontSize: '18px' }, text: project.title }),
                  el('span', { style: { fontSize: '11px', marginTop: 'auto' }, text: penName.toUpperCase() }),
                ),
              ),
              el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                el('strong', { text: item.name, style: { fontSize: '12.5px' } }),
                item.id !== '__current__'
                  ? el('button', {
                      className: 'bv-mini-btn bv-btn-primary',
                      text: 'Promote',
                      attrs: { type: 'button' },
                      on: {
                        click: () => {
                          mutateCover(actions, (c) => ({ ...structuredClone(item.snap), variants: c.variants, comments: c.comments }));
                          closeCmp();
                        },
                      },
                    })
                  : null,
              ),
            ),
          );
        }
      };
      const cmpModal = el(
        'div',
        { className: 'bv-modal', style: { maxWidth: '820px' }, attrs: { role: 'dialog', 'aria-modal': 'true' } },
        el('div', { className: 'bv-panel-head' }, el('span', { className: 'bv-panel-title', text: 'Compare Drafts' }), el('button', { className: 'bv-mini-btn', text: 'Close', attrs: { type: 'button' }, on: { click: closeCmp } })),
        el('div', { className: 'bv-modal-body' }, previewHost),
      );
      const cmpBackdrop = el('div', { className: 'bv-modal-backdrop', id: 'qv-cover-compare-modal', on: { click: (e) => { if (e.target === cmpBackdrop) closeCmp(); } } }, cmpModal);
      document.body.appendChild(cmpBackdrop);
      rebuildCompare();
    };
    leftBody.append(
      el('span', { className: 'bv-panel-title', text: 'Drafts & Compare' }),
      variantNameIn,
      el('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
        el('button', {
          className: 'bv-btn bv-btn-primary',
          text: 'Save Draft',
          attrs: { type: 'button' },
          on: {
            click: () => {
              const name = variantNameIn.value.trim() || `Draft Concept ${variants.length + 1}`;
              const variant = { id: newId('cvar'), name, createdAt: new Date().toISOString(), snapshot: createCoverVariantSnapshot(cover) };
              variantNameIn.value = '';
              mutateCover(actions, (c) => ({ ...c, variants: [...(c.variants ?? []), variant] }));
            },
          },
        }),
        el('button', { className: 'bv-btn', text: 'Compare', attrs: { type: 'button' }, on: { click: openCompareModal } }),
      ),
      ...variants.map((v) =>
        el('div', { className: 'bv-list-card', style: { flexDirection: 'column', alignItems: 'stretch', gap: '6px' } },
          el('div', { style: { display: 'flex', justifyContent: 'space-between' } }, el('strong', { text: v.name }), el('span', { className: 'bv-mono-tag', text: v.snapshot.template })),
          el('div', { style: { display: 'flex', gap: '6px' } },
            el('button', { className: 'bv-mini-btn bv-btn-primary', text: 'Load', attrs: { type: 'button' }, on: { click: () => mutateCover(actions, (c) => ({ ...structuredClone(v.snapshot), variants: c.variants, comments: c.comments })) } }),
            el('button', { className: 'bv-mini-btn', text: 'Delete', attrs: { type: 'button' }, on: { click: () => mutateCover(actions, (c) => ({ ...c, variants: (c.variants ?? []).filter((x) => x.id !== v.id) })) } }),
          ),
        ),
      ),
    );
  } else if (isDesktopProCover && activeToolTab === 'collab') {
    const designImportInput = el('input', {
      attrs: { type: 'file', accept: '.qvdesign' },
      style: { display: 'none' },
      on: {
        change: async () => {
          const f = designImportInput.files?.[0];
          designImportInput.value = '';
          if (!f) return;
          try {
            const bytes = new Uint8Array(await f.arrayBuffer());
            const res = await importCoverDesignArchive(bytes, project, { filenameHint: f.name });
            actions.mutateProject(() => res.project);
            actions.notify(res.summaryMessage);
          } catch (err) {
            actions.notify(err instanceof Error ? err.message : 'Unable to import .qvdesign package.');
          }
        },
      },
    });
    leftBody.append(
      el('span', { className: 'bv-panel-title', text: 'Cover Design Exchange (.qvdesign)' }),
      el('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
        el('button', {
          className: 'bv-btn bv-btn-primary',
          attrs: { type: 'button' },
          on: {
            click: async () => {
              const bytes = await exportCoverDesignArchive(project);
              const saved = await exportGenericFile({
                suggestedName: `${project.title || 'cover'}-design`,
                extension: 'qvdesign',
                description: 'Quillvibe Cover Design (.qvdesign)',
                mimeType: 'application/vnd.quillvibe.design',
                binaryBytes: bytes,
              });
              if (saved) actions.notify('Exported .qvdesign package');
            },
          },
        }, icon('download', 13), 'Export .qvdesign'),
        el('button', { className: 'bv-btn', text: 'Import .qvdesign…', attrs: { type: 'button' }, on: { click: () => designImportInput.click() } }),
      ),
      designImportInput,
      el('button', {
        className: `bv-mini-btn${commentPinMode ? ' is-active' : ''}`,
        text: commentPinMode ? 'Click Cover to Drop Pin (Active)' : 'Drop Review Pin',
        attrs: { type: 'button' },
        on: {
          click: () => {
            commentPinMode = !commentPinMode;
            activeCanvasTool = 'select';
            renderCoverStudio(container, actions);
          },
        },
      }),
      ...comments.map((cm, idx) =>
        el('div', { className: 'bv-list-card', style: { flexDirection: 'column', alignItems: 'stretch', gap: '4px' } },
          el('div', { style: { display: 'flex', justifyContent: 'space-between' } }, el('strong', { text: `#${idx + 1} ${cm.author}` }), el('span', { className: 'bv-mono-tag', text: cm.resolved ? 'Resolved' : 'Open' })),
          el('p', { className: 'bv-label', text: cm.text, style: { margin: '0' } }),
        ),
      ),
    );
  }

  const leftDock = el('aside', { className: 'qv-studio-left' }, rail, leftBody);

  // --- Selection Helpers & Actions ---
  const fontCss = cover.customFontFamily
    ? resolveEffectiveFontCss(project.typography.fontFamily, cover.customFontFamily)
    : resolveEffectiveFontCss(project.typography.fontFamily, project.typography.customFontFamily);

  const stageWrap = el('div', { className: 'qv-studio-stage-wrap' });
  const stageScroll = el('div', { className: 'qv-studio-canvas-scroll' });

  const getAllZOrderedItems = () => {
    const list: Array<{ key: string; kind: Exclude<SelectionKind, 'none'>; id: string; z: number; face: CoverFaceId }> = [];
    for (const s of shapeLayers) list.push({ key: `shape:${s.id}`, kind: 'shape', id: s.id, z: s.zIndex ?? 20, face: s.face });
    for (const g of graphicLayers) list.push({ key: `graphic:${g.id}`, kind: 'graphic', id: g.id, z: g.zIndex ?? 20, face: g.face });
    for (const t of textLayers) list.push({ key: `text:${t.id}`, kind: 'text', id: t.id, z: t.zIndex ?? 20, face: t.face });
    for (const p of pathLayers) list.push({ key: `path:${p.id}`, kind: 'path', id: p.id, z: p.zIndex ?? 20, face: p.face });
    for (const k of ['edition', 'title', 'subtitle', 'author', 'signature'] as CoverElementKey[]) {
      list.push({ key: `element:${k}`, kind: 'element', id: k, z: cover.elements[k].zIndex ?? 11, face: 'front' });
    }
    const faceKeys: CoverFaceBlockKey[] = ['back-headline', 'back-blurb', 'author-bio', 'spine-title', 'front-flap', 'back-flap'];
    for (const fk of faceKeys) {
      const f = fk === 'spine-title' ? 'spine' : fk === 'front-flap' ? 'front-flap' : fk === 'back-flap' ? 'back-flap' : 'back';
      list.push({ key: `face-block:${fk}`, kind: 'face-block', id: fk, z: cover.faceElements?.[fk]?.zIndex ?? 11, face: f });
    }
    if (cover.barcode) {
      list.push({ key: 'barcode:main', kind: 'barcode', id: 'main', z: cover.barcode.zIndex ?? 15, face: cover.barcode.face });
    }
    return list;
  };

  const bumpAnyZ = (keysToMove: string[], mode: 'forward' | 'backward' | 'front' | 'back') => {
    if (keysToMove.length === 0) return;
    const all = getAllZOrderedItems();
    const maxZ = all.reduce((m, i) => Math.max(m, i.z), 20);
    const minZ = all.reduce((m, i) => Math.min(m, i.z), 1);
    const keySet = new Set(keysToMove);
    const deltaFor = (curZ: number) =>
      mode === 'front' ? maxZ + 1 : mode === 'back' ? Math.max(1, minZ - 1) : mode === 'forward' ? curZ + 1 : Math.max(0, curZ - 1);

    mutateCover(actions, (c) => {
      const nextElements = { ...c.elements };
      for (const k of ['edition', 'title', 'subtitle', 'author', 'signature'] as CoverElementKey[]) {
        if (keySet.has(`element:${k}`)) {
          nextElements[k] = { ...nextElements[k], zIndex: deltaFor(nextElements[k].zIndex ?? 11) };
        }
      }
      const nextFaces = { ...(c.faceElements ?? {}) };
      for (const fk of Object.keys(nextFaces) as CoverFaceBlockKey[]) {
        if (keySet.has(`face-block:${fk}`) && nextFaces[fk]) {
          nextFaces[fk] = { ...nextFaces[fk]!, zIndex: deltaFor(nextFaces[fk]!.zIndex ?? 11) };
        }
      }
      return {
        ...c,
        elements: nextElements,
        faceElements: nextFaces,
        barcode: c.barcode && keySet.has('barcode:main') ? { ...c.barcode, zIndex: deltaFor(c.barcode.zIndex ?? 15) } : c.barcode,
        shapeLayers: (c.shapeLayers ?? []).map((s) => (keySet.has(`shape:${s.id}`) ? { ...s, zIndex: deltaFor(s.zIndex ?? 20) } : s)),
        graphicLayers: (c.graphicLayers ?? []).map((g) => (keySet.has(`graphic:${g.id}`) ? { ...g, zIndex: deltaFor(g.zIndex ?? 20) } : g)),
        textLayers: (c.textLayers ?? []).map((t) => (keySet.has(`text:${t.id}`) ? { ...t, zIndex: deltaFor(t.zIndex ?? 20) } : t)),
        pathLayers: (c.pathLayers ?? []).map((p) => (keySet.has(`path:${p.id}`) ? { ...p, zIndex: deltaFor(p.zIndex ?? 20) } : p)),
      };
    });
  };

  const applyAlignToSelected = (mode: AlignMode) => {
    const keys = new Set(getSelectedLayersList());
    if (keys.size === 0) return;
    const boxes: WorldBox[] = [];
    for (const s of shapeLayers) {
      if (keys.has(`shape:${s.id}`)) boxes.push({ id: `shape:${s.id}`, left: s.xPct - s.widthPct / 2, top: s.yPct - s.heightPct / 2, width: s.widthPct, height: s.heightPct });
    }
    for (const p of pathLayers) {
      if (keys.has(`path:${p.id}`)) {
        const b = computePathBounds(p);
        boxes.push({ id: `path:${p.id}`, left: b.left, top: b.top, width: b.width, height: b.height });
      }
    }
    for (const g of graphicLayers) {
      if (keys.has(`graphic:${g.id}`)) boxes.push({ id: `graphic:${g.id}`, left: g.xPct - g.widthPct / 2, top: g.yPct - 10, width: g.widthPct, height: 20 });
    }
    for (const t of textLayers) {
      if (keys.has(`text:${t.id}`)) {
        const w = t.widthPct ?? 72;
        boxes.push({ id: `text:${t.id}`, left: t.xPct - w / 2, top: t.yPct - 4, width: w, height: 8 });
      }
    }
    for (const k of ['edition', 'title', 'subtitle', 'author', 'signature'] as CoverElementKey[]) {
      if (keys.has(`element:${k}`)) {
        const pl = cover.elements[k];
        const w = pl.widthPct ?? 76;
        boxes.push({ id: `element:${k}`, left: pl.xPct - w / 2, top: pl.yPct - 4, width: w, height: 8 });
      }
    }
    for (const fk of Object.keys(cover.faceElements ?? {}) as CoverFaceBlockKey[]) {
      if (keys.has(`face-block:${fk}`)) {
        const pl = cover.faceElements![fk]!;
        const w = pl.widthPct ?? 80;
        boxes.push({ id: `face-block:${fk}`, left: pl.xPct - w / 2, top: pl.yPct - 5, width: w, height: 10 });
      }
    }
    if (cover.barcode && keys.has('barcode:main')) {
      const bc = cover.barcode;
      boxes.push({ id: 'barcode:main', left: bc.xPct - bc.widthPct / 2, top: bc.yPct - bc.heightPct / 2, width: bc.widthPct, height: bc.heightPct });
    }
    if (boxes.length === 0) return;

    const aligned = alignBoxes(boxes, mode);
    mutateCover(actions, (c) => {
      const nextElements = { ...c.elements };
      for (const k of ['edition', 'title', 'subtitle', 'author', 'signature'] as CoverElementKey[]) {
        const res = aligned.get(`element:${k}`);
        if (res) {
          const w = nextElements[k].widthPct ?? 76;
          nextElements[k] = { ...nextElements[k], xPct: Number(clamp(res.left + w / 2, -120, 220).toFixed(2)), yPct: Number(clamp(res.top + 4, -120, 220).toFixed(2)) };
        }
      }
      const nextFaces = { ...(c.faceElements ?? {}) };
      for (const fk of Object.keys(nextFaces) as CoverFaceBlockKey[]) {
        const res = aligned.get(`face-block:${fk}`);
        if (res && nextFaces[fk]) {
          const w = nextFaces[fk]!.widthPct ?? 80;
          nextFaces[fk] = { ...nextFaces[fk]!, xPct: Number(clamp(res.left + w / 2, -120, 220).toFixed(2)), yPct: Number(clamp(res.top + 5, -120, 220).toFixed(2)) };
        }
      }
      let nextBarcode = c.barcode;
      const bcRes = aligned.get('barcode:main');
      if (bcRes && nextBarcode) {
        nextBarcode = {
          ...nextBarcode,
          xPct: Number(clamp(bcRes.left + nextBarcode.widthPct / 2, -120, 220).toFixed(2)),
          yPct: Number(clamp(bcRes.top + nextBarcode.heightPct / 2, -120, 220).toFixed(2)),
        };
      }
      return {
        ...c,
        elements: nextElements,
        faceElements: nextFaces,
        barcode: nextBarcode,
        shapeLayers: (c.shapeLayers ?? []).map((s) => {
          const res = aligned.get(`shape:${s.id}`);
          return res ? { ...s, xPct: Number(clamp(res.left + s.widthPct / 2, -120, 220).toFixed(2)), yPct: Number(clamp(res.top + s.heightPct / 2, -120, 220).toFixed(2)) } : s;
        }),
        pathLayers: (c.pathLayers ?? []).map((p) => {
          const res = aligned.get(`path:${p.id}`);
          if (!res) return p;
          const b = computePathBounds(p);
          return translatePathLayer(p, res.left - b.left, res.top - b.top);
        }),
        graphicLayers: (c.graphicLayers ?? []).map((g) => {
          const res = aligned.get(`graphic:${g.id}`);
          return res ? { ...g, xPct: Number(clamp(res.left + g.widthPct / 2, -120, 220).toFixed(2)), yPct: Number(clamp(res.top + 10, -120, 220).toFixed(2)) } : g;
        }),
        textLayers: (c.textLayers ?? []).map((t) => {
          const res = aligned.get(`text:${t.id}`);
          const w = t.widthPct ?? 72;
          return res ? { ...t, xPct: Number(clamp(res.left + w / 2, -120, 220).toFixed(2)), yPct: Number(clamp(res.top + 4, -120, 220).toFixed(2)) } : t;
        }),
      };
    });
  };

  const duplicateSelectedLayers = () => {
    const keys = new Set(getSelectedLayersList());
    const nextSel = new Set<string>();
    let anyDuplicated = false;
    mutateCover(actions, (c) => {
      const addShapes: CoverShapeLayer[] = [];
      const addGraphics: CoverGraphicLayer[] = [];
      const addTexts: CoverTextLayer[] = [];
      const addPaths: CoverPathLayer[] = [];
      for (const s of c.shapeLayers ?? []) {
        if (keys.has(`shape:${s.id}`)) {
          const nid = newId('dup');
          addShapes.push({ ...s, id: nid, groupId: undefined, templateSeeded: false, xPct: clamp(s.xPct + 4, -110, 210), yPct: clamp(s.yPct + 4, -110, 210) });
          nextSel.add(`shape:${nid}`);
          activeSelectionKind = 'shape';
          activeLayerId = nid;
          anyDuplicated = true;
        }
      }
      for (const p of c.pathLayers ?? []) {
        if (keys.has(`path:${p.id}`)) {
          const nid = newId('dup');
          addPaths.push({ ...translatePathLayer(structuredClone(p), 4, 4), id: nid, groupId: undefined });
          nextSel.add(`path:${nid}`);
          activeSelectionKind = 'path';
          activeLayerId = nid;
          anyDuplicated = true;
        }
      }
      for (const g of c.graphicLayers ?? []) {
        if (keys.has(`graphic:${g.id}`)) {
          const nid = newId('dup');
          addGraphics.push({ ...g, id: nid, groupId: undefined, templateSeeded: false, xPct: clamp(g.xPct + 4, -110, 210), yPct: clamp(g.yPct + 4, -110, 210) });
          nextSel.add(`graphic:${nid}`);
          activeSelectionKind = 'graphic';
          activeLayerId = nid;
          anyDuplicated = true;
        }
      }
      for (const t of c.textLayers ?? []) {
        if (keys.has(`text:${t.id}`)) {
          const nid = newId('dup');
          addTexts.push({ ...t, id: nid, groupId: undefined, templateSeeded: false, xPct: clamp(t.xPct + 4, -110, 210), yPct: clamp(t.yPct + 4, -110, 210) });
          nextSel.add(`text:${nid}`);
          activeSelectionKind = 'text';
          activeLayerId = nid;
          anyDuplicated = true;
        }
      }
      if (nextSel.size > 0) {
        selectedLayerKeys.clear();
        nextSel.forEach((k) => selectedLayerKeys.add(k));
      }
      return {
        ...c,
        shapeLayers: [...(c.shapeLayers ?? []), ...addShapes],
        pathLayers: [...(c.pathLayers ?? []), ...addPaths],
        graphicLayers: [...(c.graphicLayers ?? []), ...addGraphics],
        textLayers: [...(c.textLayers ?? []), ...addTexts],
      };
    });
    if (!anyDuplicated && activeSelectionKind !== 'none') {
      actions.notify('Core book fields are unique; add extra Text Layers or duplicate shapes/graphics/paths.');
    }
  };

  const deleteSelectedLayers = () => {
    const keys = new Set(getSelectedLayersList());
    if (keys.size === 0) return;
    clearCoverSelection();
    mutateCover(actions, (c) => {
      const nextElements = { ...c.elements };
      for (const k of ['edition', 'title', 'subtitle', 'author', 'signature'] as CoverElementKey[]) {
        if (keys.has(`element:${k}`)) nextElements[k] = { ...nextElements[k], visible: false };
      }
      const nextFaces = { ...(c.faceElements ?? {}) };
      for (const fk of Object.keys(nextFaces) as CoverFaceBlockKey[]) {
        if (keys.has(`face-block:${fk}`) && nextFaces[fk]) nextFaces[fk] = { ...nextFaces[fk]!, visible: false };
      }
      const hideBarcode = keys.has('barcode:main');
      return {
        ...c,
        elements: nextElements,
        faceElements: nextFaces,
        showBarcodeBox: hideBarcode ? false : c.showBarcodeBox,
        barcode: c.barcode && hideBarcode ? { ...c.barcode, visible: false } : c.barcode,
        shapeLayers: (c.shapeLayers ?? []).filter((s) => !keys.has(`shape:${s.id}`)),
        graphicLayers: (c.graphicLayers ?? []).filter((g) => !keys.has(`graphic:${g.id}`)),
        textLayers: (c.textLayers ?? []).filter((t) => !keys.has(`text:${t.id}`)),
        pathLayers: (c.pathLayers ?? []).filter((p) => !keys.has(`path:${p.id}`)),
      };
    });
  };

  const toggleLockOnSelected = () => {
    const keys = new Set(getSelectedLayersList());
    if (keys.size === 0) return;
    mutateCover(actions, (c) => {
      const nextElements = { ...c.elements };
      for (const k of ['edition', 'title', 'subtitle', 'author', 'signature'] as CoverElementKey[]) {
        if (keys.has(`element:${k}`)) nextElements[k] = { ...nextElements[k], locked: !nextElements[k].locked };
      }
      const nextFaces = { ...(c.faceElements ?? {}) };
      for (const fk of Object.keys(nextFaces) as CoverFaceBlockKey[]) {
        if (keys.has(`face-block:${fk}`) && nextFaces[fk]) nextFaces[fk] = { ...nextFaces[fk]!, locked: !nextFaces[fk]!.locked };
      }
      return {
        ...c,
        elements: nextElements,
        faceElements: nextFaces,
        barcode: c.barcode && keys.has('barcode:main') ? { ...c.barcode, locked: !c.barcode.locked } : c.barcode,
        shapeLayers: (c.shapeLayers ?? []).map((s) => (keys.has(`shape:${s.id}`) ? { ...s, locked: !s.locked } : s)),
        graphicLayers: (c.graphicLayers ?? []).map((g) => (keys.has(`graphic:${g.id}`) ? { ...g, locked: !g.locked } : g)),
        textLayers: (c.textLayers ?? []).map((t) => (keys.has(`text:${t.id}`) ? { ...t, locked: !t.locked } : t)),
        pathLayers: (c.pathLayers ?? []).map((p) => (keys.has(`path:${p.id}`) ? { ...p, locked: !p.locked } : p)),
      };
    });
  };

  const flipSelected = (axis: 'h' | 'v') => {
    const keys = new Set(getSelectedLayersList());
    mutateCover(actions, (c) => ({
      ...c,
      graphicLayers: (c.graphicLayers ?? []).map((g) =>
        keys.has(`graphic:${g.id}`) ? (axis === 'h' ? { ...g, flipX: !g.flipX } : { ...g, flipY: !g.flipY }) : g,
      ),
      shapeLayers: (c.shapeLayers ?? []).map((s) =>
        keys.has(`shape:${s.id}`) ? (axis === 'h' ? { ...s, flipX: !s.flipX } : { ...s, flipY: !s.flipY }) : s,
      ),
      pathLayers: (c.pathLayers ?? []).map((p) =>
        keys.has(`path:${p.id}`) ? flipPathLayer(p, axis) : p,
      ),
    }));
  };

  const groupSelectedLayers = (ungroup = false) => {
    const keys = new Set(getSelectedLayersList());
    const customKeys = Array.from(keys).filter((k) => k.startsWith('shape:') || k.startsWith('graphic:') || k.startsWith('text:') || k.startsWith('path:'));
    if (customKeys.length < (ungroup ? 1 : 2)) {
      actions.notify(ungroup ? 'Select a grouped layer to ungroup.' : 'Shift+Click or drag marquee over 2+ layers to group.');
      return;
    }
    const gid = ungroup ? undefined : newId('grp');
    mutateCover(actions, (c) => ({
      ...c,
      shapeLayers: (c.shapeLayers ?? []).map((s) => (keys.has(`shape:${s.id}`) ? { ...s, groupId: gid } : s)),
      graphicLayers: (c.graphicLayers ?? []).map((g) => (keys.has(`graphic:${g.id}`) ? { ...g, groupId: gid } : g)),
      textLayers: (c.textLayers ?? []).map((t) => (keys.has(`text:${t.id}`) ? { ...t, groupId: gid } : t)),
      pathLayers: (c.pathLayers ?? []).map((p) => (keys.has(`path:${p.id}`) ? { ...p, groupId: gid } : p)),
    }));
  };

  const copySelectedLayers = () => {
    const keys = new Set(getSelectedLayersList());
    const copied: typeof studioClipboard = [];
    for (const s of shapeLayers) if (keys.has(`shape:${s.id}`)) copied.push({ kind: 'shape', layer: structuredClone(s) });
    for (const p of pathLayers) if (keys.has(`path:${p.id}`)) copied.push({ kind: 'path', layer: structuredClone(p) });
    for (const g of graphicLayers) if (keys.has(`graphic:${g.id}`)) copied.push({ kind: 'graphic', layer: structuredClone(g) });
    for (const t of textLayers) if (keys.has(`text:${t.id}`)) copied.push({ kind: 'text', layer: structuredClone(t) });
    if (copied.length > 0) {
      studioClipboard = copied;
      actions.notify(`Copied ${copied.length} layer${copied.length > 1 ? 's' : ''}`);
    }
  };

  const pasteCopiedLayers = () => {
    if (studioClipboard.length === 0) return;
    const face = activeTargetFace();
    const nextSel = new Set<string>();
    mutateCover(actions, (c) => {
      const addShapes: CoverShapeLayer[] = [];
      const addPaths: CoverPathLayer[] = [];
      const addGraphics: CoverGraphicLayer[] = [];
      const addTexts: CoverTextLayer[] = [];
      for (const item of studioClipboard) {
        const nid = newId('pst');
        if (item.kind === 'shape') {
          addShapes.push({ ...structuredClone(item.layer), id: nid, face, templateSeeded: false, xPct: clamp(item.layer.xPct + 4, -110, 210), yPct: clamp(item.layer.yPct + 4, -110, 210) });
          nextSel.add(`shape:${nid}`);
          activeSelectionKind = 'shape';
          activeLayerId = nid;
        } else if (item.kind === 'path') {
          addPaths.push({ ...translatePathLayer(structuredClone(item.layer), 4, 4), id: nid, face });
          nextSel.add(`path:${nid}`);
          activeSelectionKind = 'path';
          activeLayerId = nid;
        } else if (item.kind === 'graphic') {
          addGraphics.push({ ...structuredClone(item.layer), id: nid, face, templateSeeded: false, xPct: clamp(item.layer.xPct + 4, -110, 210), yPct: clamp(item.layer.yPct + 4, -110, 210) });
          nextSel.add(`graphic:${nid}`);
          activeSelectionKind = 'graphic';
          activeLayerId = nid;
        } else {
          addTexts.push({ ...structuredClone(item.layer), id: nid, face, templateSeeded: false, xPct: clamp(item.layer.xPct + 4, -110, 210), yPct: clamp(item.layer.yPct + 4, -110, 210) });
          nextSel.add(`text:${nid}`);
          activeSelectionKind = 'text';
          activeLayerId = nid;
        }
      }
      selectedLayerKeys.clear();
      nextSel.forEach((k) => selectedLayerKeys.add(k));
      return {
        ...c,
        shapeLayers: [...(c.shapeLayers ?? []), ...addShapes],
        pathLayers: [...(c.pathLayers ?? []), ...addPaths],
        graphicLayers: [...(c.graphicLayers ?? []), ...addGraphics],
        textLayers: [...(c.textLayers ?? []), ...addTexts],
      };
    });
  };

  const nudgeSelectedLayers = (dxPct: number, dyPct: number) => {
    const keys = new Set(getSelectedLayersList());
    if (keys.size === 0) return;
    mutateCover(actions, (c) => {
      const cx = (v: number) => Number(clamp(v + dxPct, -120, 220).toFixed(2));
      const cy = (v: number) => Number(clamp(v + dyPct, -120, 220).toFixed(2));
      const nextElements = { ...c.elements };
      for (const k of ['edition', 'title', 'subtitle', 'author', 'signature'] as CoverElementKey[]) {
        if (keys.has(`element:${k}`)) nextElements[k] = { ...nextElements[k], xPct: cx(nextElements[k].xPct), yPct: cy(nextElements[k].yPct) };
      }
      const nextFaces = { ...(c.faceElements ?? {}) };
      for (const fk of Object.keys(nextFaces) as CoverFaceBlockKey[]) {
        if (keys.has(`face-block:${fk}`) && nextFaces[fk]) nextFaces[fk] = { ...nextFaces[fk]!, xPct: cx(nextFaces[fk]!.xPct), yPct: cy(nextFaces[fk]!.yPct) };
      }
      return {
        ...c,
        elements: nextElements,
        faceElements: nextFaces,
        barcode: c.barcode && keys.has('barcode:main') ? { ...c.barcode, xPct: cx(c.barcode.xPct), yPct: cy(c.barcode.yPct) } : c.barcode,
        shapeLayers: (c.shapeLayers ?? []).map((s) => (keys.has(`shape:${s.id}`) ? { ...s, xPct: cx(s.xPct), yPct: cy(s.yPct) } : s)),
        pathLayers: (c.pathLayers ?? []).map((p) => (keys.has(`path:${p.id}`) ? translatePathLayer(p, dxPct, dyPct) : p)),
        graphicLayers: (c.graphicLayers ?? []).map((g) => (keys.has(`graphic:${g.id}`) ? { ...g, xPct: cx(g.xPct), yPct: cy(g.yPct) } : g)),
        textLayers: (c.textLayers ?? []).map((t) => (keys.has(`text:${t.id}`) ? { ...t, xPct: cx(t.xPct), yPct: cy(t.yPct) } : t)),
      };
    });
  };

  const buildUniversalSelectionMenu = (kind: SelectionKind, idOrKey: string): ContextMenuGroup[] => {
    const itemKey = keyForSelection(kind, idOrKey);
    if (!selectedLayerKeys.has(itemKey)) {
      setSingleSelection(cover, kind, idOrKey, false);
    }
    const targets = getSelectedLayersList();
    const selShapeCnt = targets.filter((k) => k.startsWith('shape:')).length;
    const selPathCnt = targets.filter((k) => k.startsWith('path:')).length;
    const canPfMenu = selShapeCnt + selPathCnt >= 2;
    return [
      {
        heading: 'Selection Tools',
        items: [
          ...(kind === 'shape' || kind === 'graphic' || kind === 'text' || kind === 'path'
            ? [{ label: 'Duplicate (Ctrl+D)', icon: 'copy-layer' as IconName, onSelect: duplicateSelectedLayers }]
            : []),
          ...(kind === 'shape' || selShapeCnt > 0
            ? [{ label: 'Convert Shape to Path', icon: 'pen-tool' as IconName, onSelect: convertSelectedShapesToPaths }]
            : []),
          ...(kind === 'path'
            ? [{ label: 'Edit Vector Nodes (A)', icon: 'direct-select' as IconName, onSelect: () => setActiveCanvasTool('direct') }]
            : []),
          ...(canPfMenu
            ? [
                { label: 'Pathfinder: Unite', icon: 'path-unite' as IconName, onSelect: () => runPathfinderOnSelection('unite') },
                { label: 'Pathfinder: Minus Front', icon: 'path-subtract' as IconName, onSelect: () => runPathfinderOnSelection('subtract') },
                { label: 'Pathfinder: Intersect', icon: 'path-intersect' as IconName, onSelect: () => runPathfinderOnSelection('intersect') },
                { label: 'Pathfinder: Exclude', icon: 'path-exclude' as IconName, onSelect: () => runPathfinderOnSelection('exclude') },
              ]
            : []),
          { label: 'Bring to Front', icon: 'bring-to-front', onSelect: () => bumpAnyZ(targets, 'front') },
          { label: 'Bring Forward (])', icon: 'bring-front', onSelect: () => bumpAnyZ(targets, 'forward') },
          { label: 'Send Backward ([)', icon: 'send-back', onSelect: () => bumpAnyZ(targets, 'backward') },
          { label: 'Send to Back', icon: 'send-to-back', onSelect: () => bumpAnyZ(targets, 'back') },
          { label: 'Align Left', icon: 'align-left', onSelect: () => applyAlignToSelected('left') },
          { label: 'Center Horizontally', icon: 'align-center', onSelect: () => applyAlignToSelected('center-x') },
          { label: 'Align Right', icon: 'align-right', onSelect: () => applyAlignToSelected('right') },
          { label: 'Middle Vertically', icon: 'align-middle', onSelect: () => applyAlignToSelected('middle-y') },
          ...(kind === 'graphic' || kind === 'shape' || kind === 'path'
            ? [
                { label: 'Flip Horizontal', icon: 'flip-h' as IconName, onSelect: () => flipSelected('h') },
                { label: 'Flip Vertical', icon: 'flip-v' as IconName, onSelect: () => flipSelected('v') },
              ]
            : []),
          { label: 'Toggle Lock', icon: 'lock', onSelect: toggleLockOnSelected },
        ],
      },
      {
        items: [
          {
            label: kind === 'element' || kind === 'face-block' || kind === 'barcode' ? 'Hide Element' : 'Delete Layer',
            icon: 'trash',
            danger: true,
            onSelect: deleteSelectedLayers,
          },
        ],
      },
    ];
  };

  // --- Shared Face Backdrop DOM Renderer (Applies Colors/Gradients/PhotoFX to ALL faces!) ---
  const appendFaceBackdropLayers = (faceEl: HTMLElement, face: CoverFaceId) => {
    const bd = resolveFaceBackdrop(cover, face);
    faceEl.style.background = computeCoverBackgroundCss(cover, bd.baseColor, face);
    if (!cover.bgImageSpanWrap && bd.imageDataUrl) {
      faceEl.appendChild(
        el('img', {
          className: 'bv-cover-bg-img',
          attrs: { src: bd.imageDataUrl, alt: `${face} cover artwork`, draggable: 'false' },
          style: {
            position: 'absolute',
            inset: '0',
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            pointerEvents: 'none',
            filter: `brightness(${bd.brightnessPct}%) contrast(${bd.contrastPct}%) saturate(${bd.saturationPct}%) blur(${bd.blurPx}px)`,
          },
        }),
      );
      faceEl.appendChild(
        el('div', {
          className: 'bv-cover-bg-dim',
          style: { position: 'absolute', inset: '0', background: bd.baseColor, opacity: String(bd.overlayOpacity), pointerEvents: 'none' },
        }),
      );
    }
    if (bd.vignettePct > 0) {
      faceEl.appendChild(
        el('div', {
          className: 'bv-cover-bg-vignette',
          style: {
            position: 'absolute',
            inset: '0',
            pointerEvents: 'none',
            background: 'radial-gradient(circle at 50% 50%, transparent 45%, #000000 100%)',
            opacity: String(clamp(bd.vignettePct / 100, 0, 0.9)),
          },
        }),
      );
    }
  };

  const startInlineTextEdit = (
    faceEl: HTMLElement,
    initialText: string,
    xPct: number,
    yPct: number,
    widthPct: number,
    fontSize: number,
    fontFamily: string,
    color: string,
    align: 'left' | 'center' | 'right',
    onCommit: (nextVal: string) => void,
  ) => {
    const existing = faceEl.querySelector('.qv-inline-text-editor');
    if (existing) existing.remove();
    const editor = el('textarea', {
      className: 'qv-inline-text-editor',
      attrs: { rows: 2 },
      style: {
        left: `${xPct}%`,
        top: `${yPct}%`,
        fontSize: `${fontSize}px`,
        fontFamily,
        color,
        textAlign: align,
        width: `${clamp(widthPct, 28, 92)}%`,
      },
    });
    editor.value = initialText;
    let finished = false;
    const finish = (save: boolean) => {
      if (finished) return;
      finished = true;
      const val = editor.value;
      editor.remove();
      if (save && val !== initialText) onCommit(val);
    };
    editor.addEventListener('pointerdown', (e) => e.stopPropagation());
    editor.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') finish(false);
      else if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        finish(true);
      }
    });
    editor.addEventListener('blur', () => finish(true));
    faceEl.appendChild(editor);
    requestAnimationFrame(() => {
      editor.focus();
      editor.select();
    });
  };

  const wrapRef: { el?: HTMLElement } = {};

  const getFacePixelDims = (face: CoverFaceId): { w: number; h: number } => {
    const spinePx = Math.max(44, Math.round(spineInches * 64));
    const flapPx = Math.round(frontW * 0.44);
    if (face === 'spine') return { w: spinePx, h: frontH };
    if (face === 'front-flap' || face === 'back-flap') return { w: flapPx, h: frontH };
    return { w: frontW, h: frontH };
  };

  const renderFaceLayers = (faceEl: HTMLElement, face: CoverFaceId, backdropEl: HTMLElement) => {
    const { w: facePxW, h: facePxH } = getFacePixelDims(face);
    const spinePx = Math.max(44, Math.round(spineInches * 64));
    const flapPx = Math.round(frontW * 0.44);

    if (!clipToBoard) {
      faceEl.classList.add('is-pasteboard-mode');
    }

    const artSurfaceEl = el('div', { className: 'qv-face-art-surface' });
    if (clipToBoard) {
      if (coverWrapMode === 'full-wrap') {
        if (face === 'back') artSurfaceEl.style.clipPath = `inset(0px -${spinePx + frontW}px 0px 0px)`;
        else if (face === 'spine') artSurfaceEl.style.clipPath = `inset(0px -${frontW}px 0px -${frontW}px)`;
        else if (face === 'front') artSurfaceEl.style.clipPath = `inset(0px 0px 0px -${frontW + spinePx}px)`;
      } else if (coverWrapMode === 'dust-jacket') {
        if (face === 'back-flap') artSurfaceEl.style.clipPath = `inset(0px -${frontW * 2 + spinePx + flapPx}px 0px 0px)`;
        else if (face === 'back') artSurfaceEl.style.clipPath = `inset(0px -${frontW + spinePx + flapPx}px 0px -${flapPx}px)`;
        else if (face === 'spine') artSurfaceEl.style.clipPath = `inset(0px -${frontW + flapPx}px 0px -${frontW + flapPx}px)`;
        else if (face === 'front') artSurfaceEl.style.clipPath = `inset(0px -${flapPx}px 0px -${flapPx + frontW + spinePx}px)`;
        else if (face === 'front-flap') artSurfaceEl.style.clipPath = `inset(0px 0px 0px -${flapPx + frontW * 2 + spinePx}px)`;
      } else {
        artSurfaceEl.style.clipPath = 'inset(0px)';
      }
    }

    const unclippedOverlayEl = el('div', { className: 'qv-face-unclipped-overlay' });
    faceEl.append(artSurfaceEl, unclippedOverlayEl);

    // Support dropping both OS files AND Studio rail assets directly at cursor position (even over board edges)
    faceEl.addEventListener('dragover', (e) => {
      if (activeAssetDrag || e.dataTransfer?.types.includes('Files') || e.dataTransfer?.types.includes('application/x-quillvibe-asset')) {
        e.preventDefault();
        faceEl.classList.add('is-asset-drop-target');
      }
    });
    faceEl.addEventListener('dragleave', () => {
      faceEl.classList.remove('is-asset-drop-target');
    });
    faceEl.addEventListener('drop', async (e) => {
      faceEl.classList.remove('is-asset-drop-target');
      const rect = faceEl.getBoundingClientRect();
      const xPct = rect.width > 0 ? clamp(((e.clientX - rect.left) / rect.width) * 100, -40, 140) : 50;
      const yPct = rect.height > 0 ? clamp(((e.clientY - rect.top) / rect.height) * 100, -40, 140) : 50;
      const file = e.dataTransfer?.files?.[0];
      if (file) {
        e.preventDefault();
        await addDroppedGraphicToFace(face, file, xPct, yPct);
        return;
      }
      let payload = activeAssetDrag;
      if (!payload) {
        try {
          const raw = e.dataTransfer?.getData('application/x-quillvibe-asset');
          if (raw) payload = JSON.parse(raw) as StudioDragPayload;
        } catch {
          payload = null;
        }
      }
      if (payload) {
        e.preventDefault();
        activeAssetDrag = null;
        placeStudioPayloadAt(face, payload, xPct, yPct);
      }
    });

    if (showGridOverlay) {
      backdropEl.appendChild(
        el('div', { className: 'qv-cover-grid-overlay', style: { backgroundSize: `${gridStepPct}% ${gridStepPct}%` } }),
      );
    }
    if (showBleedGuides) {
      backdropEl.appendChild(el('div', { className: 'qv-cover-bleed-guide', attrs: { 'aria-hidden': 'true' } }));
    }

    // Free Canva-style over-the-board delta drag across [-120%, +220%] with center/edge snap
    const bindCanvaBoardDrag = (
      node: HTMLElement,
      itemKey: string,
      isLocked: boolean | undefined,
      getRot: () => number,
      getFlip: () => [boolean, boolean],
      onSelect: (additive: boolean) => void,
      onCommit: (xPct: number, yPct: number) => void,
      ghostMirror?: HTMLElement,
    ) => {
      node.ondragstart = (ev) => ev.preventDefault();
      node.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || activeCanvasTool !== 'select') return;
        e.preventDefault();
        e.stopPropagation();
        const additive = e.shiftKey;
        const alreadyInMulti = selectedLayerKeys.has(itemKey) && selectedLayerKeys.size > 1;
        if (!alreadyInMulti) {
          onSelect(additive);
        } else if (additive) {
          onSelect(true);
        }

        if (isLocked) {
          actions.notify('Layer is locked. Unlock it in Layers or right-click menu.');
          return;
        }

        const startClientX = e.clientX;
        const startClientY = e.clientY;
        const initX = parseFloat(node.style.left) || parseFloat(ghostMirror?.style.left || '') || 50;
        const initY = parseFloat(node.style.top) || parseFloat(ghostMirror?.style.top || '') || 50;
        const minX = -120;
        const maxX = 220;
        const minY = -120;
        const maxY = 220;

        let lastX = initX;
        let lastY = initY;
        let moved = false;

        try {
          node.setPointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
        wrapRef.el?.classList.add('is-cover-dragging');

        const onMove = (mv: PointerEvent) => {
          const curFaceRect = faceEl.getBoundingClientRect();
          if (curFaceRect.width <= 0 || curFaceRect.height <= 0) return;
          if (!moved && Math.hypot(mv.clientX - startClientX, mv.clientY - startClientY) < 2) return;
          moved = true;
          const dxPct = ((mv.clientX - startClientX) / curFaceRect.width) * 100;
          const dyPct = ((mv.clientY - startClientY) / curFaceRect.height) * 100;
          let candX = initX + dxPct;
          let candY = initY + dyPct;
          if (snapGridEnabled && !mv.ctrlKey && !mv.metaKey) {
            if (Math.abs(candX - 50) <= 1.4) candX = 50;
            else if (Math.abs(candX) <= 1.2) candX = 0;
            else if (Math.abs(candX - 100) <= 1.2) candX = 100;
            else candX = snapValueToGrid(candX, 0.5, true);

            if (Math.abs(candY - 50) <= 1.4) candY = 50;
            else if (Math.abs(candY) <= 1.2) candY = 0;
            else if (Math.abs(candY - 100) <= 1.2) candY = 100;
            else candY = snapValueToGrid(candY, 0.5, true);
          }
          lastX = Number(clamp(candX, minX, maxX).toFixed(2));
          lastY = Number(clamp(candY, minY, maxY).toFixed(2));
          const [fx, fy] = getFlip();
          applyDragToStyle(node, lastX, lastY, getRot(), fx, fy);
          if (ghostMirror) {
            applyDragToStyle(ghostMirror, lastX, lastY, getRot(), false, false);
          }
        };

        const cleanup = (ev?: PointerEvent) => {
          wrapRef.el?.classList.remove('is-cover-dragging');
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onCancel);
          if (!moved || (ev && Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY) < 2)) {
            renderCoverStudio(container, actions);
            return;
          }
          onCommit(lastX, lastY);
        };
        const onUp = (up: PointerEvent) => cleanup(up);
        const onCancel = () => cleanup();

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onCancel);
      });
    };

    const appendSelectionHandles = (
      node: HTMLElement,
      opts?: {
        initialX?: number;
        initialY?: number;
        initialW?: number;
        initialH?: number;
        initialHIsPx?: boolean;
        initialRot?: number;
        textWidthResize?: boolean;
        onResize?: (wPct: number, hPct: number, dir: string, commit?: boolean) => void;
        onRotate?: (deg: number, commit: boolean) => void;
      },
    ): HTMLElement => {
      const xPct = opts?.initialX ?? (parseFloat(node.style.left) || 50);
      const yPct = opts?.initialY ?? (parseFloat(node.style.top) || 50);
      const rot = opts?.initialRot ?? 0;

      const mirrorWrap = el('div', {
        style: {
          position: 'absolute',
          left: `${xPct}%`,
          top: `${yPct}%`,
          width: node.style.width || `${opts?.initialW ?? 20}%`,
          height: opts?.initialHIsPx && opts?.initialH ? `${opts.initialH}px` : node.style.height || `${opts?.initialH ?? 16}%`,
          transform: `translate(-50%, -50%) rotate(${rot}deg)`,
          pointerEvents: 'none',
        },
      });
      if (node.classList.contains('bv-cover-graphic-layer') && (!node.style.height || node.style.height === 'auto')) {
        const nodeRect = node.getBoundingClientRect();
        if (nodeRect.height > 0 && facePxH > 0) {
          mirrorWrap.style.height = `${((nodeRect.height / Math.max(0.1, studioZoom)) / facePxH) * 100}%`;
        } else {
          mirrorWrap.style.height = `${Math.max(8, (opts?.initialW ?? 26) * 0.72)}%`;
        }
      }

      const box = el('div', { className: 'qv-cover-sel-box' });
      const dirs = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
      for (const dir of dirs) {
        const isEdgeSide = dir === 'e' || dir === 'w';
        const showThisHandle = !opts?.textWidthResize || isEdgeSide || dir.length === 2;
        if (!showThisHandle) continue;
        box.appendChild(
          el('span', {
            className: `qv-cover-handle is-${dir}`,
            on: opts?.onResize
              ? {
                  pointerdown: (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const startX = e.clientX;
                    const startY = e.clientY;
                    const faceRect = faceEl.getBoundingClientRect();
                    const bw = opts.initialW ?? 30;
                    const bh = opts.initialH ?? 20;
                    let lastW = bw;
                    let lastH = bh;
                    const target = e.currentTarget as HTMLElement;
                    target.setPointerCapture?.(e.pointerId);
                    const onMove = (mv: PointerEvent) => {
                      if (faceRect.width <= 0 || faceRect.height <= 0) return;
                      const symMul = mv.altKey ? 2 : 1;
                      const dxPct = (((mv.clientX - startX) / faceRect.width) * 100) * symMul;
                      const dyPct = (((mv.clientY - startY) / faceRect.height) * 100) * symMul;
                      const signX = dir.includes('w') ? -1 : dir === 'n' || dir === 's' ? 0 : 1;
                      const signY = dir.includes('n') ? -1 : dir === 'e' || dir === 'w' ? 0 : 1;
                      const nw = clamp(bw + dxPct * signX, 2, 260);
                      let nh = clamp(bh + dyPct * signY, 1, 260);
                      if (!mv.shiftKey && signX !== 0 && signY !== 0 && bh > 0 && !opts.textWidthResize) {
                        nh = clamp(bh * (nw / Math.max(1, bw)), 1, 260);
                      }
                      lastW = Number(nw.toFixed(1));
                      lastH = Number(nh.toFixed(1));
                      mirrorWrap.style.width = `${lastW}%`;
                      if (!opts.initialHIsPx && !opts.textWidthResize) {
                        mirrorWrap.style.height = `${lastH}%`;
                      }
                      opts.onResize?.(lastW, lastH, dir, false);
                    };
                    const onUp = () => {
                      window.removeEventListener('pointermove', onMove);
                      window.removeEventListener('pointerup', onUp);
                      opts.onResize?.(lastW, lastH, dir, true);
                      renderCoverStudio(container, actions);
                    };
                    window.addEventListener('pointermove', onMove);
                    window.addEventListener('pointerup', onUp);
                  },
                }
              : undefined,
          }),
        );
      }
      if (opts?.onRotate) {
        const stem = el('span', { className: 'qv-cover-rot-stem' });
        const knob = el('span', {
          className: 'qv-cover-handle-rot',
          tooltip: { title: 'Rotate Layer', short: 'Drag to rotate (Shift snaps to 15°).' },
          on: {
            pointerdown: (e) => {
              e.preventDefault();
              e.stopPropagation();
              const nodeRect = mirrorWrap.getBoundingClientRect();
              const cx = nodeRect.left + nodeRect.width / 2;
              const cy = nodeRect.top + nodeRect.height / 2;
              const startDeg = opts.initialRot ?? 0;
              const startAng = Math.atan2(e.clientY - cy, e.clientX - cx);
              const tip = el('div', { className: 'qv-rot-tooltip', text: `${Math.round(startDeg)}°` });
              document.body.appendChild(tip);
              let lastDeg = startDeg;
              const target = e.currentTarget as HTMLElement;
              target.setPointerCapture?.(e.pointerId);
              const onMove = (mv: PointerEvent) => {
                const curAng = Math.atan2(mv.clientY - cy, mv.clientX - cx);
                let deg = startDeg + ((curAng - startAng) * 180) / Math.PI;
                if (mv.shiftKey) deg = Math.round(deg / 15) * 15;
                lastDeg = Math.round(((deg + 180) % 360 + 360) % 360 - 180);
                tip.textContent = `${lastDeg}°`;
                tip.style.left = `${Math.round(mv.clientX + 12)}px`;
                tip.style.top = `${Math.round(mv.clientY - 10)}px`;
                mirrorWrap.style.transform = `translate(-50%, -50%) rotate(${lastDeg}deg)`;
                opts.onRotate?.(lastDeg, false);
              };
              const onUp = () => {
                tip.remove();
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                opts.onRotate?.(lastDeg, true);
              };
              window.addEventListener('pointermove', onMove);
              window.addEventListener('pointerup', onUp);
            },
          },
        });
        box.append(stem, knob);
      }
      mirrorWrap.appendChild(box);
      unclippedOverlayEl.appendChild(mirrorWrap);
      return mirrorWrap;
    };

    const attachOverhangProxy = (
      itemKey: string,
      leftPct: number,
      topPct: number,
      widthPct: number,
      heightPct: number,
      rotDeg: number,
      isLocked: boolean | undefined,
      onSelect: (additive: boolean) => void,
      onCommit: (nx: number, ny: number) => void,
      menuFn: () => ContextMenuGroup[],
      mirrorTarget: HTMLElement,
      selGhost?: HTMLElement,
    ) => {
      const halfW = widthPct / 2;
      const halfH = heightPct / 2;
      const extendsOutside =
        leftPct - halfW < 0 ||
        leftPct + halfW > 100 ||
        topPct - halfH < 0 ||
        topPct + halfH > 100;
      if (!clipToBoard || !extendsOutside) return;
      const proxy = el('div', {
        className: 'qv-overhang-hit-proxy',
        attrs: { 'data-layer-key': itemKey },
        style: {
          left: `${leftPct}%`,
          top: `${topPct}%`,
          width: `${widthPct}%`,
          height: `${heightPct}%`,
          transform: `translate(-50%, -50%) rotate(${rotDeg}deg)`,
        },
      });
      bindCanvaBoardDrag(
        proxy,
        itemKey,
        isLocked,
        () => rotDeg,
        () => [false, false],
        onSelect,
        onCommit,
        selGhost ?? mirrorTarget,
      );
      attachContextMenu(proxy, menuFn);
      unclippedOverlayEl.appendChild(proxy);
    };

    const buildVectorShapeGraphic = (s: CoverShapeLayer): SVGSVGElement => {
      const svg = svgEl('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none' });
      svg.style.width = '100%';
      svg.style.height = '100%';
      svg.style.display = 'block';
      const fill = !s.fillColor || s.fillColor === 'transparent' ? 'none' : s.fillColor;
      const stroke = s.strokeWidth > 0 && s.strokeColor ? s.strokeColor : 'none';
      const sw = String(Math.max(0, s.strokeWidth));
      const dashArr = s.strokeDash === 'dashed' ? '6 4' : s.strokeDash === 'dotted' ? '2 3' : '';

      if (s.shape === 'arch' || s.shape === 'shield' || s.shape === 'wave' || s.shape === 'crescent') {
        let d = 'M 4,96 L 4,44 A 46,40 0 0 1 96,44 L 96,96 Z';
        if (s.shape === 'shield') {
          d = 'M 6,4 L 94,4 L 94,48 C 94,74 72,88 50,96 C 28,88 6,74 6,48 Z';
        } else if (s.shape === 'wave') {
          d = 'M 0,100 L 0,44 C 24,10 38,68 50,44 C 66,14 78,74 100,44 L 100,100 Z';
        } else if (s.shape === 'crescent') {
          d = 'M 62,6 A 44,44 0 1 0 82,82 A 34,34 0 1 1 62,6 Z';
        }
        const path = svgEl('path', {
          d,
          fill,
          stroke,
          'stroke-width': sw,
          'vector-effect': 'non-scaling-stroke',
          ...(dashArr ? { 'stroke-dasharray': dashArr } : {}),
        });
        svg.appendChild(path);
        return svg;
      }

      let points = '50,4 96,96 4,96';
      if (s.shape === 'arrow') points = '4,30 62,30 62,10 96,50 62,90 62,70 4,70';
      else if (s.shape === 'diamond') points = '50,4 96,50 50,96 4,50';
      else if (s.shape === 'octagon') points = '30,4 70,4 96,30 96,70 70,96 30,96 4,70 4,30';
      else if (s.shape === 'plaque') points = '14,4 86,4 96,14 96,86 86,96 14,96 4,86 4,14';
      else if (s.shape === 'ribbon') points = '4,6 96,6 84,50 96,94 4,94 16,50';
      else if (s.shape === 'parallelogram') points = '22,6 96,6 78,94 4,94';
      else if (s.shape === 'cross') points = '34,4 66,4 66,34 96,34 96,66 66,66 66,96 34,96 34,66 4,66 4,34 34,34';
      else if (s.shape === 'star' || s.shape === 'burst') {
        const pts: string[] = [];
        const spikes = s.shape === 'burst' ? Math.max(8, Math.min(24, s.starPoints ?? 12)) : Math.max(3, Math.min(16, s.starPoints ?? 5));
        const innerR = s.shape === 'burst' ? (s.starInnerRatio ?? 0.68) * 46 : (s.starInnerRatio ?? 0.42) * 46;
        for (let i = 0; i < spikes * 2; i++) {
          const ang = (i * Math.PI) / spikes - Math.PI / 2;
          const r = i % 2 === 0 ? 46 : innerR;
          pts.push(`${(50 + Math.cos(ang) * r).toFixed(1)},${(50 + Math.sin(ang) * r).toFixed(1)}`);
        }
        points = pts.join(' ');
      } else if (s.shape === 'polygon') {
        const pts: string[] = [];
        const sides = Math.max(3, Math.min(16, s.polygonSides ?? 6));
        for (let i = 0; i < sides; i++) {
          const ang = (i * Math.PI * 2) / sides - Math.PI / 2;
          pts.push(`${(50 + Math.cos(ang) * 46).toFixed(1)},${(50 + Math.sin(ang) * 46).toFixed(1)}`);
        }
        points = pts.join(' ');
      }
      svg.appendChild(
        svgEl('polygon', {
          points,
          fill,
          stroke,
          'stroke-width': sw,
          'vector-effect': 'non-scaling-stroke',
          ...(dashArr ? { 'stroke-dasharray': dashArr } : {}),
        }),
      );
      return svg;
    };

    // Vector Shape Layers
    for (const s of [...shapeLayers]
      .filter((item) => item.face === face && item.visible !== false)
      .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))) {
      const k = `shape:${s.id}`;
      const isSelected = selectedLayerKeys.has(k) || (activeSelectionKind === 'shape' && activeLayerId === s.id);
      const isPolyVector =
        s.shape === 'triangle' ||
        s.shape === 'arrow' ||
        s.shape === 'star' ||
        s.shape === 'burst' ||
        s.shape === 'polygon' ||
        s.shape === 'diamond' ||
        s.shape === 'octagon' ||
        s.shape === 'arch' ||
        s.shape === 'plaque' ||
        s.shape === 'ribbon' ||
        s.shape === 'wave' ||
        s.shape === 'crescent' ||
        s.shape === 'shield' ||
        s.shape === 'cross' ||
        s.shape === 'parallelogram';
      const borderStyle = s.strokeDash === 'dashed' ? 'dashed' : s.strokeDash === 'dotted' ? 'dotted' : 'solid';
      const shapeNode = el('div', {
        className: `bv-cover-drag-item qv-cover-shape${isSelected ? ' is-selected' : ''}`,
        attrs: { 'data-shape-id': s.id, 'data-layer-key': k },
        style: {
          left: `${s.xPct}%`,
          top: `${s.yPct}%`,
          width: `${s.widthPct}%`,
          height: s.shape === 'line' ? `${Math.max(2, s.strokeWidth || 2)}px` : `${s.heightPct}%`,
          opacity: String(s.opacity),
          mixBlendMode: s.blendMode || 'normal',
          zIndex: String(10 + (s.zIndex ?? 20)),
          transform: `translate(-50%, -50%) rotate(${s.rotationDeg}deg) scale(${s.flipX ? -1 : 1}, ${s.flipY ? -1 : 1})`,
          borderRadius: isPolyVector ? '0px' : s.shape === 'circle' || s.shape === 'badge' ? '999px' : `${s.cornerRadius}px`,
          background: isPolyVector
            ? 'transparent'
            : s.shape === 'line'
              ? s.strokeColor
              : s.gradientEndColor
                ? `linear-gradient(${s.gradientAngle ?? 135}deg, ${s.fillColor}, ${s.gradientEndColor})`
                : s.fillColor,
          border: !isPolyVector && s.shape !== 'line' && s.strokeWidth > 0 ? `${s.strokeWidth}px ${borderStyle} ${s.strokeColor}` : 'none',
          boxShadow: s.shape === 'double-frame'
            ? `inset 0 0 0 5px transparent, inset 0 0 0 6.5px ${s.strokeColor || cover.accentColor}`
            : s.shadowBlur
              ? `0 4px ${s.shadowBlur}px ${s.shadowColor || 'rgba(0,0,0,0.45)'}`
              : undefined,
          padding: '0',
        },
      });
      if (isPolyVector) {
        shapeNode.appendChild(buildVectorShapeGraphic(s));
      }
      let selMirror: HTMLElement | undefined;
      if (isSelected) {
        selMirror = appendSelectionHandles(shapeNode, {
          initialX: s.xPct,
          initialY: s.yPct,
          initialW: s.widthPct,
          initialH: s.heightPct,
          initialRot: s.rotationDeg,
          onResize: (nw, nh) => {
            shapeNode.style.width = `${nw}%`;
            if (s.shape !== 'line') shapeNode.style.height = `${nh}%`;
            mutateCover(actions, (c) => ({
              ...c,
              shapeLayers: (c.shapeLayers ?? []).map((item) => (item.id === s.id ? { ...item, widthPct: nw, heightPct: nh } : item)),
            }), false, false);
          },
          onRotate: (deg, commit) => {
            applyDragToStyle(shapeNode, s.xPct, s.yPct, deg, Boolean(s.flipX), Boolean(s.flipY));
            mutateCover(actions, (c) => ({
              ...c,
              shapeLayers: (c.shapeLayers ?? []).map((item) => (item.id === s.id ? { ...item, rotationDeg: deg } : item)),
            }), commit, commit);
          },
        });
      }
      const onSelectShape = (additive: boolean) => {
        setSingleSelection(cover, 'shape', s.id, additive);
        activeInspectorTab = 'properties';
      };
      const onCommitShape = (nx: number, ny: number) =>
        mutateCover(actions, (c) => ({
          ...c,
          shapeLayers: (c.shapeLayers ?? []).map((item) => (item.id === s.id ? { ...item, xPct: nx, yPct: ny } : item)),
        }));
      bindCanvaBoardDrag(shapeNode, k, s.locked, () => s.rotationDeg, () => [Boolean(s.flipX), Boolean(s.flipY)], onSelectShape, onCommitShape, selMirror);
      attachContextMenu(shapeNode, () => buildUniversalSelectionMenu('shape', s.id));
      attachOverhangProxy(k, s.xPct, s.yPct, s.widthPct, s.heightPct, s.rotationDeg, s.locked, onSelectShape, onCommitShape, () => buildUniversalSelectionMenu('shape', s.id), shapeNode, selMirror);
      artSurfaceEl.appendChild(shapeNode);
    }

    // Graphic / Ornament / Upload Layers
    for (const gLayer of [...graphicLayers]
      .filter((item) => item.face === face && item.visible !== false)
      .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))) {
      const k = `graphic:${gLayer.id}`;
      const isSelected = selectedLayerKeys.has(k) || (activeSelectionKind === 'graphic' && activeLayerId === gLayer.id);
      const filterStr = `brightness(${gLayer.brightnessPct ?? 100}%) contrast(${gLayer.contrastPct ?? 100}%) saturate(${gLayer.saturationPct ?? 100}%) grayscale(${gLayer.grayscalePct ?? 0}%) sepia(${gLayer.sepiaPct ?? 0}%) blur(${gLayer.blurPx ?? 0}px)`;
      const gNode = el(
        'div',
        {
          className: `bv-cover-drag-item bv-cover-graphic-layer${isSelected ? ' is-selected' : ''}`,
          attrs: { 'data-graphic-id': gLayer.id, 'data-layer-key': k },
          style: {
            left: `${gLayer.xPct}%`,
            top: `${gLayer.yPct}%`,
            width: `${gLayer.widthPct}%`,
            opacity: String(gLayer.opacity),
            mixBlendMode: gLayer.blendMode || 'normal',
            zIndex: String(10 + (gLayer.zIndex ?? 20)),
            transform: `translate(-50%, -50%) rotate(${gLayer.rotationDeg}deg) scale(${gLayer.flipX ? -1 : 1}, ${gLayer.flipY ? -1 : 1})`,
            filter: filterStr,
            borderRadius: gLayer.borderRadiusPct ? `${gLayer.borderRadiusPct}%` : undefined,
            border: gLayer.strokeWidth && gLayer.strokeWidth > 0 ? `${gLayer.strokeWidth}px solid ${gLayer.strokeColor || '#c7a97b'}` : undefined,
            boxShadow: gLayer.shadowBlur ? `0 4px ${gLayer.shadowBlur}px ${gLayer.shadowColor || 'rgba(0,0,0,0.45)'}` : undefined,
            overflow: gLayer.borderRadiusPct ? 'hidden' : undefined,
            padding: '0',
          },
        },
        el('img', {
          attrs: { src: gLayer.dataUrl, alt: gLayer.name, draggable: 'false' },
          style: { width: '100%', height: 'auto', display: 'block', pointerEvents: 'none' },
        }),
      );
      let selMirror: HTMLElement | undefined;
      if (isSelected) {
        selMirror = appendSelectionHandles(gNode, {
          initialX: gLayer.xPct,
          initialY: gLayer.yPct,
          initialW: gLayer.widthPct,
          initialH: gLayer.widthPct,
          initialRot: gLayer.rotationDeg,
          onResize: (nw) => {
            const clamped = clamp(nw, 2, 260);
            gNode.style.width = `${clamped}%`;
            mutateCover(actions, (c) => ({
              ...c,
              graphicLayers: (c.graphicLayers ?? []).map((item) => (item.id === gLayer.id ? { ...item, widthPct: clamped } : item)),
            }), false, false);
          },
          onRotate: (deg, commit) => {
            applyDragToStyle(gNode, gLayer.xPct, gLayer.yPct, deg, Boolean(gLayer.flipX), Boolean(gLayer.flipY));
            mutateCover(actions, (c) => ({
              ...c,
              graphicLayers: (c.graphicLayers ?? []).map((item) => (item.id === gLayer.id ? { ...item, rotationDeg: deg } : item)),
            }), commit, commit);
          },
        });
      }
      const onSelectGraphic = (additive: boolean) => {
        setSingleSelection(cover, 'graphic', gLayer.id, additive);
        activeInspectorTab = 'properties';
      };
      const onCommitGraphic = (nx: number, ny: number) =>
        mutateCover(actions, (c) => ({
          ...c,
          graphicLayers: (c.graphicLayers ?? []).map((item) => (item.id === gLayer.id ? { ...item, xPct: nx, yPct: ny } : item)),
        }));
      bindCanvaBoardDrag(gNode, k, gLayer.locked, () => gLayer.rotationDeg, () => [Boolean(gLayer.flipX), Boolean(gLayer.flipY)], onSelectGraphic, onCommitGraphic, selMirror);
      attachContextMenu(gNode, () => buildUniversalSelectionMenu('graphic', gLayer.id));
      attachOverhangProxy(k, gLayer.xPct, gLayer.yPct, gLayer.widthPct, Math.max(12, gLayer.widthPct * 0.72), gLayer.rotationDeg, gLayer.locked, onSelectGraphic, onCommitGraphic, () => buildUniversalSelectionMenu('graphic', gLayer.id), gNode, selMirror);
      artSurfaceEl.appendChild(gNode);
    }

    // Custom Typography Layers
    for (const tl of [...textLayers]
      .filter((item) => item.face === face && item.visible !== false)
      .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))) {
      const k = `text:${tl.id}`;
      const isSelected = selectedLayerKeys.has(k) || (activeSelectionKind === 'text' && activeLayerId === tl.id);
      const layerFont = tl.fontFamily ? resolveEffectiveFontCss('garamond', tl.fontFamily) : fontCss;
      const boxW = tl.widthPct ?? 72;
      const tNode = el('div', {
        className: `bv-cover-drag-item qv-cover-textbox${isSelected ? ' is-selected' : ''}`,
        attrs: { 'data-text-id': tl.id, 'data-layer-key': k },
        text: tl.uppercase ? tl.text.toUpperCase() : tl.text,
        style: {
          left: `${tl.xPct}%`,
          top: `${tl.yPct}%`,
          width: `${boxW}%`,
          maxWidth: 'none',
          fontSize: `${tl.fontSize}px`,
          fontFamily: layerFont,
          color: tl.color,
          backgroundColor: tl.backgroundColor && tl.backgroundColor !== 'transparent' ? tl.backgroundColor : undefined,
          textDecoration: tl.textDecoration || 'none',
          textAlign: tl.align,
          fontWeight: tl.fontWeight,
          fontStyle: tl.italic ? 'italic' : 'normal',
          letterSpacing: `${tl.letterSpacingEm}em`,
          lineHeight: String(tl.lineHeight),
          opacity: String(tl.opacity),
          mixBlendMode: tl.blendMode || 'normal',
          zIndex: String(10 + (tl.zIndex ?? 20)),
          transform: `translate(-50%, -50%) rotate(${tl.rotationDeg}deg)`,
          textShadow: tl.shadowBlur ? `0 2px ${tl.shadowBlur}px ${tl.shadowColor || 'rgba(0,0,0,0.6)'}` : 'none',
          webkitTextStroke: tl.strokeWidth ? `${tl.strokeWidth}px ${tl.strokeColor || '#000'}` : undefined,
        },
        on: {
          dblclick: (e) => {
            e.stopPropagation();
            setSingleSelection(cover, 'text', tl.id, false);
            startInlineTextEdit(
              artSurfaceEl,
              tl.text,
              tl.xPct,
              tl.yPct,
              boxW,
              tl.fontSize,
              layerFont,
              tl.color,
              tl.align,
              (nextText) =>
                mutateCover(actions, (c) => ({
                  ...c,
                  textLayers: (c.textLayers ?? []).map((item) => (item.id === tl.id ? { ...item, text: nextText } : item)),
                })),
            );
          },
        },
      });
      let selMirror: HTMLElement | undefined;
      if (isSelected) {
        selMirror = appendSelectionHandles(tNode, {
          initialX: tl.xPct,
          initialY: tl.yPct,
          initialW: boxW,
          initialH: Math.max(6, (tl.fontSize * 1.8 / facePxH) * 100),
          initialRot: tl.rotationDeg,
          textWidthResize: true,
          onResize: (nw, _nh, dir) => {
            if (dir === 'e' || dir === 'w') {
              const clampedW = clamp(nw, 10, 200);
              tNode.style.width = `${clampedW}%`;
              mutateCover(actions, (c) => ({
                ...c,
                textLayers: (c.textLayers ?? []).map((item) => (item.id === tl.id ? { ...item, widthPct: clampedW } : item)),
              }), false, false);
            } else {
              const nextFont = clamp(Math.round((nw / Math.max(10, boxW)) * tl.fontSize), 8, 96);
              tNode.style.fontSize = `${nextFont}px`;
              mutateCover(actions, (c) => ({
                ...c,
                textLayers: (c.textLayers ?? []).map((item) => (item.id === tl.id ? { ...item, fontSize: nextFont } : item)),
              }), false, false);
            }
          },
          onRotate: (deg, commit) => {
            applyDragToStyle(tNode, tl.xPct, tl.yPct, deg, false, false);
            mutateCover(actions, (c) => ({
              ...c,
              textLayers: (c.textLayers ?? []).map((item) => (item.id === tl.id ? { ...item, rotationDeg: deg } : item)),
            }), commit, commit);
          },
        });
      }
      const onSelectText = (additive: boolean) => {
        setSingleSelection(cover, 'text', tl.id, additive);
        activeInspectorTab = 'properties';
      };
      const onCommitText = (nx: number, ny: number) =>
        mutateCover(actions, (c) => ({
          ...c,
          textLayers: (c.textLayers ?? []).map((item) => (item.id === tl.id ? { ...item, xPct: nx, yPct: ny } : item)),
        }));
      bindCanvaBoardDrag(tNode, k, tl.locked, () => tl.rotationDeg, () => [false, false], onSelectText, onCommitText, selMirror);
      attachContextMenu(tNode, () => buildUniversalSelectionMenu('text', tl.id));
      attachOverhangProxy(k, tl.xPct, tl.yPct, boxW, 10, tl.rotationDeg, tl.locked, onSelectText, onCommitText, () => buildUniversalSelectionMenu('text', tl.id), tNode, selMirror);
      artSurfaceEl.appendChild(tNode);
    }

    // Customizable Freely-Movable Scanner Code
    const bc = cover.barcode;
    if (bc && bc.visible && cover.showBarcodeBox !== false && bc.face === face) {
      const k = 'barcode:main';
      const isSelected = selectedLayerKeys.has(k) || activeSelectionKind === 'barcode';
      const bcSvg = buildScannerCodeSvgMarkup(bc);
      const bcUrl = encodeSvgStringToDataUrl(bcSvg);
      const bcNode = el(
        'div',
        {
          className: `bv-cover-drag-item qv-cover-barcode-node${isSelected ? ' is-selected' : ''}`,
          attrs: { 'data-layer-key': k },
          style: {
            left: `${bc.xPct}%`,
            top: `${bc.yPct}%`,
            width: `${bc.widthPct}%`,
            height: `${bc.heightPct}%`,
            opacity: String(bc.opacity ?? 1),
            zIndex: String(10 + (bc.zIndex ?? 15)),
            transform: `translate(-50%, -50%) rotate(${bc.rotationDeg || 0}deg)`,
            padding: '0',
          },
        },
        el('img', {
          attrs: { src: bcUrl, alt: 'Cover scanner barcode', draggable: 'false' },
          style: { width: '100%', height: '100%', objectFit: 'contain', display: 'block', pointerEvents: 'none' },
        }),
      );
      let selMirror: HTMLElement | undefined;
      if (isSelected) {
        selMirror = appendSelectionHandles(bcNode, {
          initialX: bc.xPct,
          initialY: bc.yPct,
          initialW: bc.widthPct,
          initialH: bc.heightPct,
          initialRot: bc.rotationDeg,
          onResize: (nw, nh) => {
            const cw = clamp(nw, 8, 120);
            const ch = clamp(nh, 4, 80);
            bcNode.style.width = `${cw}%`;
            bcNode.style.height = `${ch}%`;
            mutateCover(actions, (c) => ({
              ...c,
              barcode: { ...(c.barcode ?? bc), widthPct: cw, heightPct: ch },
            }), false, false);
          },
          onRotate: (deg, commit) => {
            applyDragToStyle(bcNode, bc.xPct, bc.yPct, deg, false, false);
            mutateCover(actions, (c) => ({
              ...c,
              barcode: { ...(c.barcode ?? bc), rotationDeg: deg },
            }), commit, commit);
          },
        });
      }
      const onSelectBc = (additive: boolean) => {
        setSingleSelection(cover, 'barcode', 'main', additive);
        activeInspectorTab = 'properties';
      };
      const onCommitBc = (nx: number, ny: number) =>
        mutateCover(actions, (c) => ({
          ...c,
          barcode: { ...(c.barcode ?? bc), xPct: nx, yPct: ny },
        }));
      bindCanvaBoardDrag(bcNode, k, bc.locked, () => bc.rotationDeg || 0, () => [false, false], onSelectBc, onCommitBc, selMirror);
      attachContextMenu(bcNode, () => buildUniversalSelectionMenu('barcode', 'main'));
      attachOverhangProxy(k, bc.xPct, bc.yPct, bc.widthPct, bc.heightPct, bc.rotationDeg || 0, bc.locked, onSelectBc, onCommitBc, () => buildUniversalSelectionMenu('barcode', 'main'), bcNode, selMirror);
      artSurfaceEl.appendChild(bcNode);
    }

    // Vector Path / Bézier Layers (Isotropic SVG + Select Drag + Transform Handles + Gradients + Markers)
    const facePaths = [...pathLayers]
      .filter((p) => p.face === face && p.visible !== false && p.points.length >= 2)
      .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));

    for (const pl of facePaths) {
      const k = `path:${pl.id}`;
      const isSelected = selectedLayerKeys.has(k) || (activeSelectionKind === 'path' && activeLayerId === pl.id);
      const bounds = computePathBounds(pl);
      const layerSvg = svgEl('svg', {
        className: 'qv-cover-path-overlay',
        viewBox: `0 0 ${facePxW} ${facePxH}`,
        'data-path-id': pl.id,
        'data-layer-key': k,
      });
      layerSvg.style.position = 'absolute';
      layerSvg.style.inset = '0';
      layerSvg.style.width = '100%';
      layerSvg.style.height = '100%';
      layerSvg.style.overflow = 'visible';
      layerSvg.style.zIndex = String(10 + (pl.zIndex ?? 20));
      layerSvg.style.pointerEvents = 'none';

      const d = buildSvgPathD(pl.points, pl.closed, pl.subpaths, facePxW, facePxH, 0, 0);
      const defsEl = svgEl('defs');
      let fillAttr = pl.fillColor && pl.fillColor !== 'transparent' ? pl.fillColor : 'none';
      if (fillAttr !== 'none' && pl.gradientEndColor && pl.gradientMode && pl.gradientMode !== 'solid') {
        const gid = `qv-pgrad-${pl.id}`;
        const gradEl =
          pl.gradientMode === 'radial'
            ? svgEl('radialGradient', { id: gid, cx: '50%', cy: '50%', r: '60%' })
            : svgEl('linearGradient', { id: gid, x1: '0%', y1: '0%', x2: '100%', y2: '100%' });
        gradEl.append(
          svgEl('stop', { offset: '0%', 'stop-color': pl.fillColor }),
          svgEl('stop', { offset: '100%', 'stop-color': pl.gradientEndColor }),
        );
        defsEl.appendChild(gradEl);
        fillAttr = `url(#${gid})`;
      }

      const addMarkerDef = (pos: 'start' | 'end', kind?: CoverPathLayer['startMarker']): string | undefined => {
        if (!kind || kind === 'none') return undefined;
        const mid = `qv-mk-${pos}-${pl.id}`;
        const mk = svgEl('marker', {
          id: mid,
          viewBox: '0 0 10 10',
          refX: kind === 'arrow' ? '8' : '5',
          refY: '5',
          markerWidth: '5',
          markerHeight: '5',
          orient: 'auto-start-reverse',
        });
        const col = pl.strokeColor || '#c7a97b';
        if (kind === 'arrow') mk.appendChild(svgEl('path', { d: 'M 0 1 L 10 5 L 0 9 z', fill: col }));
        else if (kind === 'circle') mk.appendChild(svgEl('circle', { cx: '5', cy: '5', r: '4', fill: col }));
        else if (kind === 'diamond') mk.appendChild(svgEl('polygon', { points: '5,1 9,5 5,9 1,5', fill: col }));
        else mk.appendChild(svgEl('line', { x1: '5', y1: '1', x2: '5', y2: '9', stroke: col, 'stroke-width': '2' }));
        defsEl.appendChild(mk);
        return `url(#${mid})`;
      };
      const startMk = !pl.closed ? addMarkerDef('start', pl.startMarker) : undefined;
      const endMk = !pl.closed ? addMarkerDef('end', pl.endMarker) : undefined;
      if (defsEl.childNodes.length > 0) layerSvg.appendChild(defsEl);

      const dashMap: Record<string, string> = {
        dashed: '8 6',
        dotted: '2 4',
        'dash-dot': '9 4 2 4',
        'long-dash': '16 6',
      };
      const cxPx = ((bounds.cx / 100) * facePxW).toFixed(1);
      const cyPx = ((bounds.cy / 100) * facePxH).toFixed(1);
      const hasTf = Boolean(pl.rotationDeg) || Boolean(pl.flipX) || Boolean(pl.flipY);
      const pathEl = svgEl('path', {
        d,
        fill: fillAttr,
        'fill-rule': pl.fillRule === 'evenodd' ? 'evenodd' : 'nonzero',
        stroke: pl.strokeWidth > 0 && pl.strokeColor !== 'transparent' ? pl.strokeColor : 'none',
        'stroke-width': String(Math.max(0, pl.strokeWidth)),
        'stroke-linecap': pl.strokeCap ?? 'round',
        'stroke-linejoin': pl.strokeJoin ?? 'round',
        ...(pl.strokeDash && dashMap[pl.strokeDash] ? { 'stroke-dasharray': dashMap[pl.strokeDash] } : {}),
        ...(startMk ? { 'marker-start': startMk } : {}),
        ...(endMk ? { 'marker-end': endMk } : {}),
        ...(hasTf
          ? { transform: `translate(${cxPx}, ${cyPx}) rotate(${pl.rotationDeg || 0}) scale(${pl.flipX ? -1 : 1}, ${pl.flipY ? -1 : 1}) translate(-${cxPx}, -${cyPx})` }
          : {}),
        opacity: String(pl.opacity),
      });
      if (pl.blendMode && pl.blendMode !== 'normal') pathEl.style.mixBlendMode = pl.blendMode;
      if (pl.shadowBlur) pathEl.style.filter = `drop-shadow(0 3px ${pl.shadowBlur}px ${pl.shadowColor || 'rgba(0,0,0,0.5)'})`;

      const drawToolsActive = activeCanvasTool !== 'select' && activeTargetFace() === face;
      pathEl.style.pointerEvents = drawToolsActive ? 'none' : fillAttr !== 'none' ? 'visiblePainted' : 'stroke';
      pathEl.style.cursor = drawToolsActive ? 'default' : 'grab';

      const pathHitProxy = el('div', {
        className: `qv-path-drag-proxy${isSelected ? ' is-selected' : ''}`,
        attrs: { 'data-path-id': pl.id, 'data-layer-key': k },
        style: {
          position: 'absolute',
          left: `${bounds.cx}%`,
          top: `${bounds.cy}%`,
          width: `${Math.max(2, bounds.width)}%`,
          height: `${Math.max(2, bounds.height)}%`,
          transform: `translate(-50%, -50%) rotate(${pl.rotationDeg || 0}deg)`,
          pointerEvents: 'none',
        },
      });
      artSurfaceEl.appendChild(pathHitProxy);

      let selMirror: HTMLElement | undefined;
      if (isSelected && activeCanvasTool === 'select') {
        selMirror = appendSelectionHandles(pathHitProxy, {
          initialX: bounds.cx,
          initialY: bounds.cy,
          initialW: Math.max(2, bounds.width),
          initialH: Math.max(2, bounds.height),
          initialRot: pl.rotationDeg ?? 0,
          onResize: (nw, nh, dir, commit) => {
            const anchorLeft = dir.includes('w') ? bounds.left + bounds.width - nw : bounds.left;
            const anchorTop = dir.includes('n') ? bounds.top + bounds.height - nh : bounds.top;
            const scaled = scalePathLayerToBounds(pl, anchorLeft, anchorTop, nw, nh);
            pathEl.setAttribute('d', buildSvgPathD(scaled.points, scaled.closed, scaled.subpaths, facePxW, facePxH, 0, 0));
            if (commit) {
              mutateCover(actions, (c) => ({
                ...c,
                pathLayers: (c.pathLayers ?? []).map((item) => (item.id === pl.id ? scaled : item)),
              }));
            }
          },
          onRotate: (deg, commit) => {
            pathEl.setAttribute('transform', `translate(${cxPx}, ${cyPx}) rotate(${deg}) translate(-${cxPx}, -${cyPx})`);
            mutateCover(actions, (c) => ({
              ...c,
              pathLayers: (c.pathLayers ?? []).map((item) => (item.id === pl.id ? { ...item, rotationDeg: deg } : item)),
            }), commit, commit);
          },
        });
      }

      if (!drawToolsActive) {
        pathEl.addEventListener('pointerdown', (e) => {
          if (e.button !== 0 || activeCanvasTool !== 'select') return;
          e.preventDefault();
          e.stopPropagation();
          setSingleSelection(cover, 'path', pl.id, e.shiftKey);
          activeInspectorTab = 'properties';
          if (pl.locked) {
            renderCoverStudio(container, actions);
            return;
          }
          const sx = e.clientX;
          const sy = e.clientY;
          let moved = false;
          let lastDx = 0;
          let lastDy = 0;
          const onMove = (mv: PointerEvent) => {
            const rect = faceEl.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return;
            if (!moved && Math.hypot(mv.clientX - sx, mv.clientY - sy) < 2) return;
            moved = true;
            lastDx = ((mv.clientX - sx) / rect.width) * 100;
            lastDy = ((mv.clientY - sy) / rect.height) * 100;
            const pxX = (lastDx / 100) * facePxW;
            const pxY = (lastDy / 100) * facePxH;
            layerSvg.style.transform = `translate(${pxX.toFixed(1)}px, ${pxY.toFixed(1)}px)`;
            if (selMirror) applyDragToStyle(selMirror, bounds.cx + lastDx, bounds.cy + lastDy, pl.rotationDeg ?? 0, false, false);
          };
          const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            if (!moved) {
              renderCoverStudio(container, actions);
              return;
            }
            mutateCover(actions, (c) => ({
              ...c,
              pathLayers: (c.pathLayers ?? []).map((item) => (item.id === pl.id ? translatePathLayer(item, lastDx, lastDy) : item)),
            }));
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        });
        attachContextMenu(pathEl as unknown as HTMLElement, () => buildUniversalSelectionMenu('path', pl.id));
      }

      layerSvg.appendChild(pathEl);
      artSurfaceEl.appendChild(layerSvg);
    }

    // Illustrator Interactive Vector Canvas Overlay (Unclipped across pasteboard!)
    const interactiveToolOnFace =
      activeTargetFace() === face &&
      activeCanvasTool !== 'select' &&
      activeCanvasTool !== 'hand';

    if (interactiveToolOnFace) {
      const toolSvg = svgEl('svg', {
        className: 'qv-cover-tool-overlay',
        viewBox: `0 0 ${facePxW} ${facePxH}`,
      });
      toolSvg.style.position = 'absolute';
      toolSvg.style.inset = '0';
      toolSvg.style.width = '100%';
      toolSvg.style.height = '100%';
      toolSvg.style.overflow = 'visible';
      toolSvg.style.zIndex = '540';
      toolSvg.style.pointerEvents = 'auto';
      toolSvg.style.cursor = activeCanvasTool === 'direct' ? 'default' : 'crosshair';

      const appendPasteboardHitRect = () => {
        if (activeCanvasTool !== 'direct' && activeCanvasTool !== 'scissors') {
          toolSvg.appendChild(
            svgEl('rect', {
              x: -2400,
              y: -2400,
              width: 5400,
              height: 5400,
              fill: 'transparent',
            }),
          );
        }
      };
      appendPasteboardHitRect();

      const pctToPx = (xPct: number, yPct: number) => ({
        x: (xPct / 100) * facePxW,
        y: (yPct / 100) * facePxH,
      });

      const evToPct = (ev: PointerEvent, snapFrom?: { xPct: number; yPct: number }): { xPct: number; yPct: number } => {
        const rect = faceEl.getBoundingClientRect();
        let xPct = clamp(((ev.clientX - rect.left) / Math.max(1, rect.width)) * 100, -120, 220);
        let yPct = clamp(((ev.clientY - rect.top) / Math.max(1, rect.height)) * 100, -120, 220);
        if (ev.shiftKey && snapFrom) {
          const dx = xPct - snapFrom.xPct;
          const dy = yPct - snapFrom.yPct;
          const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
          const dist = Math.hypot(dx, dy);
          xPct = snapFrom.xPct + Math.cos(ang) * dist;
          yPct = snapFrom.yPct + Math.sin(ang) * dist;
        }
        return { xPct: Number(xPct.toFixed(2)), yPct: Number(yPct.toFixed(2)) };
      };

      const renderLivePenPreview = (cursorPt?: { xPct: number; yPct: number }, activeHandlePt?: { xPct: number; yPct: number }) => {
        clearNode(toolSvg);
        appendPasteboardHitRect();
        const ptsForPreview =
          activeCanvasTool === 'curvature'
            ? autoSmoothCatmullRom(
                cursorPt ? [...pendingPenPoints, { ...cursorPt, pointType: 'smooth' }] : pendingPenPoints,
                false,
                0.28,
              )
            : cursorPt && pendingPenPoints.length > 0
              ? [...pendingPenPoints, { xPct: cursorPt.xPct, yPct: cursorPt.yPct }]
              : pendingPenPoints;

        if (ptsForPreview.length >= 2) {
          toolSvg.appendChild(
            svgEl('path', {
              d: buildSvgPathD(ptsForPreview, false, undefined, facePxW, facePxH, 0, 0),
              fill: 'none',
              stroke: drawStrokeColor || '#c7a97b',
              'stroke-width': String(Math.max(1.5, drawStrokeWidth)),
              'stroke-linecap': 'round',
              'stroke-linejoin': 'round',
              ...(cursorPt ? { 'stroke-dasharray': '5 3' } : {}),
            }),
          );
        }
        pendingPenPoints.forEach((pt, idx) => {
          const pPx = pctToPx(pt.xPct, pt.yPct);
          const outH = getOutHandle(pt);
          const inH = getInHandle(pt);
          if (Math.hypot(outH.xPct - pt.xPct, outH.yPct - pt.yPct) > 0.1) {
            const oPx = pctToPx(outH.xPct, outH.yPct);
            toolSvg.append(
              svgEl('line', { x1: pPx.x, y1: pPx.y, x2: oPx.x, y2: oPx.y, stroke: '#3b82f6', 'stroke-width': 1 }),
              svgEl('circle', { cx: oPx.x, cy: oPx.y, r: 3.5, fill: '#3b82f6', stroke: '#ffffff', 'stroke-width': 1 }),
            );
          }
          if (Math.hypot(inH.xPct - pt.xPct, inH.yPct - pt.yPct) > 0.1) {
            const iPx = pctToPx(inH.xPct, inH.yPct);
            toolSvg.append(
              svgEl('line', { x1: pPx.x, y1: pPx.y, x2: iPx.x, y2: iPx.y, stroke: '#3b82f6', 'stroke-width': 1 }),
              svgEl('circle', { cx: iPx.x, cy: iPx.y, r: 3.5, fill: '#3b82f6', stroke: '#ffffff', 'stroke-width': 1 }),
            );
          }
          if (idx === 0 && pendingPenPoints.length >= 3) {
            toolSvg.appendChild(svgEl('circle', { cx: pPx.x, cy: pPx.y, r: 6.5, fill: 'rgba(199,169,123,0.22)', stroke: '#c7a97b', 'stroke-width': 1.2 }));
          }
          toolSvg.appendChild(
            svgEl('rect', {
              x: pPx.x - 4,
              y: pPx.y - 4,
              width: 8,
              height: 8,
              fill: idx === pendingPenPoints.length - 1 ? '#c7a97b' : '#ffffff',
              stroke: '#0b0d12',
              'stroke-width': 1.2,
            }),
          );
        });
        if (activeHandlePt && pendingPenPoints.length > 0) {
          const anchor = pendingPenPoints[pendingPenPoints.length - 1];
          const aPx = pctToPx(anchor.xPct, anchor.yPct);
          const hPx = pctToPx(activeHandlePt.xPct, activeHandlePt.yPct);
          toolSvg.append(
            svgEl('line', { x1: aPx.x, y1: aPx.y, x2: hPx.x, y2: hPx.y, stroke: '#c7a97b', 'stroke-width': 1.2 }),
            svgEl('circle', { cx: hPx.x, cy: hPx.y, r: 4, fill: '#c7a97b', stroke: '#ffffff', 'stroke-width': 1 }),
          );
        }
      };

      if (activeCanvasTool === 'pen' || activeCanvasTool === 'curvature') {
        renderLivePenPreview();
        const commitPenPath = (closed: boolean) => {
          if (pendingPenPoints.length < 2) {
            pendingPenPoints = [];
            renderCoverStudio(container, actions);
            return;
          }
          const finalPts =
            activeCanvasTool === 'curvature'
              ? autoSmoothCatmullRom(pendingPenPoints, closed || drawClosedPath, 0.28)
              : pendingPenPoints.map((p) => ({ ...p }));
          const created = createPathLayer(face, finalPts, {
            name: `${activeCanvasTool === 'curvature' ? 'Curve' : 'Pen'} Path ${pathLayers.length + 1}`,
            closed: closed || drawClosedPath,
            strokeColor: drawStrokeColor,
            strokeWidth: drawStrokeWidth,
            fillColor: closed || drawClosedPath ? (drawFillColor === 'transparent' ? cover.accentColor : drawFillColor) : 'transparent',
            blendMode: drawBlendMode,
          });
          created.strokeDash = drawStrokeDash;
          pendingPenPoints = [];
          setSingleSelection(cover, 'path', created.id, false);
          mutateCover(actions, (c) => ({ ...c, pathLayers: [...(c.pathLayers ?? []), created] }));
        };

        toolSvg.addEventListener('pointermove', (mv) => {
          if (pendingPenPoints.length > 0) {
            renderLivePenPreview(evToPct(mv, pendingPenPoints[pendingPenPoints.length - 1]));
          }
        });
        toolSvg.addEventListener('dblclick', (e) => {
          e.preventDefault();
          e.stopPropagation();
          commitPenPath(false);
        });
        toolSvg.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          const ptPct = evToPct(e, pendingPenPoints[pendingPenPoints.length - 1]);
          // Check close loop on first point
          if (pendingPenPoints.length >= 3) {
            const p0 = pctToPx(pendingPenPoints[0].xPct, pendingPenPoints[0].yPct);
            const curP = pctToPx(ptPct.xPct, ptPct.yPct);
            if (Math.hypot(curP.x - p0.x, curP.y - p0.y) <= 10) {
              commitPenPath(true);
              return;
            }
          }
          const newPt: CoverPathPoint = {
            xPct: ptPct.xPct,
            yPct: ptPct.yPct,
            pointType: activeCanvasTool === 'curvature' ? (e.altKey ? 'corner' : 'smooth') : 'corner',
          };
          pendingPenPoints.push(newPt);
          renderLivePenPreview();
          if (activeCanvasTool === 'pen') {
            const sx = e.clientX;
            const sy = e.clientY;
            let dragged = false;
            const onMove = (mv: PointerEvent) => {
              if (!dragged && Math.hypot(mv.clientX - sx, mv.clientY - sy) < 4) return;
              dragged = true;
              const hOut = evToPct(mv, newPt);
              newPt.outXPct = hOut.xPct;
              newPt.outYPct = hOut.yPct;
              if (!mv.altKey) {
                newPt.inXPct = Number((newPt.xPct * 2 - hOut.xPct).toFixed(2));
                newPt.inYPct = Number((newPt.yPct * 2 - hOut.yPct).toFixed(2));
                newPt.pointType = 'symmetric';
              } else {
                newPt.pointType = 'corner';
              }
              renderLivePenPreview(undefined, hOut);
            };
            const onUp = () => {
              window.removeEventListener('pointermove', onMove);
              window.removeEventListener('pointerup', onUp);
              renderLivePenPreview();
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
          }
        });
      } else if (activeCanvasTool === 'pencil') {
        let rawPts: Array<{ xPct: number; yPct: number }> = [];
        let livePoly: SVGPolylineElement | null = null;
        toolSvg.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          toolSvg.setPointerCapture?.(e.pointerId);
          rawPts = [evToPct(e)];
          const p0 = pctToPx(rawPts[0].xPct, rawPts[0].yPct);
          livePoly = svgEl('polyline', {
            points: `${p0.x.toFixed(1)},${p0.y.toFixed(1)}`,
            fill: 'none',
            stroke: drawStrokeColor,
            'stroke-width': String(Math.max(1.5, drawStrokeWidth)),
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
          });
          toolSvg.appendChild(livePoly);
          const onMove = (mv: PointerEvent) => {
            const pt = evToPct(mv);
            const prev = rawPts[rawPts.length - 1];
            if (Math.hypot(pt.xPct - prev.xPct, pt.yPct - prev.yPct) >= 0.8) {
              rawPts.push(pt);
              livePoly?.setAttribute('points', rawPts.map((r) => { const q = pctToPx(r.xPct, r.yPct); return `${q.x.toFixed(1)},${q.y.toFixed(1)}`; }).join(' '));
            }
          };
          const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            if (rawPts.length >= 2) {
              const fitted = fitFreehandPointsToBezier(rawPts, drawClosedPath, pencilSmoothing);
              const created = createPathLayer(face, fitted, {
                name: `Pencil Path ${pathLayers.length + 1}`,
                closed: drawClosedPath,
                strokeColor: drawStrokeColor,
                strokeWidth: drawStrokeWidth,
                fillColor: drawClosedPath ? (drawFillColor === 'transparent' ? cover.accentColor : drawFillColor) : 'transparent',
                blendMode: drawBlendMode,
              });
              created.strokeDash = drawStrokeDash;
              setSingleSelection(cover, 'path', created.id, false);
              mutateCover(actions, (c) => ({ ...c, pathLayers: [...(c.pathLayers ?? []), created] }));
            }
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        });
      } else if (
        activeCanvasTool === 'line' ||
        activeCanvasTool === 'rect-draw' ||
        activeCanvasTool === 'ellipse-draw' ||
        activeCanvasTool === 'poly-draw'
      ) {
        toolSvg.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          toolSvg.setPointerCapture?.(e.pointerId);
          const origin = evToPct(e);
          const previewEl =
            activeCanvasTool === 'line'
              ? svgEl('line', { stroke: drawStrokeColor || '#c7a97b', 'stroke-width': String(Math.max(1.5, drawStrokeWidth)), 'stroke-dasharray': '5 3' })
              : svgEl('rect', { fill: 'rgba(199,169,123,0.12)', stroke: drawStrokeColor || '#c7a97b', 'stroke-width': '1.5', 'stroke-dasharray': '5 3' });
          toolSvg.appendChild(previewEl);
          let curEnd = { ...origin };
          const onMove = (mv: PointerEvent) => {
            curEnd = evToPct(mv, mv.shiftKey && activeCanvasTool === 'line' ? origin : undefined);
            if (activeCanvasTool === 'line') {
              const p1 = pctToPx(origin.xPct, origin.yPct);
              const p2 = pctToPx(curEnd.xPct, curEnd.yPct);
              previewEl.setAttribute('x1', p1.x.toFixed(1));
              previewEl.setAttribute('y1', p1.y.toFixed(1));
              previewEl.setAttribute('x2', p2.x.toFixed(1));
              previewEl.setAttribute('y2', p2.y.toFixed(1));
            } else {
              let minX = Math.min(origin.xPct, curEnd.xPct);
              let maxX = Math.max(origin.xPct, curEnd.xPct);
              let minY = Math.min(origin.yPct, curEnd.yPct);
              let maxY = Math.max(origin.yPct, curEnd.yPct);
              if (mv.shiftKey) {
                const side = Math.max(maxX - minX, (maxY - minY) * (facePxH / facePxW));
                maxX = minX + side;
                maxY = minY + side * (facePxW / facePxH);
              }
              const p1 = pctToPx(minX, minY);
              const p2 = pctToPx(maxX, maxY);
              previewEl.setAttribute('x', p1.x.toFixed(1));
              previewEl.setAttribute('y', p1.y.toFixed(1));
              previewEl.setAttribute('width', Math.max(1, p2.x - p1.x).toFixed(1));
              previewEl.setAttribute('height', Math.max(1, p2.y - p1.y).toFixed(1));
            }
          };
          const onUp = (up: PointerEvent) => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            curEnd = evToPct(up, up.shiftKey && activeCanvasTool === 'line' ? origin : undefined);
            if (Math.hypot(curEnd.xPct - origin.xPct, curEnd.yPct - origin.yPct) < 1.5) return;
            if (activeCanvasTool === 'line') {
              const created = createPathLayer(
                face,
                [
                  { xPct: origin.xPct, yPct: origin.yPct, pointType: 'corner' },
                  { xPct: curEnd.xPct, yPct: curEnd.yPct, pointType: 'corner' },
                ],
                { name: `Line ${pathLayers.length + 1}`, closed: false, strokeColor: drawStrokeColor, strokeWidth: drawStrokeWidth, fillColor: 'transparent', blendMode: drawBlendMode },
              );
              created.strokeDash = drawStrokeDash;
              setSingleSelection(cover, 'path', created.id, false);
              mutateCover(actions, (c) => ({ ...c, pathLayers: [...(c.pathLayers ?? []), created] }));
            } else {
              let minX = Math.min(origin.xPct, curEnd.xPct);
              let maxX = Math.max(origin.xPct, curEnd.xPct);
              let minY = Math.min(origin.yPct, curEnd.yPct);
              let maxY = Math.max(origin.yPct, curEnd.yPct);
              if (up.shiftKey) {
                const side = Math.max(maxX - minX, (maxY - minY) * (facePxH / facePxW));
                maxX = minX + side;
                maxY = minY + side * (facePxW / facePxH);
              }
              const kind: CoverShapeKind =
                activeCanvasTool === 'rect-draw' ? 'rect' : activeCanvasTool === 'ellipse-draw' ? 'circle' : 'star';
              const created = createShapeLayer(face, kind, drawFillColor === 'transparent' ? cover.accentColor : drawFillColor);
              created.xPct = Number(((minX + maxX) / 2).toFixed(2));
              created.yPct = Number(((minY + maxY) / 2).toFixed(2));
              created.widthPct = Number(Math.max(4, maxX - minX).toFixed(2));
              created.heightPct = Number(Math.max(3, maxY - minY).toFixed(2));
              created.opacity = 0.85;
              setSingleSelection(cover, 'shape', created.id, false);
              activeCanvasTool = 'select';
              mutateCover(actions, (c) => ({ ...c, shapeLayers: [...(c.shapeLayers ?? []), created] }));
            }
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        });
      } else if (activeCanvasTool === 'direct' || activeCanvasTool === 'scissors') {
        const activePl = selectedPathLayer && selectedPathLayer.face === face ? selectedPathLayer : facePaths[facePaths.length - 1] ?? null;
        if (activeCanvasTool === 'direct' && !activePl && selectedShapeLayer && selectedShapeLayer.face === face) {
          // Offer instant click-to-convert hint and direct selection of any shape/path
          toolSvg.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;
            const ptPct = evToPct(e);
            const hitShape = [...shapeLayers]
              .reverse()
              .find(
                (s) =>
                  s.face === face &&
                  Math.abs(ptPct.xPct - s.xPct) <= s.widthPct / 2 + 2 &&
                  Math.abs(ptPct.yPct - s.yPct) <= Math.max(4, s.heightPct) / 2 + 2,
              );
            if (hitShape) {
              e.stopPropagation();
              const conv = convertShapeToPathLayer(hitShape);
              setSingleSelection(cover, 'path', conv.id, false);
              mutateCover(actions, (c) => ({
                ...c,
                shapeLayers: (c.shapeLayers ?? []).filter((s) => s.id !== hitShape.id),
                pathLayers: [...(c.pathLayers ?? []), conv],
              }));
            }
          });
        } else if (activePl) {
          const liveOutline = svgEl('path', {
            d: buildSvgPathD(activePl.points, activePl.closed, activePl.subpaths, facePxW, facePxH, 0, 0),
            fill: 'none',
            stroke: '#3b82f6',
            'stroke-width': '1.4',
            'stroke-dasharray': '4 3',
          });
          const hitCurve = svgEl('path', {
            d: buildSvgPathD(activePl.points, activePl.closed, activePl.subpaths, facePxW, facePxH, 0, 0),
            fill: 'none',
            stroke: 'transparent',
            'stroke-width': '14',
          });
          hitCurve.style.cursor = 'copy';
          hitCurve.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            const ptPct = evToPct(e);
            const hit = findNearestSegmentOnPath(activePl.points, activePl.closed, ptPct.xPct, ptPct.yPct);
            if (!hit) return;
            const inserted = subdivideCubicSegment(activePl.points, activePl.closed, hit.segIndex, hit.t);
            const newNodeIdx = hit.segIndex + 1;
            if (activeCanvasTool === 'scissors') {
              const splitRes = splitPathAtAnchor({ ...activePl, points: inserted }, newNodeIdx);
              mutateCover(actions, (c) => ({
                ...c,
                pathLayers: [...(c.pathLayers ?? []).filter((p) => p.id !== activePl.id), ...splitRes],
              }));
              actions.notify('Split vector path at cut point');
              return;
            }
            activePathNodeIndex = newNodeIdx;
            mutateCover(actions, (c) => ({
              ...c,
              pathLayers: (c.pathLayers ?? []).map((p) => (p.id === activePl.id ? { ...p, points: inserted } : p)),
            }));
          });
          toolSvg.append(liveOutline, hitCurve);

          const drawNodeHandles = (pts: CoverPathPoint[]) => {
            pts.forEach((pt, idx) => {
              const pPx = pctToPx(pt.xPct, pt.yPct);
              const isNodeActive = idx === activePathNodeIndex;
              if (activeCanvasTool === 'direct') {
                const inH = getInHandle(pt);
                const outH = getOutHandle(pt);
                const drawHandle = (hx: number, hy: number, which: 'in' | 'out') => {
                  if (Math.hypot(hx - pt.xPct, hy - pt.yPct) < 0.08 && !isNodeActive) return;
                  const hPx = pctToPx(hx, hy);
                  const lineEl = svgEl('line', { x1: pPx.x, y1: pPx.y, x2: hPx.x, y2: hPx.y, stroke: '#3b82f6', 'stroke-width': '1' });
                  const circEl = svgEl('circle', { cx: hPx.x, cy: hPx.y, r: '4', fill: '#3b82f6', stroke: '#ffffff', 'stroke-width': '1.2' });
                  circEl.style.cursor = 'grab';
                  circEl.addEventListener('pointerdown', (e) => {
                    if (e.button !== 0) return;
                    e.stopPropagation();
                    activePathNodeIndex = idx;
                    const draftPts = activePl.points.map((q) => ({ ...q }));
                    const cur = draftPts[idx];
                    const onMove = (mv: PointerEvent) => {
                      const mp = evToPct(mv);
                      if (which === 'in') {
                        cur.inXPct = mp.xPct;
                        cur.inYPct = mp.yPct;
                        if (cur.pointType !== 'corner' && !mv.altKey) {
                          cur.outXPct = Number((cur.xPct * 2 - mp.xPct).toFixed(2));
                          cur.outYPct = Number((cur.yPct * 2 - mp.yPct).toFixed(2));
                        } else if (mv.altKey) cur.pointType = 'corner';
                      } else {
                        cur.outXPct = mp.xPct;
                        cur.outYPct = mp.yPct;
                        if (cur.pointType !== 'corner' && !mv.altKey) {
                          cur.inXPct = Number((cur.xPct * 2 - mp.xPct).toFixed(2));
                          cur.inYPct = Number((cur.yPct * 2 - mp.yPct).toFixed(2));
                        } else if (mv.altKey) cur.pointType = 'corner';
                      }
                      const nextPx = pctToPx(mp.xPct, mp.yPct);
                      circEl.setAttribute('cx', nextPx.x.toFixed(1));
                      circEl.setAttribute('cy', nextPx.y.toFixed(1));
                      lineEl.setAttribute('x2', nextPx.x.toFixed(1));
                      lineEl.setAttribute('y2', nextPx.y.toFixed(1));
                      liveOutline.setAttribute('d', buildSvgPathD(draftPts, activePl.closed, activePl.subpaths, facePxW, facePxH, 0, 0));
                    };
                    const onUp = () => {
                      window.removeEventListener('pointermove', onMove);
                      window.removeEventListener('pointerup', onUp);
                      mutateCover(actions, (c) => ({
                        ...c,
                        pathLayers: (c.pathLayers ?? []).map((p) => (p.id === activePl.id ? { ...p, points: draftPts } : p)),
                      }));
                    };
                    window.addEventListener('pointermove', onMove);
                    window.addEventListener('pointerup', onUp);
                  });
                  toolSvg.append(lineEl, circEl);
                };
                drawHandle(inH.xPct, inH.yPct, 'in');
                drawHandle(outH.xPct, outH.yPct, 'out');
              }

              const nodeEl: SVGElement =
                pt.pointType === 'corner'
                  ? svgEl('rect', {
                      x: pPx.x - 4.5,
                      y: pPx.y - 4.5,
                      width: 9,
                      height: 9,
                      fill: isNodeActive ? '#c7a97b' : '#ffffff',
                      stroke: '#0b0d12',
                      'stroke-width': '1.4',
                    })
                  : svgEl('circle', {
                      cx: pPx.x,
                      cy: pPx.y,
                      r: '4.5',
                      fill: isNodeActive ? '#c7a97b' : '#ffffff',
                      stroke: '#0b0d12',
                      'stroke-width': '1.4',
                    });
              nodeEl.style.cursor = activeCanvasTool === 'scissors' ? 'crosshair' : 'pointer';
              nodeEl.addEventListener('dblclick', (e) => {
                if (activeCanvasTool !== 'direct') return;
                e.stopPropagation();
                const toggled = activePl.points.map((q, j) =>
                  j === idx ? { ...q, pointType: (q.pointType === 'corner' ? 'smooth' : 'corner') as CoverPathPoint['pointType'] } : { ...q },
                );
                const smoothed = toggled[idx].pointType === 'smooth'
                  ? autoSmoothCatmullRom(toggled, activePl.closed, 0.25)
                  : toggled.map((q, j) => (j === idx ? { xPct: q.xPct, yPct: q.yPct, pointType: 'corner' as const } : q));
                mutateCover(actions, (c) => ({
                  ...c,
                  pathLayers: (c.pathLayers ?? []).map((p) => (p.id === activePl.id ? { ...p, points: smoothed } : p)),
                }));
              });
              nodeEl.addEventListener('pointerdown', (e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                if (activeCanvasTool === 'scissors') {
                  const splitRes = splitPathAtAnchor(activePl, idx);
                  mutateCover(actions, (c) => ({
                    ...c,
                    pathLayers: [...(c.pathLayers ?? []).filter((p) => p.id !== activePl.id), ...splitRes],
                  }));
                  actions.notify('Split vector path at anchor');
                  return;
                }
                activePathNodeIndex = idx;
                const draftPts = activePl.points.map((q) => ({ ...q }));
                const orig = { ...draftPts[idx] };
                let moved = false;
                const onMove = (mv: PointerEvent) => {
                  moved = true;
                  const mp = evToPct(mv);
                  const dx = mp.xPct - orig.xPct;
                  const dy = mp.yPct - orig.yPct;
                  const tgt = draftPts[idx];
                  tgt.xPct = Number(mp.xPct.toFixed(2));
                  tgt.yPct = Number(mp.yPct.toFixed(2));
                  if (orig.inXPct !== undefined) tgt.inXPct = Number((orig.inXPct + dx).toFixed(2));
                  if (orig.inYPct !== undefined) tgt.inYPct = Number((orig.inYPct + dy).toFixed(2));
                  if (orig.outXPct !== undefined) tgt.outXPct = Number((orig.outXPct + dx).toFixed(2));
                  if (orig.outYPct !== undefined) tgt.outYPct = Number((orig.outYPct + dy).toFixed(2));
                  const nextPx = pctToPx(tgt.xPct, tgt.yPct);
                  if (nodeEl.tagName.toLowerCase() === 'rect') {
                    nodeEl.setAttribute('x', (nextPx.x - 4.5).toFixed(1));
                    nodeEl.setAttribute('y', (nextPx.y - 4.5).toFixed(1));
                  } else {
                    nodeEl.setAttribute('cx', nextPx.x.toFixed(1));
                    nodeEl.setAttribute('cy', nextPx.y.toFixed(1));
                  }
                  liveOutline.setAttribute('d', buildSvgPathD(draftPts, activePl.closed, activePl.subpaths, facePxW, facePxH, 0, 0));
                };
                const onUp = () => {
                  window.removeEventListener('pointermove', onMove);
                  window.removeEventListener('pointerup', onUp);
                  if (!moved) {
                    renderCoverStudio(container, actions);
                    return;
                  }
                  mutateCover(actions, (c) => ({
                    ...c,
                    pathLayers: (c.pathLayers ?? []).map((p) => (p.id === activePl.id ? { ...p, points: draftPts } : p)),
                  }));
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
              });
              toolSvg.appendChild(nodeEl);
            });
          };
          drawNodeHandles(activePl.points);
        }
      }

      unclippedOverlayEl.appendChild(toolSvg);
    }

    if (isDesktopProCover) {
      if (commentPinMode && activeTargetFace() === face) {
        faceEl.style.cursor = 'crosshair';
        faceEl.addEventListener(
          'click',
          (ev) => {
            if (!commentPinMode) return;
            const rect = faceEl.getBoundingClientRect();
            const xPct = clamp(Math.round(((ev.clientX - rect.left) / Math.max(1, rect.width)) * 100), 4, 96);
            const yPct = clamp(Math.round(((ev.clientY - rect.top) / Math.max(1, rect.height)) * 100), 4, 96);
            const author = project.activeAuthorLabel || penName || 'Reviewer';
            commentPinMode = false;
            mutateCover(actions, (c) => ({
              ...c,
              comments: [...(c.comments ?? []), { id: newId('cpin'), face, xPct, yPct, author, text: `Review pin (${xPct}%, ${yPct}%)`, resolved: false, createdAt: new Date().toISOString() }],
            }));
          },
          { once: true },
        );
      }
      comments.forEach((cm, idx) => {
        if (cm.face !== face) return;
        unclippedOverlayEl.appendChild(
          el('button', {
            className: `qv-cover-pin${cm.resolved ? ' is-resolved' : ''}`,
            text: String(idx + 1),
            attrs: { type: 'button', 'aria-label': `Review pin ${idx + 1}` },
            tooltip: { title: cm.author, short: cm.text },
            style: { left: `${cm.xPct}%`, top: `${cm.yPct}%`, pointerEvents: 'auto' },
            on: {
              click: (e) => {
                e.stopPropagation();
                activeToolTab = 'collab';
                renderCoverStudio(container, actions);
              },
            },
          }),
        );
      });
    }

    return { artSurfaceEl, unclippedOverlayEl, bindCanvaBoardDrag, appendSelectionHandles, attachOverhangProxy };
  };

  // --- Shared Helper for Core Text & Draggable Face Blocks ---
  const createPositionedTextNode = (
    faceEl: HTMLElement,
    faceTools: ReturnType<typeof renderFaceLayers>,
    opts: {
      selKind: 'element' | 'face-block';
      selKey: string;
      placement: CoverElementPlacement;
      text: string;
      innerEl?: HTMLElement;
      defaultWidthPct: number;
      defaultColor: string;
      fontWeightDefault?: string;
      italicDefault?: boolean;
      uppercaseDefault?: boolean;
      extraStyle?: Partial<CSSStyleDeclaration>;
      onCommitPos: (nx: number, ny: number) => void;
      onLiveWidth?: (nw: number) => void;
      onLiveFontSize?: (nf: number) => void;
      onLiveRotate?: (deg: number, commit: boolean) => void;
      onDblClickEdit?: (nextVal: string) => void;
    },
  ) => {
    const pl = opts.placement;
    if (!pl.visible) return;
    const itemKey = keyForSelection(opts.selKind, opts.selKey);
    const isSelected =
      selectedLayerKeys.has(itemKey) ||
      (opts.selKind === 'element' && activeSelectionKind === 'element' && activeElementKey === opts.selKey) ||
      (opts.selKind === 'face-block' && activeSelectionKind === 'face-block' && activeFaceElementKey === opts.selKey);
    const boxW = pl.widthPct ?? opts.defaultWidthPct;
    const nodeFont = pl.fontFamily ? resolveEffectiveFontCss('garamond', pl.fontFamily) : fontCss;
    const displayStr = (pl.uppercase ?? opts.uppercaseDefault) ? opts.text.toUpperCase() : opts.text;

    const node = el(
      'div',
      {
        className: `bv-cover-drag-item qv-cover-textbox${isSelected ? ' is-selected' : ''}`,
        attrs: {
          'data-cover-el': opts.selKind === 'element' ? opts.selKey : undefined,
          'data-face-block': opts.selKind === 'face-block' ? opts.selKey : undefined,
          'data-layer-key': itemKey,
        },
        text: opts.innerEl ? undefined : displayStr,
        style: {
          left: `${pl.xPct}%`,
          top: `${pl.yPct}%`,
          width: `${boxW}%`,
          maxWidth: 'none',
          fontSize: `${pl.fontSize}px`,
          fontFamily: nodeFont,
          textAlign: pl.align,
          color: pl.color ?? opts.defaultColor,
          fontWeight: pl.fontWeight ?? opts.fontWeightDefault ?? '500',
          fontStyle: (pl.italic ?? opts.italicDefault) ? 'italic' : 'normal',
          textDecoration: pl.textDecoration ?? 'none',
          lineHeight: pl.lineHeight ? String(pl.lineHeight) : '1.22',
          opacity: String(pl.opacity ?? 1),
          mixBlendMode: pl.blendMode || 'normal',
          backgroundColor: pl.backgroundColor && pl.backgroundColor !== 'transparent' ? pl.backgroundColor : undefined,
          letterSpacing: pl.letterSpacingEm !== undefined ? `${pl.letterSpacingEm}em` : undefined,
          textShadow: pl.shadowBlur ? `0 2px ${pl.shadowBlur}px ${pl.shadowColor || 'rgba(0,0,0,0.6)'}` : undefined,
          webkitTextStroke: pl.strokeWidth ? `${pl.strokeWidth}px ${pl.strokeColor || '#000'}` : undefined,
          transform: `translate(-50%, -50%) rotate(${pl.rotationDeg ?? 0}deg)`,
          zIndex: String(10 + (pl.zIndex ?? 11)),
          ...(opts.extraStyle ?? {}),
        },
        on: opts.onDblClickEdit
          ? {
              dblclick: (e) => {
                e.stopPropagation();
                startInlineTextEdit(
                  faceEl,
                  opts.text,
                  pl.xPct,
                  pl.yPct,
                  boxW,
                  pl.fontSize,
                  nodeFont,
                  pl.color ?? opts.defaultColor,
                  pl.align,
                  opts.onDblClickEdit!,
                );
              },
            }
          : undefined,
      },
      opts.innerEl ?? null,
    );

    let selMirror: HTMLElement | undefined;
    if (isSelected) {
      selMirror = faceTools.appendSelectionHandles(node, {
        initialX: pl.xPct,
        initialY: pl.yPct,
        initialW: boxW,
        initialH: Math.max(6, ((pl.fontSize * 1.6) / frontH) * 100),
        initialRot: pl.rotationDeg ?? 0,
        textWidthResize: true,
        onResize: (nw, _nh, dir) => {
          if (dir === 'e' || dir === 'w') {
            const cw = clamp(nw, 10, 200);
            node.style.width = `${cw}%`;
            opts.onLiveWidth?.(cw);
          } else {
            const nf = clamp(Math.round((nw / Math.max(10, boxW)) * pl.fontSize), 8, 96);
            node.style.fontSize = `${nf}px`;
            opts.onLiveFontSize?.(nf);
          }
        },
        onRotate: opts.onLiveRotate
          ? (deg, commit) => {
              applyDragToStyle(node, pl.xPct, pl.yPct, deg, false, false);
              opts.onLiveRotate?.(deg, commit);
            }
          : undefined,
      });
    }

    const onSel = (additive: boolean) => {
      setSingleSelection(cover, opts.selKind, opts.selKey, additive);
      activeInspectorTab = 'properties';
    };
    faceTools.bindCanvaBoardDrag(node, itemKey, pl.locked, () => pl.rotationDeg ?? 0, () => [false, false], onSel, opts.onCommitPos, selMirror);
    attachContextMenu(node, () => buildUniversalSelectionMenu(opts.selKind, opts.selKey));
    faceTools.attachOverhangProxy(itemKey, pl.xPct, pl.yPct, boxW, 10, pl.rotationDeg ?? 0, pl.locked, onSel, opts.onCommitPos, () => buildUniversalSelectionMenu(opts.selKind, opts.selKey), node, selMirror);
    faceTools.artSurfaceEl.appendChild(node);
  };

  // --- Build Faces ---
  const buildFrontFace = (): HTMLElement => {
    const isWrapMulti = coverWrapMode === 'full-wrap' || coverWrapMode === 'dust-jacket';
    const frontCanvas = el('div', {
      className: `bv-cover-front bv-cover-board-face${isWrapMulti && activeTargetFace() === 'front' ? ' bv-cover-face-active' : ''}`,
      style: {
        width: `${frontW}px`,
        height: `${frontH}px`,
        color: cover.textColor,
        fontFamily: fontCss,
        zIndex: activeTargetFace() === 'front' ? '8' : '2',
      },
      on: {
        pointerdown: (e) => {
          const tgt = e.target as HTMLElement;
          if (tgt.closest('.bv-cover-drag-item') || tgt.closest('.qv-cover-handle') || tgt.closest('.qv-cover-pin')) return;
          activeEditFace = 'front';
        },
      },
    });
    const backdropClip = el('div', { className: 'qv-face-backdrop-clip' });
    appendFaceBackdropLayers(backdropClip, 'front');
    const hasSeededFrames = shapeLayers.some((s) => s.face === 'front' && s.templateSeeded);
    if (!hasSeededFrames && (cover.template === 'obsidian-foil' || cover.template === 'ivory-classic')) {
      backdropClip.appendChild(el('div', { style: { position: 'absolute', inset: '24px', border: `1.5px solid ${cover.accentColor}`, pointerEvents: 'none', zIndex: '2' } }));
    } else if (!hasSeededFrames && cover.template === 'editorial-band') {
      backdropClip.appendChild(el('div', { style: { position: 'absolute', left: '0', right: '0', top: '62%', height: '6px', background: cover.accentColor, pointerEvents: 'none', zIndex: '2' } }));
    } else if (!hasSeededFrames && cover.template === 'minimal-spine') {
      backdropClip.appendChild(el('div', { style: { position: 'absolute', left: '24px', top: '24px', bottom: '24px', width: '5px', background: cover.accentColor, pointerEvents: 'none', zIndex: '2' } }));
    }
    frontCanvas.appendChild(backdropClip);

    const faceTools = renderFaceLayers(frontCanvas, 'front', backdropClip);

    const bindCoreText = (
      key: CoverElementKey,
      text: string,
      defaultWidthPct: number,
      defaultColor: string,
      fontWeightDefault: string,
      italicDefault = false,
      uppercaseDefault = false,
      letterSpacingDefault?: string,
      innerEl?: HTMLElement,
    ) => {
      createPositionedTextNode(frontCanvas, faceTools, {
        selKind: 'element',
        selKey: key,
        placement: cover.elements[key],
        text,
        innerEl,
        defaultWidthPct,
        defaultColor,
        fontWeightDefault,
        italicDefault,
        uppercaseDefault,
        extraStyle: letterSpacingDefault && cover.elements[key].letterSpacingEm === undefined ? { letterSpacing: letterSpacingDefault } : undefined,
        onCommitPos: (nx, ny) =>
          mutateCover(actions, (c) => ({
            ...c,
            elements: { ...c.elements, [key]: { ...c.elements[key], xPct: nx, yPct: ny } },
          })),
        onLiveWidth: (nw) =>
          mutateCover(actions, (c) => ({
            ...c,
            elements: { ...c.elements, [key]: { ...c.elements[key], widthPct: nw } },
          }), false, false),
        onLiveFontSize: (nf) =>
          mutateCover(actions, (c) => ({
            ...c,
            elements: { ...c.elements, [key]: { ...c.elements[key], fontSize: nf } },
          }), false, false),
        onLiveRotate: (deg, commit) =>
          mutateCover(actions, (c) => ({
            ...c,
            elements: { ...c.elements, [key]: { ...c.elements[key], rotationDeg: deg } },
          }), commit, commit),
        onDblClickEdit:
          key === 'signature'
            ? undefined
            : (nextVal) => {
                if (key === 'edition') {
                  mutateCover(actions, (c) => ({ ...c, editionLabel: nextVal }));
                } else {
                  actions.mutateProject((prev) => {
                    if (key === 'title') return { ...prev, title: nextVal };
                    if (key === 'subtitle') return { ...prev, subtitle: nextVal };
                    const next = normalizeProjectDefaults(prev);
                    if (next.authorIdentity) next.authorIdentity.penName = nextVal;
                    return { ...next, author: nextVal };
                  });
                }
              },
      });
    };

    bindCoreText('edition', cover.editionLabel, 76, cover.accentColor, '600', false, true, '0.16em');
    bindCoreText('title', project.title, 82, cover.textColor, '600');
    bindCoreText('subtitle', project.subtitle, 78, cover.textColor, '400', true);
    bindCoreText('author', penName, 76, cover.textColor, '600', false, true, '0.14em');

    if (identity.signatureSvgDataUrl) {
      bindCoreText(
        'signature',
        identity.signatureText || penName,
        42,
        cover.accentColor,
        '400',
        false,
        false,
        undefined,
        el('img', {
          attrs: { src: identity.signatureSvgDataUrl, alt: `${penName} signature`, draggable: 'false' },
          style: { maxWidth: '100%', maxHeight: '48px', pointerEvents: 'none', display: 'block', margin: '0 auto' },
        }),
      );
    } else if (identity.signatureText) {
      bindCoreText('signature', identity.signatureText, 64, cover.accentColor, '400', true);
    }

    return frontCanvas;
  };

  const buildBackFace = (): HTMLElement => {
    const isWrapMulti = coverWrapMode === 'full-wrap' || coverWrapMode === 'dust-jacket';
    const back = el('div', {
      className: `bv-cover-back bv-cover-board-face${isWrapMulti && activeTargetFace() === 'back' ? ' bv-cover-face-active' : ''}`,
      style: {
        width: `${frontW}px`,
        height: `${frontH}px`,
        color: cover.textColor,
        fontFamily: fontCss,
        zIndex: activeTargetFace() === 'back' ? '8' : '2',
      },
      on: {
        pointerdown: (e) => {
          const tgt = e.target as HTMLElement;
          if (tgt.closest('.bv-cover-drag-item') || tgt.closest('.qv-cover-handle') || tgt.closest('.qv-cover-pin')) return;
          activeEditFace = 'back';
        },
      },
    });
    const backdropClip = el('div', { className: 'qv-face-backdrop-clip' });
    appendFaceBackdropLayers(backdropClip, 'back');
    back.appendChild(backdropClip);
    const faceTools = renderFaceLayers(back, 'back', backdropClip);

    const bindFaceTextBlock = (fk: 'back-headline' | 'back-blurb' | 'author-bio', text: string, defColor: string) => {
      const cfg = cover.faceElements?.[fk];
      if (!cfg) return;
      createPositionedTextNode(back, faceTools, {
        selKind: 'face-block',
        selKey: fk,
        placement: cfg,
        text,
        defaultWidthPct: 80,
        defaultColor: defColor,
        onCommitPos: (nx, ny) =>
          mutateCover(actions, (c) => ({
            ...c,
            faceElements: { ...(c.faceElements ?? {}), [fk]: { ...c.faceElements![fk]!, xPct: nx, yPct: ny } },
          })),
        onLiveWidth: (nw) =>
          mutateCover(actions, (c) => ({
            ...c,
            faceElements: { ...(c.faceElements ?? {}), [fk]: { ...c.faceElements![fk]!, widthPct: nw } },
          }), false, false),
        onLiveFontSize: (nf) =>
          mutateCover(actions, (c) => ({
            ...c,
            faceElements: { ...(c.faceElements ?? {}), [fk]: { ...c.faceElements![fk]!, fontSize: nf } },
          }), false, false),
        onLiveRotate: (deg, commit) =>
          mutateCover(actions, (c) => ({
            ...c,
            faceElements: { ...(c.faceElements ?? {}), [fk]: { ...c.faceElements![fk]!, rotationDeg: deg } },
          }), commit, commit),
        onDblClickEdit: (val) =>
          mutateCover(actions, (c) =>
            fk === 'back-headline'
              ? { ...c, backHeadline: val }
              : fk === 'back-blurb'
                ? { ...c, backBlurb: val }
                : { ...c, authorBio: val },
          ),
      });
    };

    bindFaceTextBlock('back-headline', cover.backHeadline || project.title, cover.accentColor);
    bindFaceTextBlock('back-blurb', cover.backBlurb || 'Double-click to edit back cover blurb', cover.textColor);
    bindFaceTextBlock('author-bio', cover.authorBio || 'Double-click to add author bio', cover.textColor);
    return back;
  };

  const buildSpineFace = (): HTMLElement => {
    const spineW = Math.max(44, Math.round(spineInches * 64));
    const isWrapMulti = coverWrapMode === 'full-wrap' || coverWrapMode === 'dust-jacket';
    const spine = el('div', {
      className: `bv-cover-spine bv-cover-board-face${isWrapMulti && activeTargetFace() === 'spine' ? ' bv-cover-face-active' : ''}`,
      style: {
        width: `${spineW}px`,
        height: `${frontH}px`,
        color: cover.accentColor,
        fontFamily: fontCss,
        zIndex: activeTargetFace() === 'spine' ? '8' : '2',
      },
      on: {
        pointerdown: (e) => {
          const tgt = e.target as HTMLElement;
          if (tgt.closest('.bv-cover-drag-item') || tgt.closest('.qv-cover-handle') || tgt.closest('.qv-cover-pin')) return;
          activeEditFace = 'spine';
        },
      },
    });
    const backdropClip = el('div', { className: 'qv-face-backdrop-clip' });
    appendFaceBackdropLayers(backdropClip, 'spine');
    spine.appendChild(backdropClip);
    const faceTools = renderFaceLayers(spine, 'spine', backdropClip);
    const spCfg = cover.faceElements?.['spine-title'];
    if (spCfg && spCfg.visible !== false) {
      const spKey = 'face-block:spine-title';
      const isSelected = selectedLayerKeys.has(spKey) || (activeSelectionKind === 'face-block' && activeFaceElementKey === 'spine-title');
      const spineTxt = el('span', {
        className: `bv-cover-drag-item${isSelected ? ' is-selected' : ''}`,
        attrs: { 'data-layer-key': spKey },
        text: `${cover.spineTitle || project.title}  —  ${penName}`,
        style: {
          left: `${spCfg.xPct}%`,
          top: `${spCfg.yPct}%`,
          color: spCfg.color || cover.accentColor,
          fontSize: `${spCfg.fontSize}px`,
          opacity: String(spCfg.opacity ?? 1),
          writingMode: 'vertical-rl',
          textOrientation: 'mixed',
          whiteSpace: 'nowrap',
          maxWidth: 'none',
          zIndex: String(10 + (spCfg.zIndex ?? 10)),
        },
      });
      faceTools.bindCanvaBoardDrag(
        spineTxt,
        spKey,
        spCfg.locked,
        () => spCfg.rotationDeg ?? 0,
        () => [false, false],
        (additive) => {
          setSingleSelection(cover, 'face-block', 'spine-title', additive);
          activeInspectorTab = 'properties';
        },
        (nx, ny) =>
          mutateCover(actions, (c) => ({
            ...c,
            faceElements: { ...(c.faceElements ?? {}), 'spine-title': { ...c.faceElements!['spine-title']!, xPct: nx, yPct: ny } },
          })),
      );
      attachContextMenu(spineTxt, () => buildUniversalSelectionMenu('face-block', 'spine-title'));
      faceTools.artSurfaceEl.appendChild(spineTxt);
    }
    return spine;
  };

  const buildFlapFace = (side: 'front-flap' | 'back-flap'): HTMLElement => {
    const isWrapMulti = coverWrapMode === 'dust-jacket';
    const flap = el(
      'div',
      {
        className: `bv-cover-flap bv-cover-board-face${isWrapMulti && activeTargetFace() === side ? ' bv-cover-face-active' : ''}`,
        style: {
          position: 'relative',
          width: `${Math.round(frontW * 0.44)}px`,
          height: `${frontH}px`,
          color: cover.textColor,
          fontFamily: fontCss,
          zIndex: activeTargetFace() === side ? '8' : '2',
        },
        on: {
          pointerdown: (e) => {
            const tgt = e.target as HTMLElement;
            if (tgt.closest('.bv-cover-drag-item') || tgt.closest('.qv-cover-handle') || tgt.closest('.qv-cover-pin')) return;
            activeEditFace = side;
          },
        },
      },
      el('span', { className: 'bv-mono-tag', text: side === 'front-flap' ? 'FRONT FLAP' : 'BACK FLAP', style: { color: cover.accentColor, position: 'relative', zIndex: '3' } }),
    );
    const backdropClip = el('div', { className: 'qv-face-backdrop-clip' });
    appendFaceBackdropLayers(backdropClip, side);
    flap.appendChild(backdropClip);
    const faceTools = renderFaceLayers(flap, side, backdropClip);
    const cfg = cover.faceElements?.[side];
    if (cfg) {
      createPositionedTextNode(flap, faceTools, {
        selKind: 'face-block',
        selKey: side,
        placement: cfg,
        text: (side === 'front-flap' ? cover.frontFlapText : cover.backFlapText) || 'Double-click to edit flap copy',
        defaultWidthPct: 80,
        defaultColor: cover.textColor,
        onCommitPos: (nx, ny) =>
          mutateCover(actions, (c) => ({
            ...c,
            faceElements: { ...(c.faceElements ?? {}), [side]: { ...c.faceElements![side]!, xPct: nx, yPct: ny } },
          })),
        onDblClickEdit: (val) =>
          mutateCover(actions, (c) => (side === 'front-flap' ? { ...c, frontFlapText: val } : { ...c, backFlapText: val })),
      });
    }
    return flap;
  };

  const wrap = el('div', {
    className: 'bv-cover-wrap',
    style: {
      position: 'relative',
      transform: `translate(${Math.round(studioPanX)}px, ${Math.round(studioPanY)}px) scale(${studioZoom})`,
      transformOrigin: 'top center',
    },
  });
  wrapRef.el = wrap;
  wrap.style.setProperty('--qv-inv-zoom', String(Number((1 / Math.max(0.1, studioZoom)).toFixed(3))));

  if (cover.bgImageSpanWrap && cover.backgroundImageDataUrl && (coverWrapMode === 'full-wrap' || coverWrapMode === 'dust-jacket')) {
    const bd = resolveFaceBackdrop(cover, 'front');
    wrap.append(
      el('img', {
        className: 'bv-cover-bg-img',
        attrs: { src: cover.backgroundImageDataUrl, alt: 'Full wrap cover photo', draggable: 'false' },
        style: {
          position: 'absolute',
          inset: '0',
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          pointerEvents: 'none',
          filter: `brightness(${bd.brightnessPct}%) contrast(${bd.contrastPct}%) saturate(${bd.saturationPct}%) blur(${bd.blurPx}px)`,
        },
      }),
      el('div', {
        className: 'bv-cover-bg-dim',
        style: { position: 'absolute', inset: '0', background: bd.baseColor, opacity: String(bd.overlayOpacity), pointerEvents: 'none' },
      }),
    );
  }

  if (coverWrapMode === 'front') wrap.appendChild(buildFrontFace());
  else if (coverWrapMode === 'back') wrap.appendChild(buildBackFace());
  else if (coverWrapMode === 'spine') wrap.appendChild(buildSpineFace());
  else if (coverWrapMode === 'full-wrap') wrap.append(buildBackFace(), buildSpineFace(), buildFrontFace());
  else wrap.append(buildFlapFace('back-flap'), buildBackFace(), buildSpineFace(), buildFrontFace(), buildFlapFace('front-flap'));

  const syncZoomUiState = () => {
    wrap.style.transform = `translate(${Math.round(studioPanX)}px, ${Math.round(studioPanY)}px) scale(${studioZoom})`;
    wrap.style.setProperty('--qv-inv-zoom', String(Number((1 / Math.max(0.1, studioZoom)).toFixed(3))));
    const pctText = `${Math.round(studioZoom * 100)}%`;
    const readoutBtn = container.querySelector<HTMLButtonElement>('[data-cover-zoom-readout="1"]');
    if (readoutBtn) readoutBtn.textContent = pctText;
    const zoomSel = container.querySelector<HTMLSelectElement>('[data-cover-zoom-select="1"]');
    if (zoomSel) {
      const matched = COVER_ZOOM_PRESETS.find((p) => Math.abs(p - studioZoom) < 0.005);
      const customOpt = zoomSel.querySelector<HTMLOptionElement>('option[value="custom"]');
      if (matched !== undefined) {
        if (customOpt) customOpt.hidden = true;
        zoomSel.value = String(matched);
      } else {
        if (customOpt) {
          customOpt.textContent = pctText;
          customOpt.hidden = false;
        }
        zoomSel.value = 'custom';
      }
    }
    const statusZoom = stageWrap.querySelector('.qv-studio-status-strip .bv-mono-tag');
    if (statusZoom) statusZoom.textContent = `Trim ${trim.label} | Spine ${spineInches}" | Zoom ${pctText}`;
  };

  const applyStudioZoom = (nextZoom: number, anchorClientX?: number, anchorClientY?: number) => {
    const rect = stageScroll.getBoundingClientRect();
    const padTop = Number.parseFloat(getComputedStyle(stageScroll).paddingTop || '36') || 36;
    const ax = typeof anchorClientX === 'number' ? anchorClientX : rect.left + rect.width / 2;
    const ay = typeof anchorClientY === 'number' ? anchorClientY : rect.top + rect.height / 2;
    const result = computeCursorAnchoredZoom({
      currentZoom: studioZoom,
      nextZoom,
      panX: studioPanX,
      panY: studioPanY,
      anchorX: rect.width > 0 ? ax : undefined,
      anchorY: rect.height > 0 ? ay : undefined,
      originX: rect.left + rect.width / 2 - stageScroll.scrollLeft,
      originY: rect.top + padTop - stageScroll.scrollTop,
    });
    studioZoom = result.zoom;
    studioPanX = result.panX;
    studioPanY = result.panY;
    syncZoomUiState();
  };

  const fitCoverArtboard = () => {
    const faceUnits = coverWrapMode === 'full-wrap' ? 2.2 : coverWrapMode === 'dust-jacket' ? 3.1 : coverWrapMode === 'spine' ? 0.3 : 1;
    const boardW = wrap.offsetWidth > 40 ? wrap.offsetWidth : frontW * faceUnits;
    const boardH = wrap.offsetHeight > 40 ? wrap.offsetHeight : frontH;
    studioZoom = computeFitZoom(stageScroll.clientWidth || 640, stageScroll.clientHeight || 620, boardW, boardH);
    studioPanX = 0;
    studioPanY = 0;
    syncZoomUiState();
  };

  const fitCoverArtwork = () => {
    fitCoverArtboard();
  };

  const resetCoverView = () => {
    studioZoom = 1;
    studioPanX = 0;
    studioPanY = 0;
    syncZoomUiState();
  };

  zoomNavController = { applyZoom: applyStudioZoom, fitArtboard: fitCoverArtboard, fitArtwork: fitCoverArtwork, resetView: resetCoverView };

  if (activeCoverWheelHandler) window.removeEventListener('wheel', activeCoverWheelHandler);
  activeCoverWheelHandler = (e: WheelEvent) => {
    if (!document.body.contains(stageScroll)) {
      window.removeEventListener('wheel', activeCoverWheelHandler!);
      activeCoverWheelHandler = null;
      return;
    }
    const target = e.target as Node | null;
    if (!target || (!stageWrap.contains(target) && !container.contains(target))) return;
    const gesture = classifyCanvasWheelGesture({
      deltaX: e.deltaX,
      deltaY: e.deltaY,
      deltaMode: e.deltaMode,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      shiftKey: e.shiftKey,
    });
    if (gesture.kind === 'zoom') {
      e.preventDefault();
      applyStudioZoom(studioZoom * gesture.zoomFactor, e.clientX, e.clientY);
      return;
    }
    if (stageScroll.contains(target)) {
      e.preventDefault();
      studioPanX += gesture.panDeltaX;
      studioPanY += gesture.panDeltaY;
      syncZoomUiState();
    }
  };
  window.addEventListener('wheel', activeCoverWheelHandler, { passive: false });

  // Panning (Space+Drag or Middle-Mouse) and Canva-style Live Marquee Multi-Select Box
  let spaceHeld = false;
  let lastContextClientX: number | undefined;
  let lastContextClientY: number | undefined;
  stageScroll.addEventListener('contextmenu', (ev) => {
    lastContextClientX = ev.clientX;
    lastContextClientY = ev.clientY;
  });

  stageScroll.addEventListener('pointerdown', (e) => {
    if (e.button === 2) return;
    const target = e.target as HTMLElement;
    const isMiddlePan = e.button === 1;
    const isSpacePan = e.button === 0 && spaceHeld;
    const isHandTool = e.button === 0 && activeCanvasTool === 'hand';
    if (isMiddlePan || isSpacePan || isHandTool) {
      e.preventDefault();
      const sx = e.clientX;
      const sy = e.clientY;
      const origX = studioPanX;
      const origY = studioPanY;
      stageScroll.classList.add('is-panning');
      const cleanupPan = () => {
        stageScroll.classList.remove('is-panning');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', cleanupPan);
        window.removeEventListener('pointercancel', cleanupPan);
        window.removeEventListener('blur', cleanupPan);
      };
      const onMove = (mv: PointerEvent) => {
        studioPanX = origX + (mv.clientX - sx);
        studioPanY = origY + (mv.clientY - sy);
        syncZoomUiState();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', cleanupPan);
      window.addEventListener('pointercancel', cleanupPan);
      window.addEventListener('blur', cleanupPan);
      return;
    }

    if (e.button === 0 && activeCanvasTool === 'eyedropper') {
      e.preventDefault();
      e.stopPropagation();
      const hitEl = target.closest<HTMLElement>('[data-shape-id], [data-path-id], [data-text-id], [data-cover-el]');
      let sampled = cover.backgroundColor;
      if (hitEl?.dataset.shapeId) {
        const sh = shapeLayers.find((x) => x.id === hitEl.dataset.shapeId);
        if (sh) sampled = sh.fillColor && sh.fillColor !== 'transparent' ? sh.fillColor : sh.strokeColor || cover.accentColor;
      } else if (hitEl?.dataset.pathId) {
        const pl = pathLayers.find((x) => x.id === hitEl.dataset.pathId);
        if (pl) sampled = pl.fillColor && pl.fillColor !== 'transparent' ? pl.fillColor : pl.strokeColor || cover.accentColor;
      } else if (hitEl?.dataset.textId) {
        const tl = textLayers.find((x) => x.id === hitEl.dataset.textId);
        if (tl) sampled = tl.color || cover.textColor;
      } else if (hitEl?.dataset.coverEl) {
        const ce = cover.elements[hitEl.dataset.coverEl as CoverElementKey];
        if (ce?.color) sampled = ce.color;
      }
      if (selectedShapeLayer) {
        mutateCover(actions, (c) => ({
          ...c,
          shapeLayers: (c.shapeLayers ?? []).map((s) => (s.id === selectedShapeLayer.id ? { ...s, fillColor: sampled } : s)),
        }));
      } else if (selectedPathLayer) {
        mutateCover(actions, (c) => ({
          ...c,
          pathLayers: (c.pathLayers ?? []).map((p) => (p.id === selectedPathLayer.id ? { ...p, fillColor: sampled } : p)),
        }));
      } else if (selectedTextLayer) {
        mutateCover(actions, (c) => ({
          ...c,
          textLayers: (c.textLayers ?? []).map((t) => (t.id === selectedTextLayer.id ? { ...t, color: sampled } : t)),
        }));
      } else {
        drawFillColor = sampled;
        drawStrokeColor = sampled;
      }
      actions.notify(`Sampled color ${sampled}`);
      return;
    }

    if (
      e.button === 0 &&
      activeCanvasTool === 'select' &&
      !target.closest('.bv-cover-drag-item') &&
      !target.closest('.qv-cover-handle') &&
      !target.closest('.qv-inline-text-editor') &&
      !target.closest('.qv-cover-pin') &&
      !target.closest('.qv-overhang-hit-proxy')
    ) {
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const box = el('div', { className: 'qv-marquee-rect' });
      let started = false;
      const syncPreviewHits = (cx: number, cy: number, commitSelection: boolean, additive: boolean) => {
        const mL = Math.min(startX, cx);
        const mT = Math.min(startY, cy);
        const mR = Math.max(startX, cx);
        const mB = Math.max(startY, cy);
        if (commitSelection && !additive) selectedLayerKeys.clear();
        wrap.querySelectorAll<HTMLElement>('[data-layer-key]').forEach((itemEl) => {
          const r = itemEl.getBoundingClientRect();
          const hits = !(r.right < mL || r.left > mR || r.bottom < mT || r.top > mB);
          itemEl.classList.toggle('is-marquee-preview', hits);
          if (commitSelection && hits) {
            const lk = itemEl.dataset.layerKey!;
            selectedLayerKeys.add(lk);
            const [rawKind, rawId] = lk.split(':');
            if (rawKind === 'element') {
              activeSelectionKind = 'element';
              activeElementKey = rawId as CoverElementKey;
              activeFaceElementKey = '';
              activeLayerId = '';
            } else if (rawKind === 'face-block') {
              activeSelectionKind = 'face-block';
              activeFaceElementKey = rawId as CoverFaceBlockKey;
              activeLayerId = '';
            } else if (rawKind === 'barcode') {
              activeSelectionKind = 'barcode';
              activeLayerId = 'main';
              activeFaceElementKey = '';
            } else if (rawKind === 'shape' || rawKind === 'graphic' || rawKind === 'text' || rawKind === 'path') {
              activeSelectionKind = rawKind;
              activeLayerId = rawId;
              activeFaceElementKey = '';
            }
          }
        });
      };

      const onMove = (mv: PointerEvent) => {
        if (!started && Math.hypot(mv.clientX - startX, mv.clientY - startY) < 4) return;
        if (!started) {
          started = true;
          document.body.appendChild(box);
        }
        const left = Math.min(startX, mv.clientX);
        const top = Math.min(startY, mv.clientY);
        box.style.left = `${left}px`;
        box.style.top = `${top}px`;
        box.style.width = `${Math.abs(mv.clientX - startX)}px`;
        box.style.height = `${Math.abs(mv.clientY - startY)}px`;
        syncPreviewHits(mv.clientX, mv.clientY, false, mv.shiftKey);
      };

      const finishMarquee = (up?: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('blur', onCancel);
        if (started && up) {
          box.remove();
          if (!up.shiftKey) {
            activeSelectionKind = 'none';
            activeLayerId = '';
            activeFaceElementKey = '';
          }
          syncPreviewHits(up.clientX, up.clientY, true, up.shiftKey);
          renderCoverStudio(container, actions);
        } else {
          box.remove();
          wrap.querySelectorAll('.is-marquee-preview').forEach((n) => n.classList.remove('is-marquee-preview'));
          if (hasSelection) {
            clearCoverSelection();
            renderCoverStudio(container, actions);
          }
        }
      };
      const onUp = (up: PointerEvent) => finishMarquee(up);
      const onCancel = () => finishMarquee();
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('blur', onCancel);
    }
  });

  // --- Icon-Only Selection Tools Bar (Disabled unless an element is selected!) ---
  const selIconBtn = (ic: IconName, label: string, tip: string, onClick: () => void, enabled = hasSelection) =>
    el(
      'button',
      {
        className: 'bv-btn bv-btn-icon qv-sel-icon-btn',
        attrs: { type: 'button', 'aria-label': label, disabled: enabled ? undefined : true },
        tooltip: { title: label, short: tip },
        on: { click: onClick },
      },
      icon(ic, 14),
    );

  const canDuplicate =
    hasSelection &&
    selectedKeysList.some((k) => k.startsWith('shape:') || k.startsWith('graphic:') || k.startsWith('text:') || k.startsWith('path:'));
  const canFlip =
    hasSelection && selectedKeysList.some((k) => k.startsWith('shape:') || k.startsWith('graphic:') || k.startsWith('path:'));
  const canGroup =
    selectedKeysList.filter((k) => k.startsWith('shape:') || k.startsWith('graphic:') || k.startsWith('text:') || k.startsWith('path:')).length >= 2;
  const canConvertToPath = selectedKeysList.some((k) => k.startsWith('shape:'));
  const canPathfinderTop =
    selectedKeysList.filter((k) => k.startsWith('shape:') || k.startsWith('path:')).length >= 2;

  const contextualStrip = el(
    'div',
    { className: 'qv-contextual-strip' },
    el('span', {
      className: 'bv-mono-tag',
      text: hasSelection ? (selectedKeysList.length > 1 ? `${selectedKeysList.length} Selected` : 'Selection') : 'No Selection',
    }),
    selIconBtn('copy-layer', 'Duplicate', 'Duplicate selected layer (Ctrl+D)', duplicateSelectedLayers, canDuplicate),
    selIconBtn('pen-tool', 'Convert to Editable Path', 'Convert selected shape into Bézier anchor points', convertSelectedShapesToPaths, canConvertToPath),
    selIconBtn('path-unite', 'Pathfinder Unite', 'Merge selected shapes/paths into one union contour', () => runPathfinderOnSelection('unite'), canPathfinderTop),
    selIconBtn('path-subtract', 'Pathfinder Minus Front', 'Cut upper shapes out of bottom shape', () => runPathfinderOnSelection('subtract'), canPathfinderTop),
    selIconBtn('path-intersect', 'Pathfinder Intersect', 'Keep only overlapping region of selected shapes', () => runPathfinderOnSelection('intersect'), canPathfinderTop),
    selIconBtn('path-exclude', 'Pathfinder Exclude', 'Exclude overlapping interior (XOR compound path)', () => runPathfinderOnSelection('exclude'), canPathfinderTop),
    selIconBtn('align-left', 'Align Left', 'Align selection left', () => applyAlignToSelected('left')),
    selIconBtn('align-center', 'Center Horizontally', 'Center selection horizontally', () => applyAlignToSelected('center-x')),
    selIconBtn('align-right', 'Align Right', 'Align selection right', () => applyAlignToSelected('right')),
    selIconBtn('align-top', 'Align Top', 'Align selection top', () => applyAlignToSelected('top')),
    selIconBtn('align-middle', 'Middle Vertically', 'Center selection vertically', () => applyAlignToSelected('middle-y')),
    selIconBtn('align-bottom', 'Align Bottom', 'Align selection bottom', () => applyAlignToSelected('bottom')),
    selIconBtn('distribute-v', 'Tidy Stack', 'Distribute selected layers evenly vertically', () => applyAlignToSelected('tidy'), selectedKeysList.length >= 2),
    selIconBtn('flip-h', 'Flip Horizontal', 'Mirror graphic, shape, or path horizontally', () => flipSelected('h'), canFlip),
    selIconBtn('flip-v', 'Flip Vertical', 'Mirror graphic, shape, or path vertically', () => flipSelected('v'), canFlip),
    selIconBtn('bring-to-front', 'Bring to Front', 'Move selection above all layers', () => bumpAnyZ(selectedKeysList, 'front')),
    selIconBtn('bring-front', 'Bring Forward', 'Move selection forward one step (])', () => bumpAnyZ(selectedKeysList, 'forward')),
    selIconBtn('send-back', 'Send Backward', 'Send selection backward one step ([)', () => bumpAnyZ(selectedKeysList, 'backward')),
    selIconBtn('send-to-back', 'Send to Back', 'Send selection behind all layers', () => bumpAnyZ(selectedKeysList, 'back')),
    selIconBtn('group', 'Group Layers', 'Group selected layers (Ctrl+G)', () => groupSelectedLayers(false), canGroup),
    selIconBtn('ungroup', 'Ungroup Layers', 'Ungroup selected layers (Ctrl+Shift+G)', () => groupSelectedLayers(true), hasSelection),
    selIconBtn('lock', 'Lock / Unlock', 'Toggle position lock on selected element', toggleLockOnSelected),
    selIconBtn('trash', 'Delete / Hide', 'Remove custom layer or hide core field (Delete)', deleteSelectedLayers),
  );

  // Keyboard shortcuts
  if (activeCoverKeyHandler) window.removeEventListener('keydown', activeCoverKeyHandler);
  if (activeCoverKeyUpHandler) window.removeEventListener('keyup', activeCoverKeyUpHandler);
  activeCoverKeyUpHandler = (e: KeyboardEvent) => {
    if (e.code === 'Space') spaceHeld = false;
  };
  activeCoverKeyHandler = (e: KeyboardEvent) => {
    if (!document.body.contains(stageScroll)) {
      if (activeCoverKeyHandler) window.removeEventListener('keydown', activeCoverKeyHandler);
      if (activeCoverKeyUpHandler) window.removeEventListener('keyup', activeCoverKeyUpHandler);
      activeCoverKeyHandler = null;
      activeCoverKeyUpHandler = null;
      return;
    }
    const ae = document.activeElement as HTMLElement | null;
    if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT' || ae.isContentEditable)) return;
    if (e.code === 'Space') {
      spaceHeld = true;
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    const low = e.key.toLowerCase();
    if (!mod && !e.altKey) {
      const toolKeyMap: Record<string, StudioCanvasTool> = {
        v: 'select',
        a: 'direct',
        p: 'pen',
        c: 'curvature',
        n: 'pencil',
        '\\': 'line',
        m: 'rect-draw',
        l: 'ellipse-draw',
        y: 'poly-draw',
        k: 'scissors',
        i: 'eyedropper',
        h: 'hand',
      };
      if (toolKeyMap[low]) {
        e.preventDefault();
        setActiveCanvasTool(toolKeyMap[low]);
        return;
      }
      if (e.key === 'Enter' && (activeCanvasTool === 'pen' || activeCanvasTool === 'curvature') && pendingPenPoints.length >= 2) {
        e.preventDefault();
        const face = activeTargetFace();
        const pts =
          activeCanvasTool === 'curvature'
            ? autoSmoothCatmullRom(pendingPenPoints, drawClosedPath, 0.28)
            : pendingPenPoints.map((p) => ({ ...p }));
        const created = createPathLayer(face, pts, {
          name: `Vector Path ${pathLayers.length + 1}`,
          closed: drawClosedPath,
          strokeColor: drawStrokeColor,
          strokeWidth: drawStrokeWidth,
          fillColor: drawClosedPath ? (drawFillColor === 'transparent' ? cover.accentColor : drawFillColor) : 'transparent',
          blendMode: drawBlendMode,
        });
        created.strokeDash = drawStrokeDash;
        pendingPenPoints = [];
        setSingleSelection(cover, 'path', created.id, false);
        mutateCover(actions, (c) => ({ ...c, pathLayers: [...(c.pathLayers ?? []), created] }));
        return;
      }
    }

    if (mod && (e.key === '=' || e.key === '+' || e.code === 'Equal')) {
      e.preventDefault();
      applyStudioZoom(studioZoom * 1.15);
    } else if (mod && (e.key === '-' || e.key === '_' || e.code === 'Minus')) {
      e.preventDefault();
      applyStudioZoom(studioZoom / 1.15);
    } else if (mod && e.key === '0') {
      e.preventDefault();
      resetCoverView();
    } else if (mod && low === 'd') {
      e.preventDefault();
      duplicateSelectedLayers();
    } else if (mod && low === 'c') {
      e.preventDefault();
      copySelectedLayers();
    } else if (mod && low === 'x') {
      e.preventDefault();
      copySelectedLayers();
      deleteSelectedLayers();
    } else if (mod && low === 'v') {
      e.preventDefault();
      pasteCopiedLayers();
    } else if (mod && low === 'g') {
      e.preventDefault();
      groupSelectedLayers(e.shiftKey);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && activeCanvasTool === 'direct' && selectedPathLayer && activePathNodeIndex !== null && selectedPathLayer.points.length >= 3) {
      e.preventDefault();
      const dropIdx = activePathNodeIndex;
      activePathNodeIndex = null;
      mutateCover(actions, (c) => ({
        ...c,
        pathLayers: (c.pathLayers ?? []).map((p) =>
          p.id === selectedPathLayer.id ? { ...p, points: p.points.filter((_, idx) => idx !== dropIdx) } : p,
        ),
      }));
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && hasSelection) {
      e.preventDefault();
      deleteSelectedLayers();
    } else if (e.key === ']' && hasSelection) {
      e.preventDefault();
      bumpAnyZ(selectedKeysList, mod ? 'front' : 'forward');
    } else if (e.key === '[' && hasSelection) {
      e.preventDefault();
      bumpAnyZ(selectedKeysList, mod ? 'back' : 'backward');
    } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) && hasSelection) {
      e.preventDefault();
      const step = e.shiftKey ? 2 : 0.4;
      nudgeSelectedLayers(
        e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0,
        e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0,
      );
    } else if (e.key === 'Escape') {
      if (pendingPenPoints.length > 0) {
        pendingPenPoints = [];
        renderCoverStudio(container, actions);
      } else if (activeCanvasTool !== 'select') {
        setActiveCanvasTool('select');
      } else if (hasSelection) {
        clearCoverSelection();
        renderCoverStudio(container, actions);
      }
    }
  };
  window.addEventListener('keydown', activeCoverKeyHandler);
  window.addEventListener('keyup', activeCoverKeyUpHandler);

  attachContextMenu(stageScroll, () => [
    {
      heading: 'View & Navigation',
      items: [
        { label: 'Zoom In', icon: 'zoom-in', onSelect: () => applyStudioZoom(studioZoom * 1.25, lastContextClientX, lastContextClientY) },
        { label: 'Zoom Out', icon: 'zoom-out', onSelect: () => applyStudioZoom(studioZoom / 1.25, lastContextClientX, lastContextClientY) },
        { label: 'Fit Artboard to Window', onSelect: () => fitCoverArtboard() },
        { label: 'Actual Size (100%)', onSelect: () => resetCoverView() },
      ],
    },
    {
      heading: 'Cover Canvas',
      items: [
        { label: clipToBoard ? 'Show Full Pasteboard Bleed' : 'Clip Artwork to Cover Trim', icon: 'trim-clip', checked: clipToBoard, onSelect: () => mutateCover(actions, (c) => ({ ...c, clipToBoard: !clipToBoard }), true, false) },
        { label: showGridOverlay ? 'Hide Grid Overlay' : 'Show Grid Overlay', icon: 'grid-snap', checked: showGridOverlay, onSelect: () => mutateCover(actions, (c) => ({ ...c, showGrid: !showGridOverlay }), true, false) },
        { label: snapGridEnabled ? 'Disable Magnetic Snap' : 'Enable Magnetic Snap', icon: 'magnet', checked: snapGridEnabled, onSelect: () => mutateCover(actions, (c) => ({ ...c, snapToGrid: !snapGridEnabled }), true, false) },
        { label: showBleedGuides ? 'Hide Safe Trim Guides' : 'Show Safe Trim Guides', icon: 'guides', checked: showBleedGuides, onSelect: () => mutateCover(actions, (c) => ({ ...c, showGuides: !showBleedGuides }), true, false) },
      ],
    },
  ]);

  const dockTool = (t: StudioCanvasTool, ic: IconName, title: string, desc: string) =>
    el(
      'button',
      {
        className: `qv-vector-tool-btn${activeCanvasTool === t ? ' is-active' : ''}`,
        attrs: { type: 'button', 'aria-label': title },
        tooltip: { title, short: desc, placement: 'right' },
        on: { click: () => setActiveCanvasTool(t) },
      },
      icon(ic, 15),
    );

  const vectorDock = el(
    'div',
    { className: 'qv-vector-tool-dock', attrs: { role: 'toolbar', 'aria-label': 'Illustrator Vector Tools' } },
    dockTool('select', 'cursor', 'Select & Transform (V)', 'Move, resize, rotate, or marquee-select objects anywhere on the cover and bleed.'),
    dockTool('direct', 'direct-select', 'Direct Node Editor (A)', 'Drag Bézier anchor points and handles, click a segment to add nodes, or convert a shape.'),
    dockTool('pen', 'pen-tool', 'Pen Tool (P)', 'Click corner vertices or drag out symmetric Bézier handles; Enter finishes open path.'),
    dockTool('curvature', 'curvature-tool', 'Curvature Pen (C)', 'Click to lay down automatic smooth spline curves (Alt+Click places corner vertex).'),
    dockTool('pencil', 'pencil-tool', 'Smooth Pencil (N)', 'Sketch freehand curves anywhere on the board and bleed with automatic Bézier fitting.'),
    dockTool('line', 'line-tool', 'Line Segment (\\)', 'Drag straight lines with optional caps, arrowheads, and dash patterns.'),
    dockTool('rect-draw', 'frame-box', 'Rectangle Shape (M)', 'Drag out a rectangle (Shift constrains square) directly on canvas.'),
    dockTool('ellipse-draw', 'shapes', 'Ellipse Shape (L)', 'Drag out an ellipse or circle (Shift constrains circle) directly on canvas.'),
    dockTool('poly-draw', 'ornament', 'Star & Polygon (Y)', 'Drag out a radial star across the cover or pasteboard.'),
    dockTool('scissors', 'scissors', 'Scissors Split (K)', 'Click a path anchor or segment edge to cut open or split paths.'),
    dockTool('eyedropper', 'eyedropper', 'Eyedropper (I)', 'Sample any layer fill or ink color from the cover.'),
    dockTool('hand', 'hand', 'Hand Pan (H)', 'Drag the pasteboard viewport freely.'),
  );

  stageWrap.dataset.canvasTool = activeCanvasTool;
  stageScroll.appendChild(wrap);
  const bottomStatusStrip = el(
    'div',
    { className: 'qv-studio-status-strip' },
    el('span', { className: 'bv-mono-tag', text: `Trim ${trim.label} | Spine ${spineInches}" | Zoom ${Math.round(studioZoom * 100)}% | ${clipToBoard ? 'Trim Clipped' : 'Pasteboard Bleed'}` }),
    el('span', { className: 'bv-mono-tag', text: activeCanvasTool === 'pen' || activeCanvasTool === 'curvature' ? 'Pen: Click or drag handles, Enter to commit, Esc to clear' : 'Drag layers freely past cover borders | Space+Drag pan | V/A/P/C/N tools' }),
  );
  stageWrap.append(contextualStrip, vectorDock, stageScroll, bottomStatusStrip);

  // --- Right Panel: Unified Properties + Draggable Layers for ALL Elements ---
  const rightDock = el('aside', { className: 'qv-studio-right' });
  const totalLayerCount =
    5 + textLayers.length + shapeLayers.length + graphicLayers.length + pathLayers.length + 4;
  const rightTabs = el(
    'div',
    { className: 'qv-studio-right-tabs' },
    el('button', {
      className: `bv-fmt-btn${activeInspectorTab === 'properties' ? ' is-active' : ''}`,
      text: 'Properties',
      attrs: { type: 'button' },
      on: {
        click: () => {
          activeInspectorTab = 'properties';
          renderCoverStudio(container, actions);
        },
      },
    }),
    el('button', {
      className: `bv-fmt-btn${activeInspectorTab === 'layers' ? ' is-active' : ''}`,
      text: `Layers (${totalLayerCount})`,
      attrs: { type: 'button' },
      on: {
        click: () => {
          activeInspectorTab = 'layers';
          renderCoverStudio(container, actions);
        },
      },
    }),
  );

  const rightBody = el('div', { className: 'qv-studio-right-body' });

  if (activeInspectorTab === 'layers') {
    type UnifiedLayerItem = {
      key: string;
      kind: Exclude<SelectionKind, 'none'>;
      id: string;
      label: string;
      badge: string;
      face: CoverFaceId;
      zIndex: number;
      visible: boolean;
      locked: boolean;
      removable: boolean;
    };

    const allStack: UnifiedLayerItem[] = [
      ...graphicLayers.map((g) => ({
        key: `graphic:${g.id}`,
        kind: 'graphic' as const,
        id: g.id,
        label: g.name,
        badge: `${g.kind.toUpperCase()} (${g.face})`,
        face: g.face,
        zIndex: g.zIndex ?? 20,
        visible: g.visible !== false,
        locked: Boolean(g.locked),
        removable: true,
      })),
      ...textLayers.map((tl) => ({
        key: `text:${tl.id}`,
        kind: 'text' as const,
        id: tl.id,
        label: tl.text.slice(0, 28) || 'Text Box',
        badge: `TEXT (${tl.face})`,
        face: tl.face,
        zIndex: tl.zIndex ?? 20,
        visible: tl.visible !== false,
        locked: Boolean(tl.locked),
        removable: true,
      })),
      ...pathLayers.map((pl) => ({
        key: `path:${pl.id}`,
        kind: 'path' as const,
        id: pl.id,
        label: pl.name,
        badge: `PATH (${pl.face})`,
        face: pl.face,
        zIndex: pl.zIndex ?? 20,
        visible: pl.visible !== false,
        locked: Boolean(pl.locked),
        removable: true,
      })),
      ...shapeLayers.map((sh) => ({
        key: `shape:${sh.id}`,
        kind: 'shape' as const,
        id: sh.id,
        label: sh.name,
        badge: `SHAPE (${sh.face})`,
        face: sh.face,
        zIndex: sh.zIndex ?? 20,
        visible: sh.visible !== false,
        locked: Boolean(sh.locked),
        removable: true,
      })),
      ...(['edition', 'title', 'subtitle', 'author', 'signature'] as CoverElementKey[]).map((key, idx) => ({
        key: `element:${key}`,
        kind: 'element' as const,
        id: key,
        label: key.charAt(0).toUpperCase() + key.slice(1),
        badge: 'FRONT FIELD',
        face: 'front' as CoverFaceId,
        zIndex: cover.elements[key].zIndex ?? 10 + idx,
        visible: cover.elements[key].visible,
        locked: Boolean(cover.elements[key].locked),
        removable: false,
      })),
      ...([
        { fk: 'back-headline' as CoverFaceBlockKey, label: 'Back Headline', face: 'back' as CoverFaceId },
        { fk: 'back-blurb' as CoverFaceBlockKey, label: 'Back Blurb', face: 'back' as CoverFaceId },
        { fk: 'author-bio' as CoverFaceBlockKey, label: 'Author Bio', face: 'back' as CoverFaceId },
        { fk: 'spine-title' as CoverFaceBlockKey, label: 'Spine Title', face: 'spine' as CoverFaceId },
        ...(coverWrapMode === 'dust-jacket'
          ? [
              { fk: 'front-flap' as CoverFaceBlockKey, label: 'Front Flap Copy', face: 'front-flap' as CoverFaceId },
              { fk: 'back-flap' as CoverFaceBlockKey, label: 'Back Flap Copy', face: 'back-flap' as CoverFaceId },
            ]
          : []),
      ]).map((b, idx) => {
        const cfg = cover.faceElements?.[b.fk];
        return {
          key: `face-block:${b.fk}`,
          kind: 'face-block' as const,
          id: b.fk,
          label: b.label,
          badge: b.face.toUpperCase(),
          face: b.face,
          zIndex: cfg?.zIndex ?? 10 + idx,
          visible: cfg?.visible !== false,
          locked: Boolean(cfg?.locked),
          removable: false,
        };
      }),
      ...(cover.barcode
        ? [
            {
              key: 'barcode:main',
              kind: 'barcode' as const,
              id: 'main',
              label: `Scanner (${cover.barcode.kind.toUpperCase()})`,
              badge: cover.barcode.face.toUpperCase(),
              face: cover.barcode.face,
              zIndex: cover.barcode.zIndex ?? 15,
              visible: cover.barcode.visible && cover.showBarcodeBox !== false,
              locked: Boolean(cover.barcode.locked),
              removable: false,
            },
          ]
        : []),
    ].sort((a, b) => b.zIndex - a.zIndex);

    let draggedStackKey: string | null = null;

    const applyUnifiedZOrder = (orderedTopToBottom: UnifiedLayerItem[]) => {
      const zByKey = new Map<string, number>();
      const total = orderedTopToBottom.length;
      orderedTopToBottom.forEach((item, idx) => {
        zByKey.set(item.key, total - idx);
      });
      mutateCover(actions, (c) => {
        const nextElements = { ...c.elements };
        for (const k of ['edition', 'title', 'subtitle', 'author', 'signature'] as CoverElementKey[]) {
          const z = zByKey.get(`element:${k}`);
          if (z !== undefined) nextElements[k] = { ...nextElements[k], zIndex: z };
        }
        const nextFaces = { ...(c.faceElements ?? {}) };
        for (const fk of Object.keys(nextFaces) as CoverFaceBlockKey[]) {
          const z = zByKey.get(`face-block:${fk}`);
          if (z !== undefined && nextFaces[fk]) nextFaces[fk] = { ...nextFaces[fk]!, zIndex: z };
        }
        return {
          ...c,
          elements: nextElements,
          faceElements: nextFaces,
          barcode: c.barcode && zByKey.has('barcode:main') ? { ...c.barcode, zIndex: zByKey.get('barcode:main') } : c.barcode,
          graphicLayers: (c.graphicLayers ?? []).map((g) => (zByKey.has(`graphic:${g.id}`) ? { ...g, zIndex: zByKey.get(`graphic:${g.id}`) } : g)),
          textLayers: (c.textLayers ?? []).map((t) => (zByKey.has(`text:${t.id}`) ? { ...t, zIndex: zByKey.get(`text:${t.id}`) } : t)),
          pathLayers: (c.pathLayers ?? []).map((p) => (zByKey.has(`path:${p.id}`) ? { ...p, zIndex: zByKey.get(`path:${p.id}`) } : p)),
          shapeLayers: (c.shapeLayers ?? []).map((s) => (zByKey.has(`shape:${s.id}`) ? { ...s, zIndex: zByKey.get(`shape:${s.id}`) } : s)),
        };
      });
    };

    const toggleUnifiedVis = (item: UnifiedLayerItem) => {
      mutateCover(actions, (c) => {
        if (item.kind === 'element') {
          const k = item.id as CoverElementKey;
          return { ...c, elements: { ...c.elements, [k]: { ...c.elements[k], visible: !item.visible } } };
        }
        if (item.kind === 'face-block') {
          const fk = item.id as CoverFaceBlockKey;
          return { ...c, faceElements: { ...(c.faceElements ?? {}), [fk]: { ...c.faceElements![fk]!, visible: !item.visible } } };
        }
        if (item.kind === 'barcode') {
          return { ...c, showBarcodeBox: !item.visible, barcode: { ...(c.barcode ?? defaultCoverBarcode(project)), visible: !item.visible } };
        }
        if (item.kind === 'graphic') return { ...c, graphicLayers: (c.graphicLayers ?? []).map((x) => (x.id === item.id ? { ...x, visible: !item.visible } : x)) };
        if (item.kind === 'text') return { ...c, textLayers: (c.textLayers ?? []).map((x) => (x.id === item.id ? { ...x, visible: !item.visible } : x)) };
        if (item.kind === 'path') return { ...c, pathLayers: (c.pathLayers ?? []).map((x) => (x.id === item.id ? { ...x, visible: !item.visible } : x)) };
        return { ...c, shapeLayers: (c.shapeLayers ?? []).map((x) => (x.id === item.id ? { ...x, visible: !item.visible } : x)) };
      });
    };

    const toggleUnifiedLock = (item: UnifiedLayerItem) => {
      mutateCover(actions, (c) => {
        if (item.kind === 'element') {
          const k = item.id as CoverElementKey;
          return { ...c, elements: { ...c.elements, [k]: { ...c.elements[k], locked: !item.locked } } };
        }
        if (item.kind === 'face-block') {
          const fk = item.id as CoverFaceBlockKey;
          return { ...c, faceElements: { ...(c.faceElements ?? {}), [fk]: { ...c.faceElements![fk]!, locked: !item.locked } } };
        }
        if (item.kind === 'barcode') {
          return { ...c, barcode: { ...(c.barcode ?? defaultCoverBarcode(project)), locked: !item.locked } };
        }
        if (item.kind === 'graphic') return { ...c, graphicLayers: (c.graphicLayers ?? []).map((x) => (x.id === item.id ? { ...x, locked: !item.locked } : x)) };
        if (item.kind === 'text') return { ...c, textLayers: (c.textLayers ?? []).map((x) => (x.id === item.id ? { ...x, locked: !item.locked } : x)) };
        if (item.kind === 'path') return { ...c, pathLayers: (c.pathLayers ?? []).map((x) => (x.id === item.id ? { ...x, locked: !item.locked } : x)) };
        return { ...c, shapeLayers: (c.shapeLayers ?? []).map((x) => (x.id === item.id ? { ...x, locked: !item.locked } : x)) };
      });
    };

    rightBody.appendChild(el('span', { className: 'bv-label', text: 'Drag any row up/down to reorder stacking across all cover elements' }));

    for (const item of allStack) {
      const selected = selectedLayerKeys.has(item.key);
      const row = el(
        'div',
        {
          className: `qv-layer-row${selected ? ' is-active' : ''}`,
          attrs: { draggable: 'true' },
          on: {
            click: () => {
              setSingleSelection(cover, item.kind, item.id, false);
              renderCoverStudio(container, actions);
            },
            dragstart: (e) => {
              draggedStackKey = item.key;
              if (e.dataTransfer) {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', item.key);
              }
            },
            dragover: (e) => {
              if (!draggedStackKey || draggedStackKey === item.key) return;
              e.preventDefault();
              const rect = row.getBoundingClientRect();
              const topHalf = e.clientY < rect.top + rect.height / 2;
              row.classList.toggle('is-drag-over-top', topHalf);
              row.classList.toggle('is-drag-over-bottom', !topHalf);
            },
            dragleave: () => {
              row.classList.remove('is-drag-over-top', 'is-drag-over-bottom');
            },
            drop: (e) => {
              e.preventDefault();
              const rect = row.getBoundingClientRect();
              const insertAbove = e.clientY < rect.top + rect.height / 2;
              row.classList.remove('is-drag-over-top', 'is-drag-over-bottom');
              const srcKey = draggedStackKey || e.dataTransfer?.getData('text/plain') || '';
              draggedStackKey = null;
              if (!srcKey || srcKey === item.key) return;
              const nextOrder = [...allStack];
              const fromIdx = nextOrder.findIndex((x) => x.key === srcKey);
              if (fromIdx === -1) return;
              const [moved] = nextOrder.splice(fromIdx, 1);
              let targetIdx = nextOrder.findIndex((x) => x.key === item.key);
              if (targetIdx === -1) return;
              if (!insertAbove) targetIdx += 1;
              nextOrder.splice(targetIdx, 0, moved);
              applyUnifiedZOrder(nextOrder);
            },
            dragend: () => {
              draggedStackKey = null;
              row.classList.remove('is-drag-over-top', 'is-drag-over-bottom');
            },
          },
        },
        el('span', { className: 'qv-layer-grip', text: '⋮⋮' }),
        el(
          'div',
          { style: { minWidth: '0', flex: '1' } },
          el('div', { text: item.label, style: { fontWeight: '600', fontSize: '12px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }),
          el('span', { className: 'bv-mono-tag', text: item.badge }),
        ),
        el(
          'div',
          { style: { display: 'flex', gap: '3px', alignItems: 'center' } },
          el('button', {
            className: 'bv-icon-tiny',
            attrs: { type: 'button', 'aria-label': item.visible ? 'Hide layer' : 'Show layer' },
            on: { click: (e) => { e.stopPropagation(); toggleUnifiedVis(item); } },
          }, icon(item.visible ? 'eye' : 'eye-off', 13)),
          el('button', {
            className: 'bv-icon-tiny',
            attrs: { type: 'button', 'aria-label': item.locked ? 'Unlock layer' : 'Lock layer' },
            on: { click: (e) => { e.stopPropagation(); toggleUnifiedLock(item); } },
          }, icon(item.locked ? 'lock' : 'unlock', 13)),
          ...(item.removable
            ? [
                el('button', {
                  className: 'bv-icon-tiny',
                  attrs: { type: 'button', 'aria-label': 'Delete layer' },
                  on: {
                    click: (e) => {
                      e.stopPropagation();
                      selectedLayerKeys.clear();
                      selectedLayerKeys.add(item.key);
                      deleteSelectedLayers();
                    },
                  },
                }, icon('trash', 13)),
              ]
            : []),
        ),
      );
      rightBody.appendChild(row);
    }
  } else {
    // --- Detailed Properties Inspector ---
    const geomRow = (x: number, y: number, w: number | undefined, rot: number | undefined, onPatch: (p: { xPct?: number; yPct?: number; widthPct?: number; rotationDeg?: number }) => void) =>
      el(
        'div',
        { className: 'bv-field' },
        el('label', { className: 'bv-label', text: 'Position, Width & Angle' }),
        el(
          'div',
          { style: { display: 'grid', gridTemplateColumns: w !== undefined ? 'repeat(4, 1fr)' : 'repeat(3, 1fr)', gap: '4px' } },
          el('input', {
            className: 'bv-input',
            attrs: { type: 'number', step: 1, min: -150, max: 250, value: String(Math.round(x)), 'aria-label': 'X Percent' },
            tooltip: { title: 'X %', short: 'Horizontal center coordinate (%).' },
            on: { change: (e) => onPatch({ xPct: clamp(Number((e.target as HTMLInputElement).value), -150, 250) }) },
          }),
          el('input', {
            className: 'bv-input',
            attrs: { type: 'number', step: 1, min: -150, max: 250, value: String(Math.round(y)), 'aria-label': 'Y Percent' },
            tooltip: { title: 'Y %', short: 'Vertical center coordinate (%).' },
            on: { change: (e) => onPatch({ yPct: clamp(Number((e.target as HTMLInputElement).value), -150, 250) }) },
          }),
          ...(w !== undefined
            ? [
                el('input', {
                  className: 'bv-input',
                  attrs: { type: 'number', step: 1, min: 1, max: 260, value: String(Math.round(w)), 'aria-label': 'Width Percent' },
                  tooltip: { title: 'Width %', short: 'Box width relative to face.' },
                  on: { change: (e) => onPatch({ widthPct: clamp(Number((e.target as HTMLInputElement).value), 1, 260) }) },
                }),
              ]
            : []),
          el('input', {
            className: 'bv-input',
            attrs: { type: 'number', step: 5, min: -180, max: 180, value: String(Math.round(rot ?? 0)), 'aria-label': 'Rotation Degrees' },
            tooltip: { title: 'Angle (°)', short: 'Rotation angle in degrees.' },
            on: { change: (e) => onPatch({ rotationDeg: clamp(Number((e.target as HTMLInputElement).value), -180, 180) }) },
          }),
        ),
      );

    if (activeSelectionKind === 'barcode' && cover.barcode) {
      const bc = cover.barcode;
      let latestBc = bc;
      const syncLiveBarcodePreview = (nextBc: CoverBarcodeConfig) => {
        const liveUrl = encodeSvgStringToDataUrl(buildScannerCodeSvgMarkup(nextBc));
        container.querySelectorAll<HTMLImageElement>('.qv-cover-barcode-node img').forEach((imgEl) => {
          imgEl.src = liveUrl;
        });
      };
      const bcPatch = (patch: Partial<CoverBarcodeConfig>, rerender = true, pushUndo = true) => {
        latestBc = { ...latestBc, ...patch };
        if (!rerender) syncLiveBarcodePreview(latestBc);
        mutateCover(actions, (c) => ({ ...c, showBarcodeBox: patch.visible ?? latestBc.visible, barcode: { ...(c.barcode ?? latestBc), ...patch } }), rerender, pushUndo);
      };

      const kindSel = el(
        'select',
        { className: 'bv-input', on: { change: () => bcPatch({ kind: kindSel.value as CoverBarcodeKind }) } },
        el('option', { text: 'ISBN-13 Barcode', attrs: { value: 'isbn-13', selected: bc.kind === 'isbn-13' } }),
        el('option', { text: 'ISBN-13 + 5-Digit Price', attrs: { value: 'isbn-13-price', selected: bc.kind === 'isbn-13-price' } }),
        el('option', { text: 'Code-128 Symbology', attrs: { value: 'code-128', selected: bc.kind === 'code-128' } }),
        el('option', { text: 'QR Matrix Code', attrs: { value: 'qr-code', selected: bc.kind === 'qr-code' } }),
      );
      const faceSel = el(
        'select',
        { className: 'bv-input', on: { change: () => bcPatch({ face: faceSel.value as CoverFaceId }) } },
        el('option', { text: 'Back Cover', attrs: { value: 'back', selected: bc.face === 'back' } }),
        el('option', { text: 'Front Cover', attrs: { value: 'front', selected: bc.face === 'front' } }),
        el('option', { text: 'Spine', attrs: { value: 'spine', selected: bc.face === 'spine' } }),
      );

      const isIsbnMode = bc.kind === 'isbn-13' || bc.kind === 'isbn-13-price';
      const isbnStatusEl = el('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', marginTop: '4px' } });
      const renderIsbnStatus = (rawDigits: string) => {
        if (!isIsbnMode) return;
        isbnStatusEl.textContent = '';
        const info = normalizeIsbn13(rawDigits);
        const digitCount = rawDigits.replace(/[^0-9]/g, '').length;
        if (digitCount < 10) {
          isbnStatusEl.appendChild(el('span', { className: 'bv-mono-tag', text: `Enter 10, 12, or 13 digits (${digitCount})` }));
          return;
        }
        if (info.isValidCheckDigit) {
          isbnStatusEl.appendChild(
            el('span', {
              className: 'bv-mono-tag',
              style: { color: 'var(--accent-emerald, #56b385)' },
              text: `Valid ISBN-13 (${info.formatted})`,
            }),
          );
        } else {
          isbnStatusEl.append(
            el('span', {
              className: 'bv-mono-tag',
              style: { color: 'var(--accent-amber, #d69c4f)' },
              text: `Check digit is ${info.actualCheckDigit}, expected ${info.expectedCheckDigit}`,
            }),
            el('button', {
              className: 'bv-mini-btn',
              text: 'Fix Check Digit',
              attrs: { type: 'button' },
              on: {
                mousedown: (e) => e.preventDefault(),
                click: () => {
                  codeIn.value = info.formatted;
                  bcPatch({ codeText: info.formatted });
                },
              },
            }),
          );
        }
      };
      renderIsbnStatus(bc.codeText);

      const codeIn = el('input', {
        className: 'bv-input',
        attrs: {
          type: 'text',
          value: bc.codeText,
          placeholder: isIsbnMode ? '978-0-306-40615-7' : 'QUILLVIBE-01',
        },
        on: {
          input: () => {
            renderIsbnStatus(codeIn.value);
            bcPatch({ codeText: codeIn.value }, false, false);
          },
          change: () => bcPatch({ codeText: codeIn.value }, true, true),
        },
      });
      const priceIn = el('input', {
        className: 'bv-input',
        attrs: { type: 'text', value: bc.priceAddon || '51999', placeholder: 'e.g. 51999 ($19.99 USD)' },
        on: {
          input: () => bcPatch({ priceAddon: priceIn.value }, false, false),
          change: () => bcPatch({ priceAddon: priceIn.value }, true, true),
        },
      });
      const qrIn = el('input', {
        className: 'bv-input',
        attrs: { type: 'text', value: bc.qrUrl || '', placeholder: 'https://quillvibe.jhonrey.com' },
        on: {
          input: () => bcPatch({ qrUrl: qrIn.value }, false, false),
          change: () => bcPatch({ qrUrl: qrIn.value }, true, true),
        },
      });
      const topLblIn = el('input', {
        className: 'bv-input',
        attrs: { type: 'text', value: bc.labelText || '', placeholder: 'Optional caption above code' },
        on: {
          input: () => bcPatch({ labelText: topLblIn.value }, false, false),
          change: () => bcPatch({ labelText: topLblIn.value }, true, true),
        },
      });
      const showDigitsChk = el('input', {
        className: 'bv-lever',
        attrs: { type: 'checkbox', role: 'switch', checked: bc.showText },
        on: { change: () => bcPatch({ showText: showDigitsChk.checked }) },
      });
      const transBgChk = el('input', {
        className: 'bv-lever',
        attrs: { type: 'checkbox', role: 'switch', checked: Boolean(bc.transparentBg) },
        on: { change: () => bcPatch({ transparentBg: transBgChk.checked }) },
      });
      const barColIn = el('input', {
        attrs: { type: 'color', value: bc.barColor || '#111111' },
        on: { change: () => bcPatch({ barColor: barColIn.value }) },
      });
      const bgColIn = el('input', {
        attrs: { type: 'color', value: bc.bgColor || '#ffffff' },
        on: { change: () => bcPatch({ bgColor: bgColIn.value }) },
      });
      const borderColIn = el('input', {
        attrs: { type: 'color', value: bc.borderColor || '#d4d4d8' },
        on: { change: () => bcPatch({ borderColor: borderColIn.value }) },
      });

      rightBody.append(
        el('span', { className: 'bv-panel-title', text: 'Scanner & Barcode' }),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Code Type' }), kindSel),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Placement Face' }), faceSel),
        ...(bc.kind === 'qr-code'
          ? [el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'QR Content / URL' }), qrIn)]
          : [
              el(
                'div',
                { className: 'bv-field' },
                el('label', { className: 'bv-label', text: isIsbnMode ? 'ISBN-13 / Digits' : 'Code 128 Content' }),
                codeIn,
                ...(isIsbnMode ? [isbnStatusEl] : []),
              ),
              ...(bc.kind === 'isbn-13-price'
                ? [el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: '5-Digit Price Add-On' }), priceIn)]
                : []),
            ]),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Top Label (Optional)' }), topLblIn),
        geomRow(bc.xPct, bc.yPct, bc.widthPct, bc.rotationDeg, (p) => bcPatch(p)),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Height (${bc.heightPct}%)` }), el('input', {
          attrs: { type: 'range', min: 6, max: 40, step: 1, value: bc.heightPct },
          on: { change: (e) => bcPatch({ heightPct: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' } },
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Ink' }), barColIn),
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Plate' }), bgColIn),
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Border' }), borderColIn),
        ),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Corner Radius (${bc.cornerRadius ?? 3}px)` }), el('input', {
          attrs: { type: 'range', min: 0, max: 16, step: 1, value: bc.cornerRadius ?? 3 },
          on: { change: (e) => bcPatch({ cornerRadius: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Border Width (${bc.borderWidth ?? 0}px)` }), el('input', {
          attrs: { type: 'range', min: 0, max: 5, step: 0.5, value: bc.borderWidth ?? 0 },
          on: { change: (e) => bcPatch({ borderWidth: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Padding (${bc.paddingPx ?? 6}px)` }), el('input', {
          attrs: { type: 'range', min: 0, max: 18, step: 1, value: bc.paddingPx ?? 6 },
          on: { change: (e) => bcPatch({ paddingPx: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Opacity (${Math.round((bc.opacity ?? 1) * 100)}%)` }), el('input', {
          attrs: { type: 'range', min: 0.1, max: 1, step: 0.05, value: bc.opacity ?? 1 },
          on: { change: (e) => bcPatch({ opacity: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('label', { className: 'bv-check-row' }, showDigitsChk, el('span', { text: 'Show Human-Readable Digits' })),
        el('label', { className: 'bv-check-row' }, transBgChk, el('span', { text: 'Transparent Backing Plate' })),
      );
    } else if (selectedTextLayer) {
      const tPatch = (patch: Partial<CoverTextLayer>, rerender = true, pushUndo = true) =>
        mutateCover(actions, (c) => ({ ...c, textLayers: (c.textLayers ?? []).map((l) => (l.id === selectedTextLayer.id ? { ...l, ...patch } : l)) }), rerender, pushUndo);
      const txtVal = el('textarea', {
        className: 'bv-textarea',
        attrs: { rows: 2 },
        on: { change: () => tPatch({ text: txtVal.value }) },
      });
      txtVal.value = selectedTextLayer.text;
      const fontSel = el(
        'select',
        { className: 'bv-input', on: { change: () => tPatch({ fontFamily: fontSel.value || undefined }) } },
        el('option', { text: 'Cover Default Typeface', attrs: { value: '', selected: !selectedTextLayer.fontFamily } }),
        ...fontChoices.map((fc) => el('option', { text: fc.label, attrs: { value: fc.id, selected: selectedTextLayer.fontFamily === fc.id } })),
      );
      const weightSel = el(
        'select',
        { className: 'bv-input', on: { change: () => tPatch({ fontWeight: weightSel.value as CoverTextLayer['fontWeight'] }) } },
        ...(['400', '500', '600', '700'] as const).map((w) => el('option', { text: w === '400' ? 'Regular (400)' : w === '500' ? 'Medium (500)' : w === '600' ? 'Semibold (600)' : 'Bold (700)', attrs: { value: w, selected: selectedTextLayer.fontWeight === w } })),
      );
      const alignSel = el(
        'select',
        { className: 'bv-input', on: { change: () => tPatch({ align: alignSel.value as CoverTextLayer['align'] }) } },
        ...(['left', 'center', 'right'] as const).map((al) => el('option', { text: al.toUpperCase(), attrs: { value: al, selected: selectedTextLayer.align === al } })),
      );
      const decoSel = el(
        'select',
        { className: 'bv-input', on: { change: () => tPatch({ textDecoration: decoSel.value as 'none' | 'underline' | 'line-through' }) } },
        el('option', { text: 'None', attrs: { value: 'none', selected: !selectedTextLayer.textDecoration || selectedTextLayer.textDecoration === 'none' } }),
        el('option', { text: 'Underline', attrs: { value: 'underline', selected: selectedTextLayer.textDecoration === 'underline' } }),
        el('option', { text: 'Strikethrough', attrs: { value: 'line-through', selected: selectedTextLayer.textDecoration === 'line-through' } }),
      );
      let sizeLbl: HTMLElement | null = null;
      const sizeRange = el('input', {
        attrs: { type: 'range', min: 8, max: 68, step: 1, value: selectedTextLayer.fontSize },
        on: {
          pointerdown: () => recordSliderBaseline(cover),
          input: () => {
            const val = Number(sizeRange.value);
            if (sizeLbl) sizeLbl.textContent = `Font Size (${val}px)`;
            container.querySelectorAll<HTMLElement>(`[data-text-id="${selectedTextLayer.id}"]`).forEach((n) => {
              n.style.fontSize = `${val}px`;
            });
            tPatch({ fontSize: val }, false, false);
          },
          change: () => {
            tPatch({ fontSize: Number(sizeRange.value) }, true, false);
            commitSliderBaseline();
          },
        },
      });
      rightBody.append(
        el('span', { className: 'bv-panel-title', text: 'Typography Layer' }),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Copy' }), txtVal),
        geomRow(selectedTextLayer.xPct, selectedTextLayer.yPct, selectedTextLayer.widthPct ?? 72, selectedTextLayer.rotationDeg, (p) => tPatch(p)),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Typeface' }), fontSel),
        el('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' } },
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Weight' }), weightSel),
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Align' }), alignSel),
        ),
        el('div', { className: 'bv-field' }, (sizeLbl = el('label', { className: 'bv-label', text: `Font Size (${selectedTextLayer.fontSize}px)` })), sizeRange),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Tracking (${selectedTextLayer.letterSpacingEm}em)` }), el('input', {
          attrs: { type: 'range', min: -0.04, max: 0.4, step: 0.02, value: selectedTextLayer.letterSpacingEm },
          on: { change: (e) => tPatch({ letterSpacingEm: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Line Height (${selectedTextLayer.lineHeight})` }), el('input', {
          attrs: { type: 'range', min: 0.9, max: 2.2, step: 0.05, value: selectedTextLayer.lineHeight },
          on: { change: (e) => tPatch({ lineHeight: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' } },
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Color' }), el('input', { attrs: { type: 'color', value: selectedTextLayer.color }, on: { change: (e) => tPatch({ color: (e.target as HTMLInputElement).value }) } })),
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Outline' }), el('input', { attrs: { type: 'color', value: selectedTextLayer.strokeColor || '#000000' }, on: { change: (e) => tPatch({ strokeColor: (e.target as HTMLInputElement).value }) } })),
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Shadow' }), el('input', { attrs: { type: 'color', value: selectedTextLayer.shadowColor || '#000000' }, on: { change: (e) => tPatch({ shadowColor: (e.target as HTMLInputElement).value }) } })),
        ),
        el('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' } },
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Outline (${selectedTextLayer.strokeWidth ?? 0}px)` }), el('input', {
            attrs: { type: 'range', min: 0, max: 6, step: 0.5, value: selectedTextLayer.strokeWidth ?? 0 },
            on: { change: (e) => tPatch({ strokeWidth: Number((e.target as HTMLInputElement).value) }) },
          })),
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Shadow (${selectedTextLayer.shadowBlur ?? 0}px)` }), el('input', {
            attrs: { type: 'range', min: 0, max: 20, step: 1, value: selectedTextLayer.shadowBlur ?? 0 },
            on: { change: (e) => tPatch({ shadowBlur: Number((e.target as HTMLInputElement).value) }) },
          })),
        ),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Decoration' }), decoSel),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Opacity (${Math.round(selectedTextLayer.opacity * 100)}%)` }), el('input', {
          attrs: { type: 'range', min: 0.05, max: 1, step: 0.05, value: selectedTextLayer.opacity },
          on: { change: (e) => tPatch({ opacity: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('label', { className: 'bv-check-row' }, el('input', { className: 'bv-lever', attrs: { type: 'checkbox', role: 'switch', checked: selectedTextLayer.italic }, on: { change: (e) => tPatch({ italic: (e.target as HTMLInputElement).checked }) } }), el('span', { text: 'Italic' })),
        el('label', { className: 'bv-check-row' }, el('input', { className: 'bv-lever', attrs: { type: 'checkbox', role: 'switch', checked: selectedTextLayer.uppercase }, on: { change: (e) => tPatch({ uppercase: (e.target as HTMLInputElement).checked }) } }), el('span', { text: 'Uppercase' })),
      );
    } else if (selectedShapeLayer) {
      const sPatch = (patch: Partial<CoverShapeLayer>, rerender = true, pushUndo = true) =>
        mutateCover(actions, (c) => ({ ...c, shapeLayers: (c.shapeLayers ?? []).map((l) => (l.id === selectedShapeLayer.id ? { ...l, ...patch } : l)) }), rerender, pushUndo);
      const dashSel = el(
        'select',
        { className: 'bv-input', on: { change: () => sPatch({ strokeDash: dashSel.value as 'solid' | 'dashed' | 'dotted' }) } },
        el('option', { text: 'Solid Stroke', attrs: { value: 'solid', selected: !selectedShapeLayer.strokeDash || selectedShapeLayer.strokeDash === 'solid' } }),
        el('option', { text: 'Dashed Stroke', attrs: { value: 'dashed', selected: selectedShapeLayer.strokeDash === 'dashed' } }),
        el('option', { text: 'Dotted Stroke', attrs: { value: 'dotted', selected: selectedShapeLayer.strokeDash === 'dotted' } }),
      );
      rightBody.append(
        el('span', { className: 'bv-panel-title', text: `Shape: ${selectedShapeLayer.name}` }),
        el('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
          el('button', {
            className: 'bv-mini-btn bv-btn-primary',
            text: 'Convert to Editable Path',
            attrs: { type: 'button' },
            on: { click: convertSelectedShapesToPaths },
          }),
          el('button', {
            className: 'bv-mini-btn',
            text: 'Edit Nodes (A)',
            attrs: { type: 'button' },
            on: {
              click: () => {
                convertSelectedShapesToPaths();
                activeCanvasTool = 'direct';
              },
            },
          }),
        ),
        geomRow(selectedShapeLayer.xPct, selectedShapeLayer.yPct, selectedShapeLayer.widthPct, selectedShapeLayer.rotationDeg, (p) => sPatch(p)),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Height (${selectedShapeLayer.heightPct}%)` }), el('input', {
          attrs: { type: 'range', min: 1, max: 240, step: 1, value: selectedShapeLayer.heightPct },
          on: { change: (e) => sPatch({ heightPct: Number((e.target as HTMLInputElement).value) }) },
        })),
        ...(selectedShapeLayer.shape === 'star' || selectedShapeLayer.shape === 'burst'
          ? [
              el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Star Points (${selectedShapeLayer.starPoints ?? (selectedShapeLayer.shape === 'burst' ? 12 : 5)})` }), el('input', {
                attrs: { type: 'range', min: 3, max: 24, step: 1, value: selectedShapeLayer.starPoints ?? (selectedShapeLayer.shape === 'burst' ? 12 : 5) },
                on: { change: (e) => sPatch({ starPoints: Number((e.target as HTMLInputElement).value) }) },
              })),
              el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Inner Radius (${Math.round((selectedShapeLayer.starInnerRatio ?? 0.42) * 100)}%)` }), el('input', {
                attrs: { type: 'range', min: 0.2, max: 0.9, step: 0.04, value: selectedShapeLayer.starInnerRatio ?? (selectedShapeLayer.shape === 'burst' ? 0.68 : 0.42) },
                on: { change: (e) => sPatch({ starInnerRatio: Number((e.target as HTMLInputElement).value) }) },
              })),
            ]
          : []),
        ...(selectedShapeLayer.shape === 'polygon'
          ? [
              el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Polygon Sides (${selectedShapeLayer.polygonSides ?? 6})` }), el('input', {
                attrs: { type: 'range', min: 3, max: 16, step: 1, value: selectedShapeLayer.polygonSides ?? 6 },
                on: { change: (e) => sPatch({ polygonSides: Number((e.target as HTMLInputElement).value) }) },
              })),
            ]
          : []),
        el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' } },
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Fill' }), el('input', { attrs: { type: 'color', value: selectedShapeLayer.fillColor.startsWith('#') ? selectedShapeLayer.fillColor : cover.accentColor }, on: { change: (e) => sPatch({ fillColor: (e.target as HTMLInputElement).value }) } })),
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Grad End' }), el('input', { attrs: { type: 'color', value: selectedShapeLayer.gradientEndColor || cover.accentColor }, on: { change: (e) => sPatch({ gradientEndColor: (e.target as HTMLInputElement).value }) } })),
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Stroke' }), el('input', { attrs: { type: 'color', value: selectedShapeLayer.strokeColor || cover.accentColor }, on: { change: (e) => sPatch({ strokeColor: (e.target as HTMLInputElement).value }) } })),
        ),
        el('div', { style: { display: 'flex', gap: '6px' } },
          el('button', { className: 'bv-mini-btn', text: 'No Fill', attrs: { type: 'button' }, on: { click: () => sPatch({ fillColor: 'transparent', gradientEndColor: undefined }) } }),
          el('button', { className: 'bv-mini-btn', text: 'Solid Fill Only', attrs: { type: 'button' }, on: { click: () => sPatch({ gradientEndColor: undefined }) } }),
        ),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Stroke Width (${selectedShapeLayer.strokeWidth}px)` }), el('input', {
          attrs: { type: 'range', min: 0, max: 16, step: 0.5, value: selectedShapeLayer.strokeWidth },
          on: { change: (e) => sPatch({ strokeWidth: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Stroke Style' }), dashSel),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Corner Radius (${selectedShapeLayer.cornerRadius}px)` }), el('input', {
          attrs: { type: 'range', min: 0, max: 48, step: 2, value: selectedShapeLayer.cornerRadius },
          on: { change: (e) => sPatch({ cornerRadius: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Drop Shadow (${selectedShapeLayer.shadowBlur ?? 0}px)` }), el('input', {
          attrs: { type: 'range', min: 0, max: 24, step: 2, value: selectedShapeLayer.shadowBlur ?? 0 },
          on: { change: (e) => sPatch({ shadowBlur: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Opacity (${Math.round(selectedShapeLayer.opacity * 100)}%)` }), el('input', {
          attrs: { type: 'range', min: 0.05, max: 1, step: 0.05, value: selectedShapeLayer.opacity },
          on: { change: (e) => sPatch({ opacity: Number((e.target as HTMLInputElement).value) }) },
        })),
      );
    } else if (selectedGraphicLayer) {
      const gPatch = (patch: Partial<CoverGraphicLayer>, rerender = true, pushUndo = true) =>
        mutateCover(actions, (c) => ({ ...c, graphicLayers: (c.graphicLayers ?? []).map((g) => (g.id === selectedGraphicLayer.id ? { ...g, ...patch } : g)) }), rerender, pushUndo);
      rightBody.append(
        el('span', { className: 'bv-panel-title', text: `Graphic: ${selectedGraphicLayer.name}` }),
        geomRow(selectedGraphicLayer.xPct, selectedGraphicLayer.yPct, selectedGraphicLayer.widthPct, selectedGraphicLayer.rotationDeg, (p) => gPatch(p)),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Opacity (${Math.round(selectedGraphicLayer.opacity * 100)}%)` }), el('input', {
          attrs: { type: 'range', min: 0.05, max: 1, step: 0.05, value: selectedGraphicLayer.opacity },
          on: { change: (e) => gPatch({ opacity: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Brightness (${selectedGraphicLayer.brightnessPct ?? 100}%)` }), el('input', {
          attrs: { type: 'range', min: 40, max: 180, step: 5, value: selectedGraphicLayer.brightnessPct ?? 100 },
          on: { change: (e) => gPatch({ brightnessPct: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Contrast (${selectedGraphicLayer.contrastPct ?? 100}%)` }), el('input', {
          attrs: { type: 'range', min: 40, max: 180, step: 5, value: selectedGraphicLayer.contrastPct ?? 100 },
          on: { change: (e) => gPatch({ contrastPct: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Saturation (${selectedGraphicLayer.saturationPct ?? 100}%)` }), el('input', {
          attrs: { type: 'range', min: 0, max: 200, step: 5, value: selectedGraphicLayer.saturationPct ?? 100 },
          on: { change: (e) => gPatch({ saturationPct: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Grayscale (${selectedGraphicLayer.grayscalePct ?? 0}%)` }), el('input', {
          attrs: { type: 'range', min: 0, max: 100, step: 10, value: selectedGraphicLayer.grayscalePct ?? 0 },
          on: { change: (e) => gPatch({ grayscalePct: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Corner Roundness (${selectedGraphicLayer.borderRadiusPct ?? 0}%)` }), el('input', {
          attrs: { type: 'range', min: 0, max: 50, step: 2, value: selectedGraphicLayer.borderRadiusPct ?? 0 },
          on: { change: (e) => gPatch({ borderRadiusPct: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Frame Border (${selectedGraphicLayer.strokeWidth ?? 0}px)` }), el('input', {
          attrs: { type: 'range', min: 0, max: 8, step: 1, value: selectedGraphicLayer.strokeWidth ?? 0 },
          on: { change: (e) => gPatch({ strokeWidth: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('div', { style: { display: 'flex', gap: '6px' } },
          el('button', { className: `bv-mini-btn${selectedGraphicLayer.flipX ? ' is-active' : ''}`, attrs: { type: 'button' }, on: { click: () => gPatch({ flipX: !selectedGraphicLayer.flipX }) } }, icon('flip-h', 12), 'Flip H'),
          el('button', { className: `bv-mini-btn${selectedGraphicLayer.flipY ? ' is-active' : ''}`, attrs: { type: 'button' }, on: { click: () => gPatch({ flipY: !selectedGraphicLayer.flipY }) } }, icon('flip-v', 12), 'Flip V'),
        ),
      );
    } else if (selectedPathLayer) {
      const pl = selectedPathLayer;
      const b = computePathBounds(pl);
      const pReplace = (updater: (cur: CoverPathLayer) => CoverPathLayer) =>
        mutateCover(actions, (c) => ({
          ...c,
          pathLayers: (c.pathLayers ?? []).map((p) => (p.id === pl.id ? updater(p) : p)),
        }));
      const pPatch = (patch: Partial<CoverPathLayer>) => pReplace((cur) => ({ ...cur, ...patch }));
      const fillModeSel = el(
        'select',
        {
          className: 'bv-input',
          on: {
            change: () => {
              const v = fillModeSel.value;
              if (v === 'none') pPatch({ fillColor: 'transparent', gradientMode: 'solid' });
              else if (v === 'solid') pPatch({ fillColor: pl.fillColor === 'transparent' ? cover.accentColor : pl.fillColor, gradientMode: 'solid' });
              else pPatch({ fillColor: pl.fillColor === 'transparent' ? cover.accentColor : pl.fillColor, gradientMode: v as 'linear' | 'radial', gradientEndColor: pl.gradientEndColor || cover.backgroundColor });
            },
          },
        },
        el('option', { text: 'No Fill', attrs: { value: 'none', selected: pl.fillColor === 'transparent' } }),
        el('option', { text: 'Solid Fill', attrs: { value: 'solid', selected: pl.fillColor !== 'transparent' && (!pl.gradientMode || pl.gradientMode === 'solid') } }),
        el('option', { text: 'Linear Gradient', attrs: { value: 'linear', selected: pl.gradientMode === 'linear' } }),
        el('option', { text: 'Radial Gradient', attrs: { value: 'radial', selected: pl.gradientMode === 'radial' } }),
      );
      const pDashSel = el(
        'select',
        { className: 'bv-input', on: { change: () => pPatch({ strokeDash: pDashSel.value as CoverPathLayer['strokeDash'] }) } },
        el('option', { text: 'Solid', attrs: { value: 'solid', selected: !pl.strokeDash || pl.strokeDash === 'solid' } }),
        el('option', { text: 'Dashed', attrs: { value: 'dashed', selected: pl.strokeDash === 'dashed' } }),
        el('option', { text: 'Dotted', attrs: { value: 'dotted', selected: pl.strokeDash === 'dotted' } }),
        el('option', { text: 'Dash-Dot', attrs: { value: 'dash-dot', selected: pl.strokeDash === 'dash-dot' } }),
        el('option', { text: 'Long Dash', attrs: { value: 'long-dash', selected: pl.strokeDash === 'long-dash' } }),
      );
      const pRuleSel = el(
        'select',
        { className: 'bv-input', on: { change: () => pPatch({ fillRule: pRuleSel.value as 'nonzero' | 'evenodd' }) } },
        el('option', { text: 'Non-Zero', attrs: { value: 'nonzero', selected: !pl.fillRule || pl.fillRule === 'nonzero' } }),
        el('option', { text: 'Even-Odd', attrs: { value: 'evenodd', selected: pl.fillRule === 'evenodd' } }),
      );
      const pCapSel = el(
        'select',
        { className: 'bv-input', on: { change: () => pPatch({ strokeCap: pCapSel.value as 'round' | 'butt' | 'square' }) } },
        el('option', { text: 'Round Cap', attrs: { value: 'round', selected: !pl.strokeCap || pl.strokeCap === 'round' } }),
        el('option', { text: 'Butt Cap', attrs: { value: 'butt', selected: pl.strokeCap === 'butt' } }),
        el('option', { text: 'Square Cap', attrs: { value: 'square', selected: pl.strokeCap === 'square' } }),
      );
      const pJoinSel = el(
        'select',
        { className: 'bv-input', on: { change: () => pPatch({ strokeJoin: pJoinSel.value as 'round' | 'miter' | 'bevel' }) } },
        el('option', { text: 'Round Join', attrs: { value: 'round', selected: !pl.strokeJoin || pl.strokeJoin === 'round' } }),
        el('option', { text: 'Miter Join', attrs: { value: 'miter', selected: pl.strokeJoin === 'miter' } }),
        el('option', { text: 'Bevel Join', attrs: { value: 'bevel', selected: pl.strokeJoin === 'bevel' } }),
      );
      const mkOpts = ['none', 'arrow', 'circle', 'diamond', 'bar'] as const;
      const startMkSel = el(
        'select',
        { className: 'bv-input', on: { change: () => pPatch({ startMarker: startMkSel.value as CoverPathLayer['startMarker'] }) } },
        ...mkOpts.map((m) => el('option', { text: m.toUpperCase(), attrs: { value: m, selected: (pl.startMarker ?? 'none') === m } })),
      );
      const endMkSel = el(
        'select',
        { className: 'bv-input', on: { change: () => pPatch({ endMarker: endMkSel.value as CoverPathLayer['endMarker'] }) } },
        ...mkOpts.map((m) => el('option', { text: m.toUpperCase(), attrs: { value: m, selected: (pl.endMarker ?? 'none') === m } })),
      );

      rightBody.append(
        el('span', { className: 'bv-panel-title', text: `Vector Path (${pl.points.length} pts)` }),
        el('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
          el('button', {
            className: `bv-mini-btn${activeCanvasTool === 'direct' ? ' is-active bv-btn-primary' : ' bv-btn-primary'}`,
            text: activeCanvasTool === 'direct' ? 'Editing Nodes (V to exit)' : 'Edit Nodes (A)',
            attrs: { type: 'button' },
            on: { click: () => setActiveCanvasTool(activeCanvasTool === 'direct' ? 'select' : 'direct') },
          }),
          el('button', {
            className: 'bv-mini-btn',
            text: 'Smooth',
            attrs: { type: 'button' },
            on: { click: () => pReplace((cur) => ({ ...cur, points: autoSmoothCatmullRom(cur.points.map((q) => ({ ...q, pointType: 'smooth' as const })), cur.closed, 0.28) })) },
          }),
          el('button', {
            className: 'bv-mini-btn',
            text: 'Simplify',
            attrs: { type: 'button' },
            on: { click: () => pReplace((cur) => simplifyPathLayer(cur, 1.4)) },
          }),
        ),
        geomRow(b.cx, b.cy, b.width, pl.rotationDeg ?? 0, (p) => {
          pReplace((cur) => {
            const cb = computePathBounds(cur);
            let next = cur;
            if (p.xPct !== undefined || p.yPct !== undefined) {
              next = translatePathLayer(next, (p.xPct ?? cb.cx) - cb.cx, (p.yPct ?? cb.cy) - cb.cy);
            }
            if (p.widthPct !== undefined) {
              const nb = computePathBounds(next);
              next = scalePathLayerToBounds(next, nb.cx - p.widthPct / 2, nb.top, p.widthPct, nb.height);
            }
            if (p.rotationDeg !== undefined) next = { ...next, rotationDeg: p.rotationDeg };
            return next;
          });
        }),
        el('label', { className: 'bv-check-row' }, el('input', {
          className: 'bv-lever',
          attrs: { type: 'checkbox', role: 'switch', checked: pl.closed },
          on: { change: (e) => pPatch({ closed: (e.target as HTMLInputElement).checked }) },
        }), el('span', { text: 'Closed Contour' })),
        el('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' } },
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Fill Mode' }), fillModeSel),
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Fill Rule' }), pRuleSel),
        ),
        el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' } },
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Fill' }), el('input', { attrs: { type: 'color', value: pl.fillColor.startsWith('#') ? pl.fillColor : cover.accentColor }, on: { change: (e) => pPatch({ fillColor: (e.target as HTMLInputElement).value }) } })),
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Grad End' }), el('input', { attrs: { type: 'color', value: pl.gradientEndColor || cover.backgroundColor }, on: { change: (e) => pPatch({ gradientEndColor: (e.target as HTMLInputElement).value }) } })),
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Stroke' }), el('input', { attrs: { type: 'color', value: pl.strokeColor || '#c7a97b' }, on: { change: (e) => pPatch({ strokeColor: (e.target as HTMLInputElement).value }) } })),
        ),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Stroke Width (${pl.strokeWidth}px)` }), el('input', {
          attrs: { type: 'range', min: 0, max: 32, step: 0.5, value: pl.strokeWidth },
          on: { change: (e) => pPatch({ strokeWidth: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' } },
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Dash Style' }), pDashSel),
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Line Cap' }), pCapSel),
        ),
        el('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' } },
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Line Join' }), pJoinSel),
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Blend Mode' }), el(
            'select',
            { className: 'bv-input', on: { change: (e) => pPatch({ blendMode: (e.target as HTMLSelectElement).value as CoverBlendMode }) } },
            ...COVER_BLEND_MODES.map((m) => el('option', { text: m.label, attrs: { value: m.id, selected: (pl.blendMode ?? 'normal') === m.id } })),
          )),
        ),
        ...(!pl.closed
          ? [
              el('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' } },
                el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Start Marker' }), startMkSel),
                el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'End Marker' }), endMkSel),
              ),
            ]
          : []),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Opacity (${Math.round(pl.opacity * 100)}%)` }), el('input', {
          attrs: { type: 'range', min: 0.05, max: 1, step: 0.05, value: pl.opacity },
          on: { change: (e) => pPatch({ opacity: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('span', { className: 'bv-panel-title', text: 'Illustrator Path Actions', style: { marginTop: '6px' } }),
        el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '5px' } },
          el('button', { className: 'bv-mini-btn', text: 'Offset +3%', attrs: { type: 'button' }, on: { click: () => pReplace((cur) => offsetPathLayer(cur, 3)) } }),
          el('button', { className: 'bv-mini-btn', text: 'Offset -3%', attrs: { type: 'button' }, on: { click: () => pReplace((cur) => offsetPathLayer(cur, -3)) } }),
          el('button', { className: 'bv-mini-btn', text: 'Outline Stroke', attrs: { type: 'button' }, on: { click: () => pReplace((cur) => outlineStrokeToPath(cur)) } }),
          el('button', { className: 'bv-mini-btn', text: 'Reverse Winding', attrs: { type: 'button' }, on: { click: () => pReplace((cur) => reversePathDirection(cur)) } }),
          el('button', { className: 'bv-mini-btn', text: 'Flip H', attrs: { type: 'button' }, on: { click: () => pReplace((cur) => flipPathLayer(cur, 'h')) } }),
          el('button', { className: 'bv-mini-btn', text: 'Flip V', attrs: { type: 'button' }, on: { click: () => pReplace((cur) => flipPathLayer(cur, 'v')) } }),
        ),
      );
    } else if (activeSelectionKind === 'face-block' && activeFaceElementKey && cover.faceElements?.[activeFaceElementKey]) {
      const fk = activeFaceElementKey;
      const cfg = cover.faceElements[fk]!;
      const fPatch = (patch: Partial<CoverElementPlacement>, rerender = true, pushUndo = true) =>
        mutateCover(actions, (c) => ({ ...c, faceElements: { ...(c.faceElements ?? {}), [fk]: { ...c.faceElements![fk]!, ...patch } } }), rerender, pushUndo);
      const getTxt = () =>
        fk === 'back-headline' ? cover.backHeadline || '' : fk === 'back-blurb' ? cover.backBlurb : fk === 'author-bio' ? cover.authorBio || '' : fk === 'spine-title' ? cover.spineTitle || '' : fk === 'front-flap' ? cover.frontFlapText || '' : cover.backFlapText || '';
      const txtIn = el('textarea', {
        className: 'bv-textarea',
        attrs: { rows: fk === 'back-blurb' || fk === 'front-flap' || fk === 'back-flap' ? 4 : 2 },
        on: {
          change: () =>
            mutateCover(actions, (c) =>
              fk === 'back-headline'
                ? { ...c, backHeadline: txtIn.value }
                : fk === 'back-blurb'
                  ? { ...c, backBlurb: txtIn.value }
                  : fk === 'author-bio'
                    ? { ...c, authorBio: txtIn.value }
                    : fk === 'spine-title'
                      ? { ...c, spineTitle: txtIn.value }
                      : fk === 'front-flap'
                        ? { ...c, frontFlapText: txtIn.value }
                        : { ...c, backFlapText: txtIn.value },
            ),
        },
      });
      txtIn.value = getTxt();
      const fFontSel = el(
        'select',
        { className: 'bv-input', on: { change: () => fPatch({ fontFamily: fFontSel.value || undefined }) } },
        el('option', { text: 'Cover Default Typeface', attrs: { value: '', selected: !cfg.fontFamily } }),
        ...fontChoices.map((fc) => el('option', { text: fc.label, attrs: { value: fc.id, selected: cfg.fontFamily === fc.id } })),
      );
      rightBody.append(
        el('span', { className: 'bv-panel-title', text: fk.replace('-', ' ').toUpperCase() }),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Copy' }), txtIn),
        geomRow(cfg.xPct, cfg.yPct, cfg.widthPct ?? 80, cfg.rotationDeg ?? 0, (p) => fPatch(p)),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Font' }), fFontSel),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Font Size (${cfg.fontSize}px)` }), el('input', {
          attrs: { type: 'range', min: 8, max: 42, step: 1, value: cfg.fontSize },
          on: { change: (e) => fPatch({ fontSize: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' } },
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Text Color' }), el('input', { attrs: { type: 'color', value: cfg.color || cover.textColor }, on: { change: (e) => fPatch({ color: (e.target as HTMLInputElement).value }) } })),
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Align' }), el(
            'select',
            { className: 'bv-input', on: { change: (e) => fPatch({ align: (e.target as HTMLSelectElement).value as 'left' | 'center' | 'right' }) } },
            ...(['left', 'center', 'right'] as const).map((al) => el('option', { text: al.toUpperCase(), attrs: { value: al, selected: cfg.align === al } })),
          )),
        ),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Line Height (${cfg.lineHeight ?? 1.45})` }), el('input', {
          attrs: { type: 'range', min: 1.0, max: 2.2, step: 0.05, value: cfg.lineHeight ?? 1.45 },
          on: { change: (e) => fPatch({ lineHeight: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Opacity (${Math.round((cfg.opacity ?? 1) * 100)}%)` }), el('input', {
          attrs: { type: 'range', min: 0.1, max: 1, step: 0.05, value: cfg.opacity ?? 1 },
          on: { change: (e) => fPatch({ opacity: Number((e.target as HTMLInputElement).value) }) },
        })),
      );
    } else if (activeSelectionKind === 'element') {
      const activeEl = cover.elements[activeElementKey];
      const ePatch = (patch: Partial<CoverElementPlacement>, rerender = true, pushUndo = true) =>
        mutateCover(actions, (c) => ({ ...c, elements: { ...c.elements, [activeElementKey]: { ...c.elements[activeElementKey], ...patch } } }), rerender, pushUndo);
      const bookFieldVal = activeElementKey === 'title' ? project.title : activeElementKey === 'subtitle' ? project.subtitle : activeElementKey === 'author' ? penName : activeElementKey === 'edition' ? cover.editionLabel : identity.signatureText;
      const bookFieldInput = el('input', {
        className: 'bv-input',
        attrs: { type: 'text', value: bookFieldVal },
        on: {
          change: (ev) => {
            const val = (ev.target as HTMLInputElement).value;
            if (activeElementKey === 'edition') {
              mutateCover(actions, (c) => ({ ...c, editionLabel: val }));
            } else {
              actions.mutateProject((prev) => {
                if (activeElementKey === 'title') return { ...prev, title: val };
                if (activeElementKey === 'subtitle') return { ...prev, subtitle: val };
                const next = normalizeProjectDefaults(prev);
                if (next.authorIdentity) {
                  if (activeElementKey === 'signature') next.authorIdentity.signatureText = val;
                  else next.authorIdentity.penName = val;
                }
                return activeElementKey === 'author' ? { ...next, author: val } : next;
              });
            }
          },
        },
      });
      const elFontSel = el(
        'select',
        { className: 'bv-input', on: { change: () => ePatch({ fontFamily: elFontSel.value || undefined }) } },
        el('option', { text: 'Cover Default Typeface', attrs: { value: '', selected: !activeEl.fontFamily } }),
        ...fontChoices.map((fc) => el('option', { text: fc.label, attrs: { value: fc.id, selected: activeEl.fontFamily === fc.id } })),
      );
      const weightSel = el(
        'select',
        { className: 'bv-input', on: { change: () => ePatch({ fontWeight: weightSel.value as CoverElementPlacement['fontWeight'] }) } },
        ...(['400', '500', '600', '700'] as const).map((w) => el('option', { text: w, attrs: { value: w, selected: (activeEl.fontWeight ?? '600') === w } })),
      );
      const elAlignSel = el(
        'select',
        { className: 'bv-input', on: { change: () => ePatch({ align: elAlignSel.value as 'left' | 'center' | 'right' }) } },
        ...(['left', 'center', 'right'] as const).map((al) => el('option', { text: al.toUpperCase(), attrs: { value: al, selected: activeEl.align === al } })),
      );
      let elSizeLbl: HTMLElement | null = null;
      const elSizeIn = el('input', {
        attrs: { type: 'range', min: 10, max: 64, step: 1, value: activeEl.fontSize },
        on: {
          pointerdown: () => recordSliderBaseline(cover),
          input: () => {
            const val = Number(elSizeIn.value);
            if (elSizeLbl) elSizeLbl.textContent = `Font Size (${val}px)`;
            container.querySelectorAll<HTMLElement>(`[data-cover-el="${activeElementKey}"]`).forEach((n) => {
              n.style.fontSize = `${val}px`;
            });
            ePatch({ fontSize: val }, false, false);
          },
          change: () => {
            ePatch({ fontSize: Number(elSizeIn.value) }, true, false);
            commitSliderBaseline();
          },
        },
      });

      rightBody.append(
        el('span', { className: 'bv-panel-title', text: `Book ${activeElementKey.charAt(0).toUpperCase() + activeElementKey.slice(1)}` }),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Text Content' }), bookFieldInput),
        geomRow(activeEl.xPct, activeEl.yPct, activeEl.widthPct ?? 80, activeEl.rotationDeg ?? 0, (p) => ePatch(p)),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Typeface' }), elFontSel),
        el('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' } },
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Weight' }), weightSel),
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Align' }), elAlignSel),
        ),
        el('div', { className: 'bv-field' }, (elSizeLbl = el('label', { className: 'bv-label', text: `Font Size (${activeEl.fontSize}px)` })), elSizeIn),
        el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' } },
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Ink Color' }), el('input', { attrs: { type: 'color', value: activeEl.color || cover.textColor }, on: { change: (e) => ePatch({ color: (e.target as HTMLInputElement).value }) } })),
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Outline' }), el('input', { attrs: { type: 'color', value: activeEl.strokeColor || '#000000' }, on: { change: (e) => ePatch({ strokeColor: (e.target as HTMLInputElement).value }) } })),
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: 'Shadow' }), el('input', { attrs: { type: 'color', value: activeEl.shadowColor || '#000000' }, on: { change: (e) => ePatch({ shadowColor: (e.target as HTMLInputElement).value }) } })),
        ),
        el('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' } },
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Outline (${activeEl.strokeWidth ?? 0}px)` }), el('input', {
            attrs: { type: 'range', min: 0, max: 5, step: 0.5, value: activeEl.strokeWidth ?? 0 },
            on: { change: (e) => ePatch({ strokeWidth: Number((e.target as HTMLInputElement).value) }) },
          })),
          el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Shadow (${activeEl.shadowBlur ?? 0}px)` }), el('input', {
            attrs: { type: 'range', min: 0, max: 20, step: 1, value: activeEl.shadowBlur ?? 0 },
            on: { change: (e) => ePatch({ shadowBlur: Number((e.target as HTMLInputElement).value) }) },
          })),
        ),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Tracking (${activeEl.letterSpacingEm ?? 0.02}em)` }), el('input', {
          attrs: { type: 'range', min: -0.04, max: 0.36, step: 0.02, value: activeEl.letterSpacingEm ?? 0.02 },
          on: { change: (e) => ePatch({ letterSpacingEm: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('div', { className: 'bv-field' }, el('label', { className: 'bv-label', text: `Opacity (${Math.round((activeEl.opacity ?? 1) * 100)}%)` }), el('input', {
          attrs: { type: 'range', min: 0.1, max: 1, step: 0.05, value: activeEl.opacity ?? 1 },
          on: { change: (e) => ePatch({ opacity: Number((e.target as HTMLInputElement).value) }) },
        })),
        el('label', { className: 'bv-check-row' }, el('input', { className: 'bv-lever', attrs: { type: 'checkbox', role: 'switch', checked: Boolean(activeEl.italic) }, on: { change: (e) => ePatch({ italic: (e.target as HTMLInputElement).checked }) } }), el('span', { text: 'Italic' })),
        el('label', { className: 'bv-check-row' }, el('input', { className: 'bv-lever', attrs: { type: 'checkbox', role: 'switch', checked: Boolean(activeEl.uppercase) }, on: { change: (e) => ePatch({ uppercase: (e.target as HTMLInputElement).checked }) } }), el('span', { text: 'Uppercase' })),
      );
    } else {
      // No selection panel (Cleanly omits Active Placement Face dropdown as requested)
      rightBody.append(
        el('span', { className: 'bv-panel-title', text: 'Canvas Overview' }),
        el('p', {
          className: 'bv-label',
          text: 'Select any title, shape, ornament, scanner code, or back/spine block on the artboard—or drag a selection marquee across items—to inspect detailed properties.',
        }),
        el('div', { className: 'bv-mono-tag', text: `Trim: ${trim.label}` }),
        el('div', { className: 'bv-mono-tag', text: `View: ${coverWrapMode.toUpperCase()} (${spineInches}" spine)` }),
        el('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '6px' } },
          el('button', {
            className: 'bv-btn',
            text: 'Configure Backdrop & Photo FX',
            attrs: { type: 'button' },
            on: {
              click: () => {
                activeToolTab = 'background';
                renderCoverStudio(container, actions);
              },
            },
          }),
          el('button', {
            className: 'bv-btn',
            text: 'Customize Scanner / Barcode',
            attrs: { type: 'button' },
            on: {
              click: () => {
                if (coverWrapMode === 'front') coverWrapMode = 'back';
                setSingleSelection(cover, 'barcode', 'main', false);
                mutateCover(actions, (c) => ({
                  ...c,
                  showBarcodeBox: true,
                  barcode: { ...(c.barcode ?? defaultCoverBarcode(project)), visible: true },
                }));
              },
            },
          }),
        ),
      );
    }
  }

  rightDock.append(rightTabs, rightBody);

  const leftResizer = createVerticalResizer({
    side: 'left',
    minWidth: 220,
    maxWidth: 440,
    cssVarName: '--qv-studio-left-w',
    ariaLabel: 'Resize Cover Studio tool panel',
    getWidth: () => actions.getState().settings.studioLeftWidthPx,
    onResizeEnd: (w) => actions.updateSettings({ studioLeftWidthPx: w }),
    onDoubleClickReset: () => 296,
  });

  const rightResizer = createVerticalResizer({
    side: 'right',
    minWidth: 220,
    maxWidth: 440,
    cssVarName: '--qv-studio-right-w',
    ariaLabel: 'Resize Cover Studio properties panel',
    getWidth: () => actions.getState().settings.studioRightWidthPx,
    onResizeEnd: (w) => actions.updateSettings({ studioRightWidthPx: w }),
    onDoubleClickReset: () => 276,
  });

  const workspace = el(
    'div',
    { className: 'qv-studio-layout' },
    leftDock,
    leftResizer,
    stageWrap,
    rightResizer,
    rightDock,
  );

  const shell = el('div', { className: 'qv-studio-shell' }, studioBar, workspace);
  container.appendChild(shell);

  leftBody.scrollTop = savedStudioLeftScroll;
  rightBody.scrollTop = savedStudioRightScroll;
  stageScroll.scrollTop = savedStudioStageScrollTop;
  requestAnimationFrame(() => {
    leftBody.scrollTop = savedStudioLeftScroll;
    rightBody.scrollTop = savedStudioRightScroll;
    stageScroll.scrollTop = savedStudioStageScrollTop;
  });
}
