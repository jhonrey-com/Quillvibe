import {
  encodeCode128BBits,
  encodeEan13Bits,
  encodeEan5AddonBits,
  encodeQrMatrix,
  normalizeIsbn13,
} from './barcode-qr';
import {
  buildSvgPathD,
  computePathBounds,
  getInHandle,
  getOutHandle,
} from './cover-vector';
import { resolveEffectiveFontCss } from './fonts';
import { ensureAuthorIdentity } from './identity';
import { getProjectWordCount, newId } from './manuscript';
import type {
  BookCoverConfig,
  BookProject,
  CoverBarcodeConfig,
  CoverBlendMode,
  CoverFaceBlockKey,
  CoverFaceId,
  CoverGraphicLayer,
  CoverPathLayer,
  CoverPathPoint,
  CoverShapeKind,
  CoverShapeLayer,
  CoverTemplateId,
  CoverTextLayer,
} from './types';

export interface CoverTemplatePreset {
  id: CoverTemplateId;
  label: string;
  category: string;
  backgroundColor: string;
  gradientEndColor?: string;
  bgMode?: 'solid' | 'linear-gradient' | 'radial-gradient';
  bgGradientAngle?: number;
  accentColor: string;
  textColor: string;
  typography?: {
    titleY?: number;
    titleSize?: number;
    titleAlign?: 'left' | 'center' | 'right';
    titleWeight?: '400' | '500' | '600' | '700';
    titleTrackingEm?: number;
    subtitleY?: number;
    subtitleSize?: number;
    editionY?: number;
    authorY?: number;
    authorSize?: number;
    authorUppercase?: boolean;
  };
}

export const COVER_TEMPLATES: readonly CoverTemplatePreset[] = [
  {
    id: 'blank',
    label: 'Blank Canvas',
    category: 'Starter',
    backgroundColor: '#101218',
    bgMode: 'solid',
    accentColor: '#c7a97b',
    textColor: '#f2ede2',
    typography: { titleY: 32, subtitleY: 46, editionY: 13, authorY: 80, titleAlign: 'center', titleSize: 38 },
  },
  {
    id: 'obsidian-foil',
    label: 'Obsidian & Brass',
    category: 'Literary',
    backgroundColor: '#0c0e14',
    gradientEndColor: '#1c2231',
    bgMode: 'linear-gradient',
    bgGradientAngle: 155,
    accentColor: '#c7a97b',
    textColor: '#f4eee2',
    typography: { titleY: 31, subtitleY: 45, editionY: 14, authorY: 79, titleAlign: 'center', titleSize: 38, titleWeight: '600', authorUppercase: true },
  },
  {
    id: 'ivory-classic',
    label: 'Ivory Literary',
    category: 'Classic',
    backgroundColor: '#f6f2e8',
    gradientEndColor: '#e5dac4',
    bgMode: 'radial-gradient',
    accentColor: '#7a2e2e',
    textColor: '#17171b',
    typography: { titleY: 29, subtitleY: 43, editionY: 15, authorY: 78, titleAlign: 'center', titleSize: 37, titleWeight: '600', authorUppercase: true },
  },
  {
    id: 'art-deco-arch',
    label: 'Gilded Deco Arch',
    category: 'Historical',
    backgroundColor: '#0b131e',
    gradientEndColor: '#16263a',
    bgMode: 'radial-gradient',
    accentColor: '#dfb86b',
    textColor: '#f9f2e4',
    typography: { titleY: 35, subtitleY: 48, editionY: 14, authorY: 80, titleAlign: 'center', titleSize: 36, titleWeight: '700', titleTrackingEm: 0.04, authorUppercase: true },
  },
  {
    id: 'celestial-astrolabe',
    label: 'Celestial Orbit',
    category: 'Fantasy',
    backgroundColor: '#070b18',
    gradientEndColor: '#18254a',
    bgMode: 'radial-gradient',
    accentColor: '#e2c27a',
    textColor: '#f2f5fc',
    typography: { titleY: 28, subtitleY: 40, editionY: 12, authorY: 83, titleAlign: 'center', titleSize: 36, titleWeight: '600', authorUppercase: true },
  },
  {
    id: 'botanical-emblem',
    label: 'Botanical Herbary',
    category: 'Nature',
    backgroundColor: '#102019',
    gradientEndColor: '#09130f',
    bgMode: 'linear-gradient',
    bgGradientAngle: 165,
    accentColor: '#bcd39f',
    textColor: '#f2efe6',
    typography: { titleY: 27, subtitleY: 39, editionY: 13, authorY: 82, titleAlign: 'center', titleSize: 37, titleWeight: '500', authorUppercase: false },
  },
  {
    id: 'noir-thriller',
    label: 'Noir Crimson Slice',
    category: 'Thriller',
    backgroundColor: '#0d0e12',
    gradientEndColor: '#291217',
    bgMode: 'linear-gradient',
    bgGradientAngle: 140,
    accentColor: '#d94842',
    textColor: '#f6f6f8',
    typography: { titleY: 33, subtitleY: 47, editionY: 14, authorY: 79, titleAlign: 'left', titleSize: 40, titleWeight: '700', authorUppercase: true },
  },
  {
    id: 'swiss-grid',
    label: 'Swiss Editorial',
    category: 'Non-Fiction',
    backgroundColor: '#ece8de',
    gradientEndColor: '#ddd6c7',
    bgMode: 'solid',
    accentColor: '#bf3b2b',
    textColor: '#15161a',
    typography: { titleY: 34, subtitleY: 48, editionY: 16, authorY: 81, titleAlign: 'left', titleSize: 38, titleWeight: '700', authorUppercase: true },
  },
  {
    id: 'imperial-crest',
    label: 'Imperial Crown',
    category: 'Epic',
    backgroundColor: '#1b0f15',
    gradientEndColor: '#371622',
    bgMode: 'radial-gradient',
    accentColor: '#e2bb72',
    textColor: '#fbf4e7',
    typography: { titleY: 33, subtitleY: 46, editionY: 13, authorY: 80, titleAlign: 'center', titleSize: 37, titleWeight: '600', authorUppercase: true },
  },
  {
    id: 'sci-fi-monolith',
    label: 'Orbital Horizon',
    category: 'Sci-Fi',
    backgroundColor: '#060d14',
    gradientEndColor: '#11293e',
    bgMode: 'linear-gradient',
    bgGradientAngle: 180,
    accentColor: '#69bddf',
    textColor: '#edf7fd',
    typography: { titleY: 28, subtitleY: 41, editionY: 12, authorY: 82, titleAlign: 'center', titleSize: 36, titleWeight: '600', titleTrackingEm: 0.05, authorUppercase: true },
  },
  {
    id: 'vintage-manuscript',
    label: 'Archival Plate',
    category: 'Memoir',
    backgroundColor: '#221913',
    gradientEndColor: '#120d0a',
    bgMode: 'radial-gradient',
    accentColor: '#d1a872',
    textColor: '#f5ecdd',
    typography: { titleY: 30, subtitleY: 43, editionY: 15, authorY: 79, titleAlign: 'center', titleSize: 36, titleWeight: '600', authorUppercase: false },
  },
  {
    id: 'editorial-band',
    label: 'Slate Horizon',
    category: 'Contemporary',
    backgroundColor: '#131924',
    gradientEndColor: '#0c1018',
    bgMode: 'linear-gradient',
    bgGradientAngle: 170,
    accentColor: '#d8b780',
    textColor: '#ffffff',
    typography: { titleY: 29, subtitleY: 42, editionY: 13, authorY: 81, titleAlign: 'center', titleSize: 38, titleWeight: '600', authorUppercase: true },
  },
  {
    id: 'full-bleed',
    label: 'Full-Bleed Frame',
    category: 'Photographic',
    backgroundColor: '#101218',
    gradientEndColor: '#1d222e',
    bgMode: 'linear-gradient',
    bgGradientAngle: 165,
    accentColor: '#e5d4b3',
    textColor: '#ffffff',
    typography: { titleY: 34, subtitleY: 47, editionY: 13, authorY: 81, titleAlign: 'center', titleSize: 39, titleWeight: '600', authorUppercase: true },
  },
  {
    id: 'minimal-spine',
    label: 'Minimal Sage Grid',
    category: 'Essays',
    backgroundColor: '#111417',
    gradientEndColor: '#171d20',
    bgMode: 'linear-gradient',
    bgGradientAngle: 150,
    accentColor: '#76bf9a',
    textColor: '#eef1f4',
    typography: { titleY: 32, subtitleY: 46, editionY: 14, authorY: 80, titleAlign: 'left', titleSize: 37, titleWeight: '600', authorUppercase: true },
  },
];

export interface BuiltInOrnament {
  id: string;
  name: string;
  svgMarkup: string;
}

export const BUILT_IN_COVER_ORNAMENTS: readonly BuiltInOrnament[] = [
  {
    id: 'orn-rule',
    name: 'Classic Rule Divider',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 24" width="180" height="24" fill="none"><line x1="8" y1="12" x2="74" y2="12" stroke="#c7a97b" stroke-width="1.6"/><polygon points="90,4 98,12 90,20 82,12" stroke="#c7a97b" stroke-width="1.5" fill="none"/><line x1="106" y1="12" x2="172" y2="12" stroke="#c7a97b" stroke-width="1.6"/></svg>',
  },
  {
    id: 'orn-compass',
    name: 'Editorial Emblem',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" width="80" height="80" fill="none"><circle cx="40" cy="40" r="30" stroke="#e8e2d5" stroke-width="1.8"/><polygon points="40,12 46,34 68,40 46,46 40,68 34,46 12,40 34,34" stroke="#c7a97b" stroke-width="1.6" fill="none"/><circle cx="40" cy="40" r="4" fill="#c7a97b"/></svg>',
  },
  {
    id: 'orn-colophon',
    name: 'Press Seal Frame',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" fill="none"><rect x="6" y="6" width="52" height="52" rx="10" stroke="#e8e2d5" stroke-width="2"/><path d="M18 22L32 26V44L18 40V22Z" stroke="#c7a97b" stroke-width="2" stroke-linejoin="round"/><path d="M46 22L32 26V44L46 40V22Z" stroke="#c7a97b" stroke-width="2" stroke-linejoin="round"/></svg>',
  },
  {
    id: 'orn-arch',
    name: 'Typographic Arch',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80" width="120" height="80" fill="none"><path d="M16 70V34A44 44 0 0 1 104 34V70" stroke="#c7a97b" stroke-width="1.8"/><line x1="10" y1="70" x2="110" y2="70" stroke="#c7a97b" stroke-width="1.4"/></svg>',
  },
  {
    id: 'orn-astrolabe',
    name: 'Celestial Astrolabe',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100" fill="none"><circle cx="50" cy="50" r="42" stroke="#c7a97b" stroke-width="1.5"/><circle cx="50" cy="50" r="30" stroke="#c7a97b" stroke-width="1" stroke-dasharray="3 3"/><ellipse cx="50" cy="50" rx="42" ry="16" transform="rotate(30 50 50)" stroke="#e8e2d5" stroke-width="1.1"/><ellipse cx="50" cy="50" rx="42" ry="16" transform="rotate(-30 50 50)" stroke="#e8e2d5" stroke-width="1.1"/><circle cx="50" cy="50" r="5" fill="#c7a97b"/></svg>',
  },
  {
    id: 'orn-laurel',
    name: 'Laurel Wreath',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 90" width="120" height="90" fill="none"><path d="M56 76C34 70 20 50 22 24" stroke="#c7a97b" stroke-width="1.8"/><path d="M64 76C86 70 100 50 98 24" stroke="#c7a97b" stroke-width="1.8"/><path d="M22 36c8-2 12-8 10-16-6 3-10 9-10 16zm2 16c8 0 14-5 14-13-7 1-12 6-14 13zm9 14c7 1 13-3 15-10-6 0-12 4-15 10z" fill="#c7a97b"/><path d="M98 36c-8-2-12-8-10-16 6 3 10 9 10 16zm-2 16c-8 0-14-5-14-13 7 1 12 6 14 13zm-9 14c-7 1-13-3-15-10 6 0 12 4 15 10z" fill="#c7a97b"/></svg>',
  },
  {
    id: 'orn-crest',
    name: 'Heraldic Shield Crest',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 96" width="80" height="96" fill="none"><path d="M14 14h52v34c0 20-26 34-26 34S14 68 14 48V14z" stroke="#c7a97b" stroke-width="2.2"/><path d="M22 22h36v25c0 14-18 24-18 24S22 61 22 47V22z" stroke="#e8e2d5" stroke-width="1.2"/><line x1="40" y1="22" x2="40" y2="71" stroke="#c7a97b" stroke-width="1.2"/><line x1="22" y1="42" x2="58" y2="42" stroke="#c7a97b" stroke-width="1.2"/></svg>',
  },
  {
    id: 'orn-sunburst',
    name: 'Art Deco Sunburst',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 70" width="120" height="70" fill="none"><path d="M10 60H110" stroke="#c7a97b" stroke-width="2"/><path d="M36 60a24 24 0 0 1 48 0" stroke="#c7a97b" stroke-width="1.8"/><line x1="60" y1="10" x2="60" y2="30" stroke="#c7a97b" stroke-width="1.8"/><line x1="32" y1="20" x2="44" y2="36" stroke="#c7a97b" stroke-width="1.5"/><line x1="88" y1="20" x2="76" y2="36" stroke="#c7a97b" stroke-width="1.5"/><line x1="16" y1="40" x2="34" y2="48" stroke="#e8e2d5" stroke-width="1.4"/><line x1="104" y1="40" x2="86" y2="48" stroke="#e8e2d5" stroke-width="1.4"/></svg>',
  },
  {
    id: 'orn-sprig',
    name: 'Botanical Sprig',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 110" width="80" height="110" fill="none"><path d="M40 98C38 66 42 38 40 12" stroke="#c7a97b" stroke-width="1.8"/><path d="M40 72c-14-4-20-12-18-22 10 2 16 10 18 22z" stroke="#c7a97b" stroke-width="1.4"/><path d="M40 54c14-4 20-12 18-22-10 2-16 10-18 22z" stroke="#c7a97b" stroke-width="1.4"/><path d="M40 36c-12-3-16-10-14-18 8 2 13 8 14 18z" fill="#c7a97b"/></svg>',
  },
  {
    id: 'orn-waxseal',
    name: 'Foil Wax Seal',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" width="80" height="80" fill="none"><circle cx="40" cy="40" r="28" stroke="#c7a97b" stroke-width="2.4"/><circle cx="40" cy="40" r="21" stroke="#c7a97b" stroke-width="1.2" stroke-dasharray="4 3"/><polygon points="40,25 44,35 55,35 46,42 49,53 40,46 31,53 34,42 25,35 36,35" stroke="#e8e2d5" stroke-width="1.4"/></svg>',
  },
  {
    id: 'orn-key',
    name: 'Library Key',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 48" width="120" height="48" fill="none"><circle cx="26" cy="24" r="14" stroke="#c7a97b" stroke-width="2.2"/><circle cx="26" cy="24" r="6" stroke="#c7a97b" stroke-width="1.4"/><line x1="40" y1="24" x2="108" y2="24" stroke="#c7a97b" stroke-width="2.2"/><path d="M88 24v12M100 24v10" stroke="#c7a97b" stroke-width="2.2"/></svg>',
  },
  {
    id: 'orn-crown',
    name: 'Sovereign Crown',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64" width="96" height="64" fill="none"><path d="M12 48L18 20L36 34L48 14L60 34L78 20L84 48H12Z" stroke="#c7a97b" stroke-width="2" stroke-linejoin="round"/><line x1="12" y1="54" x2="84" y2="54" stroke="#e8e2d5" stroke-width="1.8"/><circle cx="48" cy="10" r="3" fill="#c7a97b"/></svg>',
  },
  {
    id: 'orn-hourglass',
    name: 'Timepiece Hourglass',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 96" width="64" height="96" fill="none"><line x1="14" y1="12" x2="50" y2="12" stroke="#c7a97b" stroke-width="2.4"/><line x1="14" y1="84" x2="50" y2="84" stroke="#c7a97b" stroke-width="2.4"/><path d="M18 12c0 22 14 28 14 36s-14 14-14 36M46 12c0 22-14 28-14 36s14 14 14 36" stroke="#c7a97b" stroke-width="1.8"/></svg>',
  },
  {
    id: 'orn-moons',
    name: 'Lunar Cycle',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 44" width="180" height="44" fill="none"><circle cx="90" cy="22" r="14" stroke="#c7a97b" stroke-width="1.6" fill="#c7a97b" fill-opacity="0.25"/><path d="M52 10a12 12 0 1 0 0 24 9 12 0 0 1 0-24z" stroke="#c7a97b" stroke-width="1.5"/><path d="M128 10a12 12 0 1 1 0 24 9 12 0 0 0 0-24z" stroke="#c7a97b" stroke-width="1.5"/><circle cx="24" cy="22" r="5" stroke="#c7a97b" stroke-width="1.3"/><circle cx="156" cy="22" r="5" stroke="#c7a97b" stroke-width="1.3"/></svg>',
  },
  {
    id: 'orn-labyrinth',
    name: 'Corner Filigree Rule',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" width="80" height="80" fill="none"><path d="M10 70V10h60" stroke="#c7a97b" stroke-width="2.2"/><path d="M20 70V20h50" stroke="#c7a97b" stroke-width="1.2"/><rect x="10" y="10" width="16" height="16" stroke="#e8e2d5" stroke-width="1.4"/></svg>',
  },
  {
    id: 'orn-swords',
    name: 'Crossed Blades Crest',
    svgMarkup:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 84 84" width="84" height="84" fill="none"><line x1="16" y1="68" x2="68" y2="16" stroke="#e8e2d5" stroke-width="2.2"/><line x1="68" y1="68" x2="16" y2="16" stroke="#e8e2d5" stroke-width="2.2"/><line x1="14" y1="54" x2="30" y2="70" stroke="#c7a97b" stroke-width="2"/><line x1="70" y1="54" x2="54" y2="70" stroke="#c7a97b" stroke-width="2"/><polygon points="42,32 52,42 42,52 32,42" stroke="#c7a97b" stroke-width="1.6" fill="none"/></svg>',
  },
];

export function encodeSvgStringToDataUrl(svgString: string): string {
  const bytes = new TextEncoder().encode(svgString);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}

/**
 * Strips scripts, foreignObject, external <use>, event handlers, and javascript: URIs from SVG files.
 */
export function sanitizeSvgMarkup(rawSvg: string): string {
  if (!rawSvg || !rawSvg.trim()) {
    throw new Error('SVG file is empty.');
  }

  const trimmed = rawSvg.trim();
  if (!trimmed.toLowerCase().includes('<svg')) {
    throw new Error('Selected file does not contain a valid <svg> root element.');
  }

  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(trimmed, 'image/svg+xml');
    const root = doc.documentElement;
    if (!root || root.tagName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) {
      throw new Error('Malformed SVG XML structure.');
    }

    const blockedTags = new Set([
      'script',
      'foreignobject',
      'iframe',
      'object',
      'embed',
      'link',
      'meta',
      'style',
      'animate',
      'animatemotion',
      'animatetransform',
      'set',
      'a',
      'audio',
      'video',
      'handler',
    ]);
    const allNodes = Array.from(root.querySelectorAll('*'));
    for (const node of allNodes) {
      const tag = node.tagName.toLowerCase();
      if (blockedTags.has(tag)) {
        node.remove();
        continue;
      }
      for (const attr of Array.from(node.attributes)) {
        const lname = attr.name.toLowerCase();
        const lval = attr.value.trim().toLowerCase();
        if (lname.startsWith('on')) {
          node.removeAttribute(attr.name);
        } else if (lname === 'href' || lname === 'xlink:href' || lname === 'src' || lname === 'action' || lname === 'formaction') {
          const safeInternalRef = tag === 'use' && lval.startsWith('#');
          const safeRasterDataUrl =
            tag === 'image' && /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(lval);
          if (!safeInternalRef && !safeRasterDataUrl) {
            node.removeAttribute(attr.name);
          }
        } else if (
          lname === 'style' &&
          (lval.includes('url(') || lval.includes('expression(') || lval.includes('@import') || lval.includes('behavior'))
        ) {
          node.removeAttribute(attr.name);
        } else if (lval.includes('javascript:') || lval.includes('vbscript:') || lval.includes('data:text/html')) {
          node.removeAttribute(attr.name);
        }
      }
    }

    for (const rootAttr of Array.from(root.attributes)) {
      if (rootAttr.name.toLowerCase().startsWith('on')) {
        root.removeAttribute(rootAttr.name);
      }
    }
    return new XMLSerializer().serializeToString(root);
  }

  // Fallback sanitizer in non-DOM runtimes (e.g. unit test node environment)
  return trimmed
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<\/?(?:animate(?:Motion|Transform)?|set|a|iframe|object|embed|link|meta|audio|video|handler)\b[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(?:xlink:)?href\s*=\s*(?:"\s*(?:https?:[^"]*|data:(?!image\/(?:png|jpeg|jpg|webp|gif);base64,)[^"]*|javascript:[^"]*|vbscript:[^"]*)"|'\s*(?:https?:[^']*|data:(?!image\/(?:png|jpeg|jpg|webp|gif);base64,)[^']*|javascript:[^']*|vbscript:[^']*)')/gi, '')
    .replace(/javascript\s*:|vbscript\s*:|data\s*:\s*text\/html/gi, '');
}

export async function sanitizeAndEncodeSvgFile(file: File): Promise<string> {
  const raw = await file.text();
  const clean = sanitizeSvgMarkup(raw);
  return encodeSvgStringToDataUrl(clean);
}

export function createGraphicLayerFromDataUrl(
  face: CoverFaceId,
  name: string,
  dataUrl: string,
  kind: 'svg' | 'image',
): CoverGraphicLayer {
  return {
    id: newId('cgl'),
    face,
    name: name.replace(/\.(svg|png|jpe?g|webp)$/i, '').slice(0, 40) || 'Graphic',
    dataUrl,
    xPct: 50,
    yPct: face === 'spine' ? 50 : 62,
    widthPct: face === 'spine' ? 58 : kind === 'svg' ? 28 : 42,
    rotationDeg: 0,
    opacity: 1,
    kind,
    visible: true,
    locked: false,
    flipX: false,
    flipY: false,
    brightnessPct: 100,
    contrastPct: 100,
    blurPx: 0,
  };
}

export function createShapeLayer(
  face: CoverFaceId,
  shape: CoverShapeKind,
  accentColor = '#c7a97b',
): CoverShapeLayer {
  const names: Record<CoverShapeKind, string> = {
    rect: 'Rectangle',
    'rounded-rect': 'Rounded Box',
    circle: 'Circle / Seal',
    triangle: 'Triangle',
    arrow: 'Arrow',
    star: 'Star',
    polygon: 'Hexagon',
    line: 'Rule Line',
    frame: 'Border Frame',
    badge: 'Edition Pill',
    diamond: 'Diamond Crest',
    octagon: 'Octagon Medallion',
    arch: 'Cathedral Arch',
    'double-frame': 'Double Foil Frame',
    plaque: 'Notched Plaque',
    ribbon: 'Banner Ribbon',
    wave: 'Editorial Wave',
    crescent: 'Crescent Moon',
    cross: 'Swiss Cross',
    burst: 'Sunburst Seal',
    shield: 'Heraldic Shield',
    parallelogram: 'Angled Slash',
  };
  const isLine = shape === 'line';
  const isCircle = shape === 'circle';
  const isFrame = shape === 'frame' || shape === 'double-frame' || shape === 'arch' || shape === 'plaque';
  const isBadge = shape === 'badge' || shape === 'ribbon';
  const isArrow = shape === 'arrow';
  const isStarOrPoly =
    shape === 'star' ||
    shape === 'polygon' ||
    shape === 'triangle' ||
    shape === 'diamond' ||
    shape === 'octagon' ||
    shape === 'crescent' ||
    shape === 'cross' ||
    shape === 'burst' ||
    shape === 'shield';
  return {
    id: newId('csl'),
    face,
    name: names[shape],
    shape,
    xPct: 50,
    yPct: isBadge ? 18 : shape === 'wave' ? 78 : 52,
    widthPct: isFrame ? 84 : shape === 'wave' ? 100 : isCircle ? 26 : isLine ? 62 : isBadge ? 42 : isArrow ? 42 : isStarOrPoly ? 26 : 48,
    heightPct: isFrame ? 86 : shape === 'wave' ? 28 : isCircle ? 18 : isLine ? 1.5 : isBadge ? 8 : isArrow ? 14 : isStarOrPoly ? 18 : 22,
    fillColor: isFrame || isLine ? 'transparent' : accentColor,
    strokeColor: accentColor,
    strokeWidth: isFrame || isLine ? 2 : 0,
    strokeDash: 'solid',
    cornerRadius: isCircle ? 999 : isBadge ? 999 : shape === 'rounded-rect' ? 14 : 0,
    starPoints: shape === 'burst' ? 12 : shape === 'star' ? 5 : undefined,
    starInnerRatio: shape === 'burst' ? 0.68 : shape === 'star' ? 0.42 : undefined,
    polygonSides: shape === 'polygon' ? 6 : undefined,
    rotationDeg: 0,
    opacity: isFrame || isLine ? 0.9 : 0.35,
    visible: true,
    locked: false,
    zIndex: 20,
  };
}

export function createTextLayer(
  face: CoverFaceId,
  text = 'Custom Display Copy',
  color = '#f2ede2',
): CoverTextLayer {
  return {
    id: newId('ctl'),
    face,
    name: text.slice(0, 26) || 'Text Layer',
    text,
    xPct: 50,
    yPct: 58,
    fontSize: 16,
    color,
    align: 'center',
    fontWeight: '500',
    italic: false,
    uppercase: false,
    letterSpacingEm: 0.02,
    lineHeight: 1.25,
    strokeColor: '#000000',
    strokeWidth: 0,
    shadowBlur: 0,
    rotationDeg: 0,
    opacity: 1,
    visible: true,
    locked: false,
  };
}

export function createPathLayer(
  face: CoverFaceId,
  points: CoverPathPoint[],
  options: {
    name?: string;
    closed?: boolean;
    strokeColor?: string;
    strokeWidth?: number;
    fillColor?: string;
    opacity?: number;
    blendMode?: CoverBlendMode;
  } = {},
): CoverPathLayer {
  return {
    id: newId('cpl'),
    face,
    name: options.name ?? 'Vector Path',
    points,
    closed: Boolean(options.closed),
    strokeColor: options.strokeColor ?? '#c7a97b',
    strokeWidth: options.strokeWidth ?? 3,
    fillColor: options.fillColor ?? 'transparent',
    opacity: options.opacity ?? 1,
    blendMode: options.blendMode ?? 'normal',
    rotationDeg: 0,
    visible: true,
    locked: false,
  };
}

export function createCoverVariantSnapshot(cover: BookCoverConfig): Omit<BookCoverConfig, 'variants' | 'comments'> {
  const { variants: _v, comments: _c, ...rest } = structuredClone(cover);
  return rest;
}

export function loadImageUrlAsDataUrl(rawUrl: string, maxDimension = 1400): Promise<string> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return Promise.reject(new Error('Enter an HTTPS image URL or data:image URI first.'));
  }
  if (trimmed.startsWith('data:image/')) {
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) {
      return Promise.resolve(trimmed);
    }
    if (/^data:image\/svg\+xml;base64,/i.test(trimmed)) {
      try {
        const b64 = trimmed.slice(trimmed.indexOf(',') + 1).replace(/\s+/g, '');
        const binary = atob(b64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
          bytes[i] = binary.charCodeAt(i);
        }
        const decodedSvg = new TextDecoder().decode(bytes);
        const cleanSvg = sanitizeSvgMarkup(decodedSvg);
        return Promise.resolve(encodeSvgStringToDataUrl(cleanSvg));
      } catch {
        return Promise.reject(new Error('Blocked malformed or unsafe SVG data URI.'));
      }
    }
    return Promise.reject(new Error('Only safe PNG, JPEG, WebP, GIF, or SVG data URIs are allowed.'));
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return Promise.reject(new Error('Invalid URL format. Include https:// at the start.'));
  }
  if (parsed.protocol !== 'https:') {
    return Promise.reject(new Error('Only secure https:// image URLs can be embedded into covers.'));
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round((img.width || 600) * scale));
        const h = Math.max(1, Math.round((img.height || 900) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas 2D context unavailable for encoding pasted image.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        reject(new Error('Remote image server blocks canvas pixel export (missing CORS header). Download the file and upload it directly instead.'));
      }
    };
    img.onerror = () =>
      reject(new Error('Could not load image from that URL. Check the link or download the image to upload directly.'));
    img.src = parsed.toString();
  });
}

export function snapValueToGrid(valuePct: number, gridStepPct = 4, enabled = true): number {
  if (!enabled || gridStepPct <= 0) return Math.round(valuePct * 10) / 10;
  return Math.round(valuePct / gridStepPct) * gridStepPct;
}

export function computeSmartAlignSnap(
  xPct: number,
  yPct: number,
  options: { snapGrid?: boolean; gridStepPct?: number; magneticThreshold?: number } = {},
): { xPct: number; yPct: number; guideX: number | null; guideY: number | null } {
  const threshold = options.magneticThreshold ?? 1.8;
  let outX = options.snapGrid ? snapValueToGrid(xPct, options.gridStepPct ?? 4, true) : Math.round(xPct);
  let outY = options.snapGrid ? snapValueToGrid(yPct, options.gridStepPct ?? 4, true) : Math.round(yPct);
  let guideX: number | null = null;
  let guideY: number | null = null;

  for (const anchor of [50, 25, 75]) {
    if (Math.abs(xPct - anchor) <= threshold) {
      outX = anchor;
      guideX = anchor;
      break;
    }
  }
  for (const anchor of [50, 25, 75]) {
    if (Math.abs(yPct - anchor) <= threshold) {
      outY = anchor;
      guideY = anchor;
      break;
    }
  }
  return { xPct: outX, yPct: outY, guideX, guideY };
}

export interface ResolvedFaceBackdrop {
  baseColor: string;
  bgMode: 'solid' | 'linear-gradient' | 'radial-gradient';
  gradientEnd: string;
  gradientAngle: number;
  imageDataUrl: string;
  overlayOpacity: number;
  brightnessPct: number;
  contrastPct: number;
  saturationPct: number;
  blurPx: number;
  vignettePct: number;
}

export function resolveFaceBackdrop(cover: BookCoverConfig, face: CoverFaceId): ResolvedFaceBackdrop {
  const scope = cover.bgApplyScope ?? 'all';
  const inheritAll = scope === 'all';
  let baseColor = cover.backgroundColor;
  let bgMode = cover.bgMode ?? 'solid';
  let gradientEnd = cover.bgGradientEnd || cover.accentColor || '#1e2432';
  let imageDataUrl = cover.backgroundImageDataUrl || '';

  if (face === 'back' || face === 'front-flap' || face === 'back-flap') {
    baseColor = cover.backBackgroundColor || cover.backgroundColor;
    bgMode = cover.backBgMode ?? (inheritAll || scope === 'back' ? cover.bgMode ?? 'solid' : 'solid');
    gradientEnd = cover.backBgGradientEnd || (inheritAll || scope === 'back' ? cover.bgGradientEnd || cover.accentColor || '#1e2432' : baseColor);
    imageDataUrl =
      cover.backBackgroundImageDataUrl ||
      (inheritAll || scope === 'back' ? cover.backgroundImageDataUrl || '' : '');
  } else if (face === 'spine') {
    baseColor = cover.spineBackgroundColor || cover.backgroundColor;
    bgMode = cover.spineBgMode ?? (inheritAll || scope === 'spine' ? cover.bgMode ?? 'solid' : 'solid');
    gradientEnd = cover.spineBgGradientEnd || (inheritAll || scope === 'spine' ? cover.bgGradientEnd || cover.accentColor || '#1e2432' : baseColor);
    imageDataUrl =
      cover.spineBackgroundImageDataUrl ||
      (inheritAll || scope === 'spine' ? cover.backgroundImageDataUrl || '' : '');
  }

  return {
    baseColor,
    bgMode,
    gradientEnd,
    gradientAngle: cover.bgGradientAngle ?? 155,
    imageDataUrl,
    overlayOpacity: Math.max(0, Math.min(0.9, cover.imageOverlayOpacity ?? 0.45)),
    brightnessPct: cover.bgBrightnessPct ?? 100,
    contrastPct: cover.bgContrastPct ?? 100,
    saturationPct: cover.bgSaturationPct ?? 100,
    blurPx: cover.bgBlurPx ?? 0,
    vignettePct: cover.bgVignettePct ?? 0,
  };
}

export function computeCoverBackgroundCss(cover: BookCoverConfig, baseColor: string, face: CoverFaceId = 'front'): string {
  const bd = resolveFaceBackdrop(cover, face);
  const col = baseColor || bd.baseColor;
  if (bd.bgMode === 'linear-gradient') {
    return `linear-gradient(${bd.gradientAngle}deg, ${col}, ${bd.gradientEnd})`;
  }
  if (bd.bgMode === 'radial-gradient') {
    return `radial-gradient(circle at 50% 35%, ${bd.gradientEnd}, ${col})`;
  }
  return col;
}

export function defaultCoverBarcode(project?: BookProject): CoverBarcodeConfig {
  return {
    visible: true,
    face: 'back',
    kind: 'isbn-13',
    codeText: project?.publishing?.isbn?.trim() || '978-0-306-40615-7',
    priceAddon: '51999',
    qrUrl: 'https://quillvibe.jhonrey.com',
    labelText: '',
    showText: true,
    fontSize: 9,
    xPct: 74,
    yPct: 87,
    widthPct: 34,
    heightPct: 12,
    rotationDeg: 0,
    opacity: 1,
    barColor: '#111111',
    bgColor: '#ffffff',
    transparentBg: false,
    borderColor: '#d4d4d8',
    borderWidth: 0,
    cornerRadius: 3,
    paddingPx: 6,
    locked: false,
    zIndex: 15,
  };
}

export function defaultFaceElements(): NonNullable<BookCoverConfig['faceElements']> {
  return {
    'back-headline': { xPct: 50, yPct: 15, widthPct: 80, fontSize: 18, align: 'left', visible: true, fontWeight: '600', zIndex: 10 },
    'back-blurb': { xPct: 50, yPct: 40, widthPct: 80, fontSize: 13, align: 'left', visible: true, lineHeight: 1.55, zIndex: 11 },
    'author-bio': { xPct: 50, yPct: 68, widthPct: 80, fontSize: 11.5, align: 'left', visible: true, lineHeight: 1.5, zIndex: 12 },
    'spine-title': { xPct: 50, yPct: 50, widthPct: 82, fontSize: 12, align: 'center', visible: true, fontWeight: '600', zIndex: 10 },
    'front-flap': { xPct: 50, yPct: 45, widthPct: 80, fontSize: 11.5, align: 'left', visible: true, lineHeight: 1.55, zIndex: 10 },
    'back-flap': { xPct: 50, yPct: 45, widthPct: 80, fontSize: 11.5, align: 'left', visible: true, lineHeight: 1.55, zIndex: 10 },
  };
}

export function buildScannerCodeSvgMarkup(cfg: CoverBarcodeConfig): string {
  const pad = Math.max(0, Math.min(18, cfg.paddingPx ?? 6));
  const bg = cfg.transparentBg ? 'none' : escapeXml(cfg.bgColor || '#ffffff');
  const ink = escapeXml(cfg.barColor || '#111111');
  const borderCol = escapeXml(cfg.borderColor || '#d4d4d8');
  const borderW = Math.max(0, Math.min(6, cfg.borderWidth ?? 0));
  const rx = Math.max(0, Math.min(20, cfg.cornerRadius ?? 3));
  const label = (cfg.labelText || '').trim();
  const code = (cfg.codeText || '978-0-306-40615-7').trim();
  const price = (cfg.priceAddon || '51999').replace(/[^0-9]/g, '').padEnd(5, '0').slice(0, 5) || '51999';
  const textSz = Math.max(7, Math.min(16, cfg.fontSize ?? 9));

  if (cfg.kind === 'qr-code') {
    const size = 160;
    const payload = (cfg.qrUrl || cfg.codeText || 'https://quillvibe.jhonrey.com').trim();
    const matrix = encodeQrMatrix(payload);
    const quietModules = 2;
    const grid = matrix.size + quietModules * 2;
    const inner = size - pad * 2;
    const textSpace = cfg.showText || label ? textSz + 7 : 0;
    const modArea = Math.max(48, inner - textSpace);
    const cell = modArea / grid;
    const ox = (size - modArea) / 2;
    const oy = pad;

    // Merge horizontal dark runs per row into crisp rectangles so there are zero anti-alias hairlines
    const cells: string[] = [];
    for (let r = 0; r < matrix.size; r++) {
      let c = 0;
      while (c < matrix.size) {
        if (!matrix.modules[r][c]) {
          c++;
          continue;
        }
        const startC = c;
        while (c < matrix.size && matrix.modules[r][c]) c++;
        const x = (ox + (quietModules + startC) * cell).toFixed(2);
        const y = (oy + (quietModules + r) * cell).toFixed(2);
        const rw = ((c - startC) * cell).toFixed(2);
        const rh = (cell + 0.04).toFixed(2);
        cells.push(`<rect x="${x}" y="${y}" width="${rw}" height="${rh}" fill="${ink}" />`);
      }
    }

    const caption = label || (cfg.showText ? payload.slice(0, 32) : '');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" shape-rendering="crispEdges">
      <rect x="${borderW / 2}" y="${borderW / 2}" width="${size - borderW}" height="${size - borderW}" rx="${rx}" fill="${bg}" ${borderW > 0 ? `stroke="${borderCol}" stroke-width="${borderW}"` : ''} shape-rendering="geometricPrecision" />
      ${cells.join('')}
      ${caption ? `<text x="${size / 2}" y="${size - pad - 1}" text-anchor="middle" fill="${ink}" font-family="ui-monospace, monospace" font-size="${textSz}" shape-rendering="geometricPrecision">${escapeXml(caption)}</text>` : ''}
    </svg>`;
  }

  // Linear barcodes: isbn-13, isbn-13-price, code-128
  const w = cfg.kind === 'isbn-13-price' ? 256 : 208;
  const h = 96;
  const topLabelH = label || cfg.kind !== 'code-128' ? textSz + 4 : 0;
  const botTextH = cfg.showText ? textSz + 5 : 0;
  const barY = pad + topLabelH + 2;
  const barH = Math.max(24, h - pad * 2 - topLabelH - botTextH - 4);
  const bars: string[] = [];

  if (cfg.kind === 'code-128') {
    const bits = encodeCode128BBits(code);
    const quietX = pad + 8;
    const mainW = w - quietX * 2;
    const mw = mainW / bits.length;
    let i = 0;
    while (i < bits.length) {
      if (bits[i] !== 1) {
        i++;
        continue;
      }
      const start = i;
      while (i < bits.length && bits[i] === 1) i++;
      bars.push(
        `<rect x="${(quietX + start * mw).toFixed(2)}" y="${barY}" width="${((i - start) * mw).toFixed(2)}" height="${barH}" fill="${ink}" />`,
      );
    }
    const topHeading = label;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" shape-rendering="crispEdges">
      <rect x="${borderW / 2}" y="${borderW / 2}" width="${w - borderW}" height="${h - borderW}" rx="${rx}" fill="${bg}" ${borderW > 0 ? `stroke="${borderCol}" stroke-width="${borderW}"` : ''} shape-rendering="geometricPrecision" />
      ${topHeading ? `<text x="${w / 2}" y="${pad + textSz - 1}" text-anchor="middle" fill="${ink}" font-family="ui-monospace, monospace" font-size="${textSz}" font-weight="600" shape-rendering="geometricPrecision">${escapeXml(topHeading)}</text>` : ''}
      ${bars.join('')}
      ${cfg.showText ? `<text x="${w / 2}" y="${h - pad - 1}" text-anchor="middle" fill="${ink}" font-family="ui-monospace, monospace" font-size="${textSz}" shape-rendering="geometricPrecision">${escapeXml(code)}</text>` : ''}
    </svg>`;
  }

  // Real ISO/IEC 15420 EAN-13 / ISBN-13 with optional EAN-5 price add-on
  const isbn = normalizeIsbn13(code);
  const patternBits = encodeEan13Bits(isbn.digits13);
  const leftQuiet = pad + 12;
  const addonGap = cfg.kind === 'isbn-13-price' ? 62 : 8;
  const mainW = w - leftQuiet - pad - addonGap;
  const mw = mainW / patternBits.length;

  let bIdx = 0;
  while (bIdx < patternBits.length) {
    if (patternBits[bIdx] !== 1) {
      bIdx++;
      continue;
    }
    const start = bIdx;
    while (bIdx < patternBits.length && patternBits[bIdx] === 1) bIdx++;
    const mid = (start + bIdx - 1) / 2;
    const isGuard = mid < 3 || (mid >= 45 && mid < 50) || mid >= patternBits.length - 3;
    const bh = isGuard && cfg.showText ? barH + 5 : barH;
    bars.push(
      `<rect x="${(leftQuiet + start * mw).toFixed(2)}" y="${barY}" width="${((bIdx - start) * mw).toFixed(2)}" height="${bh}" fill="${ink}" />`,
    );
  }

  const bottomTextEls: string[] = [];
  if (cfg.showText) {
    const numY = barY + barH + textSz + 1;
    const firstDigit = isbn.digits13[0];
    const left6 = isbn.digits13.slice(1, 7);
    const right6 = isbn.digits13.slice(7, 13);
    bottomTextEls.push(
      `<text x="${(leftQuiet - 4).toFixed(2)}" y="${numY}" text-anchor="end" fill="${ink}" font-family="ui-monospace, monospace" font-size="${textSz}" font-weight="600" shape-rendering="geometricPrecision">${firstDigit}</text>`,
      `<text x="${(leftQuiet + 24 * mw).toFixed(2)}" y="${numY}" text-anchor="middle" fill="${ink}" font-family="ui-monospace, monospace" font-size="${textSz}" letter-spacing="1.1" shape-rendering="geometricPrecision">${left6}</text>`,
      `<text x="${(leftQuiet + 71 * mw).toFixed(2)}" y="${numY}" text-anchor="middle" fill="${ink}" font-family="ui-monospace, monospace" font-size="${textSz}" letter-spacing="1.1" shape-rendering="geometricPrecision">${right6}</text>`,
    );
  }

  if (cfg.kind === 'isbn-13-price') {
    const addonX = leftQuiet + mainW + 9;
    const addonW = w - pad - addonX - 3;
    const addonBits = encodeEan5AddonBits(price);
    const amw = addonW / addonBits.length;
    const addonBarH = Math.max(16, barH - textSz - 2);
    let aIdx = 0;
    while (aIdx < addonBits.length) {
      if (addonBits[aIdx] !== 1) {
        aIdx++;
        continue;
      }
      const start = aIdx;
      while (aIdx < addonBits.length && addonBits[aIdx] === 1) aIdx++;
      bars.push(
        `<rect x="${(addonX + start * amw).toFixed(2)}" y="${barY + textSz + 2}" width="${((aIdx - start) * amw).toFixed(2)}" height="${addonBarH}" fill="${ink}" />`,
      );
    }
    bars.push(
      `<text x="${(addonX + addonW / 2).toFixed(2)}" y="${barY + textSz - 1}" text-anchor="middle" fill="${ink}" font-family="ui-monospace, monospace" font-size="${Math.max(7, textSz - 1)}" shape-rendering="geometricPrecision">${escapeXml(price)}</text>`,
    );
  }

  const topHeading = label || `ISBN ${formatIsbn13Display(code, isbn.digits13)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" shape-rendering="crispEdges">
    <rect x="${borderW / 2}" y="${borderW / 2}" width="${w - borderW}" height="${h - borderW}" rx="${rx}" fill="${bg}" ${borderW > 0 ? `stroke="${borderCol}" stroke-width="${borderW}"` : ''} shape-rendering="geometricPrecision" />
    ${topHeading ? `<text x="${w / 2}" y="${pad + textSz - 1}" text-anchor="middle" fill="${ink}" font-family="ui-monospace, monospace" font-size="${textSz}" font-weight="600" shape-rendering="geometricPrecision">${escapeXml(topHeading)}</text>` : ''}
    ${bars.join('')}
    ${bottomTextEls.join('')}
  </svg>`;
}

function formatIsbn13Display(rawCode: string, digits13: string): string {
  const trimmed = rawCode.trim();
  if (/^97[89][-\s0-9]{10,16}$/.test(trimmed)) return trimmed;
  return `${digits13.slice(0, 3)}-${digits13.slice(3, 4)}-${digits13.slice(4, 7)}-${digits13.slice(7, 12)}-${digits13.slice(12, 13)}`;
}

export function buildTemplateDecorations(
  templateId: CoverTemplateId,
  accent: string,
  textCol: string,
  bgCol = '#0d0f14',
): {
  shapeLayers: CoverShapeLayer[];
  graphicLayers: CoverGraphicLayer[];
  pathLayers: CoverPathLayer[];
  textLayers: CoverTextLayer[];
} {
  const shapeLayers: CoverShapeLayer[] = [];
  const graphicLayers: CoverGraphicLayer[] = [];
  const pathLayers: CoverPathLayer[] = [];
  const textLayers: CoverTextLayer[] = [];

  const recolorOrn = (idx: number): string =>
    (BUILT_IN_COVER_ORNAMENTS[idx]?.svgMarkup ?? '')
      .replace(/#c7a97b/gi, accent)
      .replace(/#e8e2d5/gi, textCol);

  const addOrnament = (
    face: CoverFaceId,
    name: string,
    svg: string,
    xPct: number,
    yPct: number,
    widthPct: number,
    zIndex = 5,
    opacity = 0.92,
  ) => {
    if (!svg) return;
    graphicLayers.push({
      id: newId('tplg'),
      face,
      name,
      dataUrl: encodeSvgStringToDataUrl(svg),
      xPct,
      yPct,
      widthPct,
      rotationDeg: 0,
      opacity,
      kind: 'svg',
      visible: true,
      locked: false,
      zIndex,
      templateSeeded: true,
    });
  };

  const addShape = (face: CoverFaceId, shape: CoverShapeKind, name: string, patch: Partial<CoverShapeLayer>) => {
    shapeLayers.push({
      ...createShapeLayer(face, shape, accent),
      id: newId('tpls'),
      name,
      templateSeeded: true,
      zIndex: patch.zIndex ?? 2,
      ...patch,
    });
  };

  const addPath = (
    face: CoverFaceId,
    name: string,
    points: CoverPathPoint[],
    options: Partial<CoverPathLayer>,
  ) => {
    const p: CoverPathLayer = {
      ...createPathLayer(face, points, {
        name,
        closed: options.closed,
        strokeColor: options.strokeColor,
        strokeWidth: options.strokeWidth,
        fillColor: options.fillColor,
        opacity: options.opacity,
        blendMode: options.blendMode,
      }),
      ...options,
      name,
      id: newId('tplp'),
      zIndex: options.zIndex ?? 3,
      templateSeeded: true,
    };
    pathLayers.push(p);
  };

  const addLabel = (
    face: CoverFaceId,
    name: string,
    text: string,
    xPct: number,
    yPct: number,
    patch: Partial<CoverTextLayer> = {},
  ) => {
    textLayers.push({
      ...createTextLayer(face, text, textCol),
      id: newId('tplt'),
      name,
      xPct,
      yPct,
      fontSize: 10.5,
      letterSpacingEm: 0.16,
      uppercase: true,
      fontWeight: '600',
      opacity: 0.85,
      zIndex: 14,
      ...patch,
      templateSeeded: true,
    });
  };

  if (templateId === 'blank') {
    return { shapeLayers, graphicLayers, pathLayers, textLayers };
  }

  if (templateId === 'obsidian-foil') {
    addShape('front', 'double-frame', 'Gilded Outer Plate', { xPct: 50, yPct: 50, widthPct: 86, heightPct: 88, fillColor: 'transparent', strokeColor: accent, strokeWidth: 1.8, opacity: 0.88, zIndex: 2 });
    addShape('front', 'circle', 'Medallion Halo', { xPct: 50, yPct: 60, widthPct: 40, heightPct: 26.5, fillColor: accent, strokeColor: accent, strokeWidth: 1.2, opacity: 0.12, zIndex: 2 });
    addOrnament('front', 'Foil Divider Rule', recolorOrn(0), 50, 51, 44, 5);
    addOrnament('front', 'Press Compass Crest', recolorOrn(1), 50, 62, 22, 6);
    addPath('front', 'Bottom Brass Filigree Arc', [
      { xPct: 16, yPct: 89, pointType: 'smooth', outXPct: 38, outYPct: 86 },
      { xPct: 50, yPct: 87.5, pointType: 'smooth', inXPct: 38, inYPct: 87.5, outXPct: 62, outYPct: 87.5 },
      { xPct: 84, yPct: 89, pointType: 'smooth', inXPct: 62, inYPct: 86 },
    ], { closed: false, strokeColor: accent, strokeWidth: 1.4, fillColor: 'transparent', opacity: 0.72, zIndex: 4 });
    addShape('back', 'frame', 'Back Foil Rule', { xPct: 50, yPct: 50, widthPct: 86, heightPct: 88, fillColor: 'transparent', strokeColor: accent, strokeWidth: 1.4, opacity: 0.52, zIndex: 2 });
    addShape('spine', 'line', 'Spine Brass Band', { xPct: 50, yPct: 14, widthPct: 68, heightPct: 0.8, fillColor: accent, strokeColor: accent, strokeWidth: 2, opacity: 0.85, zIndex: 4 });
  } else if (templateId === 'ivory-classic') {
    addShape('front', 'rect', 'Archival Side Margin', { xPct: 4, yPct: 50, widthPct: 10, heightPct: 104, fillColor: accent, strokeWidth: 0, opacity: 0.92, zIndex: 1 });
    addShape('front', 'double-frame', 'Classic Paper Border', { xPct: 53, yPct: 50, widthPct: 80, heightPct: 88, fillColor: 'transparent', strokeColor: accent, strokeWidth: 1.6, opacity: 0.78, zIndex: 2 });
    addOrnament('front', 'Classic Divider', recolorOrn(0), 53, 50, 42, 5);
    addOrnament('front', 'Editorial Bookplate', recolorOrn(2), 53, 62, 20, 5);
    addShape('back', 'rect', 'Back Spine Margin', { xPct: 96, yPct: 50, widthPct: 10, heightPct: 104, fillColor: accent, strokeWidth: 0, opacity: 0.92, zIndex: 1 });
    addShape('back', 'frame', 'Back Paper Border', { xPct: 47, yPct: 50, widthPct: 80, heightPct: 88, fillColor: 'transparent', strokeColor: accent, strokeWidth: 1.4, opacity: 0.55, zIndex: 2 });
  } else if (templateId === 'art-deco-arch') {
    addShape('front', 'arch', 'Cathedral Arch Outer', { xPct: 50, yPct: 51, widthPct: 84, heightPct: 88, fillColor: 'transparent', strokeColor: accent, strokeWidth: 2.4, opacity: 0.92, zIndex: 2 });
    addShape('front', 'arch', 'Cathedral Arch Inner', { xPct: 50, yPct: 52, widthPct: 76, heightPct: 81, fillColor: accent, strokeColor: accent, strokeWidth: 1, opacity: 0.08, zIndex: 2 });
    addPath('front', 'Deco Horizon Fan', [
      { xPct: 14, yPct: 68, pointType: 'corner' },
      { xPct: 50, yPct: 56, pointType: 'smooth', inXPct: 32, inYPct: 56, outXPct: 68, outYPct: 56 },
      { xPct: 86, yPct: 68, pointType: 'corner' },
      { xPct: 86, yPct: 92, pointType: 'corner' },
      { xPct: 14, yPct: 92, pointType: 'corner' },
    ], { closed: true, strokeColor: accent, strokeWidth: 1.5, fillColor: accent, gradientMode: 'linear', gradientEndColor: bgCol, gradientAngle: 180, opacity: 0.22, zIndex: 2 });
    addOrnament('front', 'Sunburst Crest', recolorOrn(7), 50, 21, 34, 5);
    addOrnament('front', 'Deco Divider', recolorOrn(0), 50, 54, 44, 5);
    addShape('back', 'arch', 'Back Deco Arch', { xPct: 50, yPct: 51, widthPct: 84, heightPct: 88, fillColor: 'transparent', strokeColor: accent, strokeWidth: 1.5, opacity: 0.5, zIndex: 2 });
  } else if (templateId === 'celestial-astrolabe') {
    addShape('front', 'circle', 'Cosmic Nebula Glow', { xPct: 50, yPct: 58, widthPct: 66, heightPct: 44, fillColor: accent, gradientEndColor: bgCol, strokeWidth: 0, opacity: 0.14, zIndex: 1 });
    addPath('front', 'Elliptical Orbit Ring', [
      { xPct: 10, yPct: 62, pointType: 'smooth', inXPct: 14, inYPct: 50, outXPct: 16, outYPct: 73 },
      { xPct: 54, yPct: 70, pointType: 'smooth', inXPct: 32, inYPct: 72, outXPct: 76, outYPct: 68 },
      { xPct: 90, yPct: 54, pointType: 'smooth', inXPct: 92, inYPct: 63, outXPct: 82, outYPct: 45 },
      { xPct: 46, yPct: 47, pointType: 'smooth', inXPct: 68, inYPct: 45, outXPct: 24, outYPct: 49 },
    ], { closed: true, strokeColor: accent, strokeWidth: 1.3, strokeDash: 'dashed', fillColor: 'transparent', opacity: 0.72, zIndex: 3 });
    addShape('front', 'double-frame', 'Starlit Margin', { xPct: 50, yPct: 50, widthPct: 88, heightPct: 90, fillColor: 'transparent', strokeColor: accent, strokeWidth: 1.3, opacity: 0.62, zIndex: 2 });
    addOrnament('front', 'Astrolabe Ring', recolorOrn(4), 50, 58, 38, 5);
    addOrnament('front', 'Lunar Phase Band', recolorOrn(13), 50, 19, 44, 5);
    addShape('back', 'frame', 'Back Starlit Rule', { xPct: 50, yPct: 50, widthPct: 88, heightPct: 90, fillColor: 'transparent', strokeColor: accent, strokeWidth: 1.2, opacity: 0.45, zIndex: 2 });
  } else if (templateId === 'botanical-emblem') {
    addPath('front', 'Botanical Rolling Hills', [
      { xPct: -6, yPct: 76, pointType: 'smooth', outXPct: 24, outYPct: 69 },
      { xPct: 48, yPct: 74, pointType: 'smooth', inXPct: 28, inYPct: 70, outXPct: 72, outYPct: 78 },
      { xPct: 106, yPct: 72, pointType: 'smooth', inXPct: 84, inYPct: 77 },
      { xPct: 106, yPct: 105, pointType: 'corner' },
      { xPct: -6, yPct: 105, pointType: 'corner' },
    ], { closed: true, strokeColor: accent, strokeWidth: 1.5, fillColor: accent, opacity: 0.18, zIndex: 2 });
    addShape('front', 'frame', 'Garden Rule Border', { xPct: 50, yPct: 50, widthPct: 86, heightPct: 88, fillColor: 'transparent', strokeColor: accent, strokeWidth: 1.6, opacity: 0.74, zIndex: 2 });
    addShape('front', 'circle', 'Pressed Leaf Oval', { xPct: 50, yPct: 57, widthPct: 44, heightPct: 29, fillColor: 'transparent', strokeColor: accent, strokeWidth: 1.3, opacity: 0.52, zIndex: 3 });
    addOrnament('front', 'Laurel Wreath', recolorOrn(5), 50, 57, 34, 5);
    addOrnament('front', 'Botanical Sprig', recolorOrn(8), 50, 57, 15, 6);
    addShape('back', 'frame', 'Back Botanical Frame', { xPct: 50, yPct: 50, widthPct: 86, heightPct: 88, fillColor: 'transparent', strokeColor: accent, strokeWidth: 1.3, opacity: 0.5, zIndex: 2 });
  } else if (templateId === 'noir-thriller') {
    addPath('front', 'Crimson Diagonal Bleed', [
      { xPct: 18, yPct: 105, pointType: 'corner' },
      { xPct: 108, yPct: 38, pointType: 'corner' },
      { xPct: 108, yPct: 105, pointType: 'corner' },
    ], { closed: true, strokeColor: accent, strokeWidth: 0, fillColor: accent, opacity: 0.24, zIndex: 2 });
    addShape('front', 'parallelogram', 'Noir Velocity Slash', { xPct: 68, yPct: 66, widthPct: 72, heightPct: 16, fillColor: accent, strokeWidth: 0, opacity: 0.16, rotationDeg: -22, zIndex: 2 });
    addShape('front', 'rect', 'Side Tension Stripe', { xPct: 8, yPct: 50, widthPct: 2.4, heightPct: 74, fillColor: accent, strokeWidth: 0, opacity: 0.94, zIndex: 3 });
    addShape('front', 'line', 'Title Underscore Rule', { xPct: 46, yPct: 52, widthPct: 72, heightPct: 1.6, fillColor: accent, strokeColor: accent, strokeWidth: 3, opacity: 0.95, zIndex: 4 });
    addShape('back', 'rect', 'Back Noir Stripe', { xPct: 92, yPct: 50, widthPct: 2.4, heightPct: 74, fillColor: accent, strokeWidth: 0, opacity: 0.85, zIndex: 2 });
  } else if (templateId === 'swiss-grid') {
    addShape('front', 'rect', 'Swiss Bleed Header Band', { xPct: 50, yPct: 9, widthPct: 104, heightPct: 18, fillColor: accent, strokeWidth: 0, opacity: 0.95, zIndex: 1 });
    addShape('front', 'rect', 'Swiss Left Grid Pillar', { xPct: 8, yPct: 58, widthPct: 1.6, heightPct: 68, fillColor: textCol, strokeWidth: 0, opacity: 0.32, zIndex: 2 });
    addShape('front', 'circle', 'Swiss Bauhaus Disk', { xPct: 76, yPct: 64, widthPct: 32, heightPct: 21, fillColor: accent, strokeWidth: 0, opacity: 0.88, zIndex: 3 });
    addShape('front', 'line', 'Author Grid Rule', { xPct: 50, yPct: 75, widthPct: 80, heightPct: 1.4, fillColor: textCol, strokeColor: textCol, strokeWidth: 2, opacity: 0.72, zIndex: 4 });
    addLabel('front', 'Swiss Edition Tag', 'MONOGRAPH SERIES', 50, 9, { color: '#ffffff', fontSize: 10, zIndex: 14 });
    addShape('back', 'rect', 'Back Swiss Band', { xPct: 50, yPct: 9, widthPct: 104, heightPct: 18, fillColor: accent, strokeWidth: 0, opacity: 0.92, zIndex: 1 });
  } else if (templateId === 'imperial-crest') {
    addShape('front', 'plaque', 'Royal Notched Frame', { xPct: 50, yPct: 50, widthPct: 84, heightPct: 86, fillColor: 'transparent', strokeColor: accent, strokeWidth: 2.2, opacity: 0.88, zIndex: 2 });
    addShape('front', 'burst', 'Royal Radiance', { xPct: 50, yPct: 60, widthPct: 48, heightPct: 32, fillColor: accent, strokeColor: accent, strokeWidth: 1, opacity: 0.14, starPoints: 16, starInnerRatio: 0.72, zIndex: 2 });
    addOrnament('front', 'Sovereign Crown', recolorOrn(11), 50, 20, 26, 5);
    addOrnament('front', 'Heraldic Shield', recolorOrn(6), 50, 61, 24, 5);
    addShape('back', 'plaque', 'Back Royal Plaque', { xPct: 50, yPct: 50, widthPct: 84, heightPct: 86, fillColor: 'transparent', strokeColor: accent, strokeWidth: 1.4, opacity: 0.55, zIndex: 2 });
  } else if (templateId === 'sci-fi-monolith') {
    addPath('front', 'Planetary Horizon Curve', [
      { xPct: -12, yPct: 68, pointType: 'smooth', outXPct: 28, outYPct: 56 },
      { xPct: 50, yPct: 57, pointType: 'smooth', inXPct: 24, inYPct: 57, outXPct: 76, outYPct: 57 },
      { xPct: 112, yPct: 68, pointType: 'smooth', inXPct: 72, inYPct: 56 },
      { xPct: 112, yPct: 104, pointType: 'corner' },
      { xPct: -12, yPct: 104, pointType: 'corner' },
    ], { closed: true, strokeColor: accent, strokeWidth: 2, fillColor: accent, gradientMode: 'linear', gradientEndColor: bgCol, gradientAngle: 180, opacity: 0.25, zIndex: 2 });
    addShape('front', 'octagon', 'Telemetry Ring', { xPct: 50, yPct: 57, widthPct: 50, heightPct: 33, fillColor: 'transparent', strokeColor: accent, strokeWidth: 1.8, opacity: 0.78, zIndex: 3 });
    addShape('front', 'diamond', 'Monolith Core', { xPct: 50, yPct: 57, widthPct: 18, heightPct: 22, fillColor: accent, strokeColor: textCol, strokeWidth: 1.2, opacity: 0.36, zIndex: 4 });
    addShape('front', 'line', 'Telemetry Crosshair H', { xPct: 50, yPct: 57, widthPct: 76, heightPct: 1, fillColor: accent, strokeColor: accent, strokeWidth: 1, strokeDash: 'dashed', opacity: 0.55, zIndex: 3 });
    addShape('back', 'line', 'Back Horizon Rule', { xPct: 50, yPct: 72, widthPct: 86, heightPct: 1.2, fillColor: accent, strokeColor: accent, strokeWidth: 1.4, opacity: 0.65, zIndex: 2 });
  } else if (templateId === 'vintage-manuscript') {
    addShape('front', 'double-frame', 'Folio Embossed Border', { xPct: 50, yPct: 50, widthPct: 84, heightPct: 86, fillColor: 'transparent', strokeColor: accent, strokeWidth: 2, opacity: 0.86, zIndex: 2 });
    addShape('front', 'rounded-rect', 'Center Archival Plate', { xPct: 50, yPct: 61, widthPct: 48, heightPct: 26, fillColor: accent, strokeColor: accent, strokeWidth: 1.4, cornerRadius: 8, opacity: 0.14, zIndex: 2 });
    addOrnament('front', 'Compass Seal', recolorOrn(1), 50, 61, 22, 5);
    addOrnament('front', 'Wax Seal Stamp', recolorOrn(9), 80, 84, 15, 5);
    addShape('back', 'double-frame', 'Back Folio Frame', { xPct: 50, yPct: 50, widthPct: 84, heightPct: 86, fillColor: 'transparent', strokeColor: accent, strokeWidth: 1.5, opacity: 0.52, zIndex: 2 });
  } else if (templateId === 'editorial-band') {
    addPath('front', 'Editorial Wave Horizon', [
      { xPct: -8, yPct: 64, pointType: 'smooth', outXPct: 26, outYPct: 58 },
      { xPct: 52, yPct: 66, pointType: 'smooth', inXPct: 28, inYPct: 67, outXPct: 76, outYPct: 65 },
      { xPct: 108, yPct: 60, pointType: 'smooth', inXPct: 82, inYPct: 63 },
      { xPct: 108, yPct: 104, pointType: 'corner' },
      { xPct: -8, yPct: 104, pointType: 'corner' },
    ], { closed: true, strokeColor: accent, strokeWidth: 2, fillColor: accent, opacity: 0.2, zIndex: 2 });
    addShape('front', 'rect', 'Clean Accent Band', { xPct: 50, yPct: 55, widthPct: 64, heightPct: 1.6, fillColor: accent, strokeWidth: 0, opacity: 0.9, zIndex: 3 });
    addShape('back', 'line', 'Back Horizon Rule', { xPct: 50, yPct: 18, widthPct: 78, heightPct: 1.5, fillColor: accent, strokeColor: accent, strokeWidth: 1.5, opacity: 0.65, zIndex: 2 });
  } else if (templateId === 'full-bleed') {
    addShape('front', 'rect', 'Bottom Contrast Scrim', { xPct: 50, yPct: 82, widthPct: 106, heightPct: 42, fillColor: bgCol, gradientEndColor: accent, gradientAngle: 180, strokeWidth: 0, opacity: 0.45, zIndex: 1 });
    addShape('front', 'line', 'Editorial Hairline Top', { xPct: 50, yPct: 19, widthPct: 36, heightPct: 1.2, fillColor: accent, strokeColor: accent, strokeWidth: 1.5, opacity: 0.82, zIndex: 3 });
    addShape('front', 'line', 'Editorial Hairline Bottom', { xPct: 50, yPct: 73, widthPct: 24, heightPct: 1.2, fillColor: accent, strokeColor: accent, strokeWidth: 1.5, opacity: 0.82, zIndex: 3 });
  } else if (templateId === 'minimal-spine') {
    addShape('front', 'rect', 'Left Vertical Spine Accent', { xPct: 7, yPct: 50, widthPct: 3.4, heightPct: 104, fillColor: accent, strokeWidth: 0, opacity: 0.94, zIndex: 2 });
    addShape('front', 'circle', 'Minimal Offset Orb', { xPct: 76, yPct: 66, widthPct: 28, heightPct: 18.5, fillColor: accent, strokeColor: accent, strokeWidth: 1.4, opacity: 0.22, zIndex: 2 });
    addShape('front', 'line', 'Baseline Grid Line', { xPct: 52, yPct: 74, widthPct: 76, heightPct: 1.2, fillColor: textCol, strokeColor: textCol, strokeWidth: 1.5, opacity: 0.42, zIndex: 3 });
    addShape('back', 'rect', 'Back Vertical Accent', { xPct: 93, yPct: 50, widthPct: 3.4, heightPct: 104, fillColor: accent, strokeWidth: 0, opacity: 0.85, zIndex: 2 });
  }

  return { shapeLayers, graphicLayers, pathLayers, textLayers };
}

export function applyTemplateToCover(
  cover: BookCoverConfig,
  templateId: CoverTemplateId,
  project?: BookProject,
): BookCoverConfig {
  const preset = COVER_TEMPLATES.find((t) => t.id === templateId) ?? COVER_TEMPLATES[0];
  const deco = buildTemplateDecorations(templateId, preset.accentColor, preset.textColor, preset.backgroundColor);
  const keptShapes = (cover.shapeLayers ?? []).filter((s) => !s.templateSeeded);
  const keptGraphics = (cover.graphicLayers ?? []).filter((g) => !g.templateSeeded);
  const keptPaths = (cover.pathLayers ?? []).filter((p) => !p.templateSeeded);
  const keptText = (cover.textLayers ?? []).filter((t) => !t.templateSeeded);

  const typo = preset.typography ?? {};
  const align = typo.titleAlign ?? 'center';
  const sidePadXPct = align === 'left' ? 50 : 50;
  const elements = cover.elements
    ? {
        ...cover.elements,
        edition: {
          ...cover.elements.edition,
          yPct: typo.editionY ?? cover.elements.edition.yPct,
          xPct: sidePadXPct,
          align,
          color: preset.accentColor,
        },
        title: {
          ...cover.elements.title,
          yPct: typo.titleY ?? cover.elements.title.yPct,
          xPct: sidePadXPct,
          align,
          fontSize: typo.titleSize ?? cover.elements.title.fontSize,
          fontWeight: typo.titleWeight ?? cover.elements.title.fontWeight,
          letterSpacingEm: typo.titleTrackingEm ?? cover.elements.title.letterSpacingEm,
          color: preset.textColor,
        },
        subtitle: {
          ...cover.elements.subtitle,
          yPct: typo.subtitleY ?? cover.elements.subtitle.yPct,
          xPct: sidePadXPct,
          align,
          fontSize: typo.subtitleSize ?? cover.elements.subtitle.fontSize,
          color: preset.textColor,
        },
        author: {
          ...cover.elements.author,
          yPct: typo.authorY ?? cover.elements.author.yPct,
          xPct: sidePadXPct,
          align,
          fontSize: typo.authorSize ?? cover.elements.author.fontSize,
          uppercase: typo.authorUppercase ?? cover.elements.author.uppercase,
          color: preset.textColor,
        },
      }
    : undefined;

  return ensureCoverDefaults(
    {
      ...cover,
      template: templateId,
      backgroundColor: preset.backgroundColor,
      backBackgroundColor: preset.backgroundColor,
      spineBackgroundColor: preset.backgroundColor,
      bgMode: preset.bgMode ?? 'solid',
      bgGradientEnd: preset.gradientEndColor ?? preset.accentColor,
      bgGradientAngle: preset.bgGradientAngle ?? 155,
      accentColor: preset.accentColor,
      textColor: preset.textColor,
      ...(elements ? { elements } : {}),
      shapeLayers: [...deco.shapeLayers, ...keptShapes],
      graphicLayers: [...deco.graphicLayers, ...keptGraphics],
      pathLayers: [...deco.pathLayers, ...keptPaths],
      textLayers: [...deco.textLayers, ...keptText],
    },
    project,
  );
}

export function resetCoverToBlank(cover: BookCoverConfig, project?: BookProject): BookCoverConfig {
  return ensureCoverDefaults(
    {
      ...cover,
      template: 'blank',
      backgroundColor: '#101218',
      backBackgroundColor: '#101218',
      spineBackgroundColor: '#101218',
      bgMode: 'solid',
      bgGradientEnd: '#1e2432',
      backBgMode: undefined,
      spineBgMode: undefined,
      backgroundImageDataUrl: '',
      backBackgroundImageDataUrl: '',
      spineBackgroundImageDataUrl: '',
      accentColor: '#c7a97b',
      textColor: '#f2ede2',
      shapeLayers: [],
      graphicLayers: [],
      textLayers: [],
      pathLayers: [],
    },
    project,
  );
}

export function ensureCoverDefaults(raw: BookCoverConfig, project?: BookProject): BookCoverConfig {
  const defaults = defaultBookCover(project);
  const defBarcode = defaultCoverBarcode(project);
  const defFaces = defaultFaceElements();
  const rawBarcode = raw.barcode;
  const barcode: CoverBarcodeConfig = {
    ...defBarcode,
    ...(rawBarcode ?? {}),
    visible: rawBarcode ? rawBarcode.visible : raw.showBarcodeBox !== false,
  };
  const faceElements: NonNullable<BookCoverConfig['faceElements']> = { ...defFaces };
  for (const k of Object.keys(defFaces) as CoverFaceBlockKey[]) {
    if (raw.faceElements?.[k]) {
      faceElements[k] = { ...defFaces[k]!, ...raw.faceElements[k]! };
    }
  }
  const elements = {
    edition: { ...defaults.elements.edition, ...(raw.elements?.edition ?? {}) },
    title: { ...defaults.elements.title, ...(raw.elements?.title ?? {}) },
    subtitle: { ...defaults.elements.subtitle, ...(raw.elements?.subtitle ?? {}) },
    author: { ...defaults.elements.author, ...(raw.elements?.author ?? {}) },
    signature: { ...defaults.elements.signature, ...(raw.elements?.signature ?? {}) },
  };
  return {
    ...defaults,
    ...raw,
    bgApplyScope: raw.bgApplyScope ?? 'all',
    bgSaturationPct: raw.bgSaturationPct ?? 100,
    bgVignettePct: raw.bgVignettePct ?? 0,
    clipToBoard: raw.clipToBoard ?? true,
    showBarcodeBox: barcode.visible,
    barcode,
    faceElements,
    uploadedAssets: Array.isArray(raw.uploadedAssets) ? raw.uploadedAssets : [],
    elements,
  };
}

export function defaultBookCover(project?: BookProject): BookCoverConfig {
  const firstSynopsis = project?.parts[0]?.chapters[0]?.scenes[0]?.synopsis ?? '';
  const authorName = project?.authorIdentity?.penName || project?.author || 'Author';
  return {
    template: 'obsidian-foil',
    backgroundColor: '#0d0f14',
    bgApplyScope: 'all',
    bgImageSpanWrap: false,
    bgMode: 'solid',
    bgGradientEnd: '#1b2230',
    bgGradientAngle: 155,
    bgBrightnessPct: 100,
    bgContrastPct: 100,
    bgSaturationPct: 100,
    bgVignettePct: 0,
    bgBlurPx: 0,
    backBackgroundColor: '#0d0f14',
    spineBackgroundColor: '#0d0f14',
    accentColor: '#c7a97b',
    textColor: '#f2ede2',
    backgroundImageDataUrl: '',
    imageOverlayOpacity: 0.45,
    backHeadline: project?.title || 'About the Book',
    backBlurb:
      firstSynopsis ||
      'A standalone literary work written and typeset with Quillvibe.',
    authorBio: `${authorName} writes long-form fiction and literary works.`,
    spineTitle: '',
    showBarcodeBox: true,
    barcode: defaultCoverBarcode(project),
    frontFlapText: 'A crisp jacket summary for print cloth and hardcover editions.',
    backFlapText: `${authorName} notes, colophon, and imprint credit.`,
    faceElements: defaultFaceElements(),
    uploadedAssets: [],
    snapToGrid: true,
    showGrid: false,
    gridSizePx: 4,
    showGuides: true,
    clipToBoard: true,
    graphicLayers: [],
    shapeLayers: [],
    textLayers: [],
    pathLayers: [],
    variants: [],
    comments: [],
    editionLabel: 'First Edition',
    elements: {
      edition: { xPct: 50, yPct: 12, widthPct: 76, fontSize: 12, align: 'center', visible: true, zIndex: 10 },
      title: { xPct: 50, yPct: 30, widthPct: 82, fontSize: 38, align: 'center', visible: true, zIndex: 11 },
      subtitle: { xPct: 50, yPct: 44, widthPct: 78, fontSize: 16, align: 'center', visible: true, zIndex: 12 },
      author: { xPct: 50, yPct: 79, widthPct: 76, fontSize: 18, align: 'center', visible: true, zIndex: 13 },
      signature: { xPct: 50, yPct: 87, widthPct: 42, fontSize: 20, align: 'center', visible: true, zIndex: 14 },
    },
  };
}

export function estimateSpineInches(project: BookProject): number {
  const words = getProjectWordCount(project);
  const estPages = Math.max(80, Math.ceil(words / 250) + 12);
  return Number((estPages * 0.0025).toFixed(2));
}

export function downscaleImageFileToDataUrl(
  file: File,
  maxDimension = 1400,
): Promise<string> {
  if (file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg')) {
    return sanitizeAndEncodeSvgFile(file);
  }
  const allowed = ['image/png', 'image/jpeg', 'image/webp'];
  if (!allowed.includes(file.type)) {
    return Promise.reject(new Error('Only SVG, PNG, JPEG, or WebP images are supported.'));
  }
  const preserveAlpha = file.type === 'image/png' || file.type === 'image/webp';

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed reading image file.'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image data.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(preserveAlpha ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.88));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = words[0];
  for (let i = 1; i < words.length; i++) {
    const test = `${line} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      lines.push(line);
      line = words[i];
    }
  }
  lines.push(line);
  return lines;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function canvasBlendOp(mode?: CoverBlendMode): GlobalCompositeOperation {
  if (!mode || mode === 'normal') return 'source-over';
  return mode as GlobalCompositeOperation;
}

function drawPathMarkerCanvas(
  ctx: CanvasRenderingContext2D,
  kind: CoverPathLayer['startMarker'],
  tipX: number,
  tipY: number,
  dirAngle: number,
  strokeWidthPx: number,
  color: string,
): void {
  if (!kind || kind === 'none') return;
  const sz = Math.max(4, strokeWidthPx * 2.4);
  ctx.save();
  ctx.translate(tipX, tipY);
  ctx.rotate(dirAngle);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.beginPath();
  if (kind === 'arrow') {
    ctx.moveTo(0, 0);
    ctx.lineTo(-sz * 1.4, -sz * 0.72);
    ctx.lineTo(-sz * 1.05, 0);
    ctx.lineTo(-sz * 1.4, sz * 0.72);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'circle') {
    ctx.arc(0, 0, sz * 0.65, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'diamond') {
    ctx.moveTo(sz * 0.8, 0);
    ctx.lineTo(0, -sz * 0.65);
    ctx.lineTo(-sz * 0.8, 0);
    ctx.lineTo(0, sz * 0.65);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'bar') {
    ctx.lineWidth = Math.max(1.5, strokeWidthPx);
    ctx.moveTo(0, -sz * 0.85);
    ctx.lineTo(0, sz * 0.85);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPathLayersOnRect(
  ctx: CanvasRenderingContext2D,
  paths: CoverPathLayer[],
  ox: number,
  oy: number,
  boxW: number,
  boxH: number,
): void {
  const ordered = [...paths].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
  const scaleFactor = boxW / 400;
  for (const p of ordered) {
    if (p.visible === false || p.points.length < 2) continue;
    const b = computePathBounds(p);
    const pivotX = ox + (b.cx / 100) * boxW;
    const pivotY = oy + (b.cy / 100) * boxH;
    const hasTransform = Boolean(p.rotationDeg) || Boolean(p.flipX) || Boolean(p.flipY);

    ctx.save();
    ctx.globalAlpha = Math.max(0.02, Math.min(1, p.opacity));
    ctx.globalCompositeOperation = canvasBlendOp(p.blendMode);
    if (hasTransform) {
      ctx.translate(pivotX, pivotY);
      if (p.rotationDeg) ctx.rotate((p.rotationDeg * Math.PI) / 180);
      if (p.flipX || p.flipY) ctx.scale(p.flipX ? -1 : 1, p.flipY ? -1 : 1);
      ctx.translate(-pivotX, -pivotY);
    }
    if (p.shadowBlur && p.shadowBlur > 0) {
      ctx.shadowColor = p.shadowColor || 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = p.shadowBlur;
    }

    const traceSubpath = (pts: CoverPathLayer['points'], closed: boolean) => {
      if (pts.length === 0) return;
      ctx.moveTo(ox + (pts[0].xPct / 100) * boxW, oy + (pts[0].yPct / 100) * boxH);
      const segCount = closed ? pts.length : pts.length - 1;
      for (let i = 0; i < segCount; i++) {
        const a = pts[i];
        const bPt = pts[(i + 1) % pts.length];
        const outA = getOutHandle(a);
        const inB = getInHandle(bPt);
        const ax = ox + (a.xPct / 100) * boxW;
        const ay = oy + (a.yPct / 100) * boxH;
        const c1x = ox + (outA.xPct / 100) * boxW;
        const c1y = oy + (outA.yPct / 100) * boxH;
        const c2x = ox + (inB.xPct / 100) * boxW;
        const c2y = oy + (inB.yPct / 100) * boxH;
        const bx = ox + (bPt.xPct / 100) * boxW;
        const by = oy + (bPt.yPct / 100) * boxH;
        if (Math.hypot(c1x - ax, c1y - ay) > 0.05 || Math.hypot(c2x - bx, c2y - by) > 0.05) {
          ctx.bezierCurveTo(c1x, c1y, c2x, c2y, bx, by);
        } else if (i < pts.length - 1) {
          ctx.lineTo(bx, by);
        }
      }
      if (closed) ctx.closePath();
    };

    ctx.beginPath();
    traceSubpath(p.points, p.closed);
    if (p.subpaths) {
      for (const sp of p.subpaths) traceSubpath(sp.points, sp.closed);
    }

    if (p.fillColor && p.fillColor !== 'transparent') {
      const gx = ox + (b.cx / 100) * boxW;
      const gy = oy + (b.cy / 100) * boxH;
      const gw = Math.max(4, (b.width / 100) * boxW);
      const gh = Math.max(4, (b.height / 100) * boxH);
      if (p.gradientEndColor && p.gradientMode === 'radial') {
        const rad = ctx.createRadialGradient(gx, gy, Math.min(gw, gh) * 0.05, gx, gy, Math.max(gw, gh) * 0.65);
        rad.addColorStop(0, p.fillColor);
        rad.addColorStop(1, p.gradientEndColor);
        ctx.fillStyle = rad;
      } else if (p.gradientEndColor && p.gradientMode === 'linear') {
        const ang = ((p.gradientAngle ?? 135) * Math.PI) / 180;
        const dx = Math.cos(ang) * (gw / 2);
        const dy = Math.sin(ang) * (gh / 2);
        const grad = ctx.createLinearGradient(gx - dx, gy - dy, gx + dx, gy + dy);
        grad.addColorStop(0, p.fillColor);
        grad.addColorStop(1, p.gradientEndColor);
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = p.fillColor;
      }
      ctx.fill(p.fillRule === 'evenodd' ? 'evenodd' : 'nonzero');
    }

    const strokePx = p.strokeWidth > 0 ? Math.max(1, p.strokeWidth * scaleFactor) : 0;
    if (strokePx > 0 && p.strokeColor && p.strokeColor !== 'transparent') {
      ctx.strokeStyle = p.strokeColor;
      ctx.lineWidth = strokePx;
      ctx.lineCap = p.strokeCap ?? 'round';
      ctx.lineJoin = p.strokeJoin ?? 'round';
      if (p.strokeDash === 'dashed') ctx.setLineDash([8 * scaleFactor, 6 * scaleFactor]);
      else if (p.strokeDash === 'dotted') ctx.setLineDash([2 * scaleFactor, 4 * scaleFactor]);
      else if (p.strokeDash === 'dash-dot') ctx.setLineDash([9 * scaleFactor, 4 * scaleFactor, 2 * scaleFactor, 4 * scaleFactor]);
      else if (p.strokeDash === 'long-dash') ctx.setLineDash([16 * scaleFactor, 6 * scaleFactor]);
      ctx.stroke();
      ctx.setLineDash([]);

      if (!p.closed && p.points.length >= 2) {
        const pStart = p.points[0];
        const pStartNext = getOutHandle(pStart);
        const startTangentX = Math.hypot(pStartNext.xPct - pStart.xPct, pStartNext.yPct - pStart.yPct) > 0.05 ? pStartNext.xPct : p.points[1].xPct;
        const startTangentY = Math.hypot(pStartNext.xPct - pStart.xPct, pStartNext.yPct - pStart.yPct) > 0.05 ? pStartNext.yPct : p.points[1].yPct;
        const angStart = Math.atan2((pStart.yPct - startTangentY) * boxH, (pStart.xPct - startTangentX) * boxW);
        drawPathMarkerCanvas(
          ctx,
          p.startMarker,
          ox + (pStart.xPct / 100) * boxW,
          oy + (pStart.yPct / 100) * boxH,
          angStart,
          strokePx,
          p.strokeColor,
        );

        const pEnd = p.points[p.points.length - 1];
        const pEndIn = getInHandle(pEnd);
        const pPrev = p.points[p.points.length - 2];
        const endRefX = Math.hypot(pEndIn.xPct - pEnd.xPct, pEndIn.yPct - pEnd.yPct) > 0.05 ? pEndIn.xPct : pPrev.xPct;
        const endRefY = Math.hypot(pEndIn.xPct - pEnd.xPct, pEndIn.yPct - pEnd.yPct) > 0.05 ? pEndIn.yPct : pPrev.yPct;
        const angEnd = Math.atan2((pEnd.yPct - endRefY) * boxH, (pEnd.xPct - endRefX) * boxW);
        drawPathMarkerCanvas(
          ctx,
          p.endMarker,
          ox + (pEnd.xPct / 100) * boxW,
          oy + (pEnd.yPct / 100) * boxH,
          angEnd,
          strokePx,
          p.strokeColor,
        );
      }
    }
    ctx.restore();
  }
}

async function drawGraphicLayersOnRect(
  ctx: CanvasRenderingContext2D,
  layers: CoverGraphicLayer[],
  ox: number,
  oy: number,
  boxW: number,
  boxH: number,
): Promise<void> {
  const ordered = [...layers].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
  for (const layer of ordered) {
    if (layer.visible === false) continue;
    const img = await loadImage(layer.dataUrl);
    if (!img) continue;
    const targetW = (Math.max(2, Math.min(300, layer.widthPct)) / 100) * boxW;
    const aspect = img.height / Math.max(1, img.width);
    const targetH = targetW * aspect;
    const cx = ox + (layer.xPct / 100) * boxW;
    const cy = oy + (layer.yPct / 100) * boxH;
    ctx.save();
    ctx.globalAlpha = Math.max(0.05, Math.min(1, layer.opacity));
    ctx.globalCompositeOperation = canvasBlendOp(layer.blendMode);
    const b = layer.brightnessPct ?? 100;
    const c = layer.contrastPct ?? 100;
    const sat = layer.saturationPct ?? 100;
    const blur = layer.blurPx ?? 0;
    if ('filter' in ctx && (b !== 100 || c !== 100 || sat !== 100 || blur > 0)) {
      ctx.filter = `brightness(${b}%) contrast(${c}%) saturate(${sat}%) blur(${blur}px)`;
    }
    ctx.translate(cx, cy);
    ctx.rotate((layer.rotationDeg * Math.PI) / 180);
    ctx.scale(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1);
    const radiusPct = Math.max(0, Math.min(50, layer.borderRadiusPct ?? 0));
    if (radiusPct > 0) {
      const rPx = (radiusPct / 100) * Math.min(targetW, targetH);
      ctx.beginPath();
      ctx.roundRect(-targetW / 2, -targetH / 2, targetW, targetH, rPx);
      ctx.clip();
    }
    ctx.drawImage(img, -targetW / 2, -targetH / 2, targetW, targetH);
    ctx.restore();
  }
}

function traceShapePath(ctx: CanvasRenderingContext2D, s: CoverShapeLayer, w: number, h: number): void {
  const hw = w / 2;
  const hh = h / 2;
  ctx.beginPath();
  if (s.shape === 'circle') {
    ctx.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2);
  } else if (s.shape === 'line') {
    ctx.moveTo(-hw, 0);
    ctx.lineTo(hw, 0);
  } else if (s.shape === 'triangle') {
    ctx.moveTo(0, -hh);
    ctx.lineTo(hw, hh);
    ctx.lineTo(-hw, hh);
    ctx.closePath();
  } else if (s.shape === 'diamond') {
    ctx.moveTo(0, -hh);
    ctx.lineTo(hw, 0);
    ctx.lineTo(0, hh);
    ctx.lineTo(-hw, 0);
    ctx.closePath();
  } else if (s.shape === 'octagon') {
    const cxOff = hw * 0.42;
    const cyOff = hh * 0.42;
    ctx.moveTo(-cxOff, -hh);
    ctx.lineTo(cxOff, -hh);
    ctx.lineTo(hw, -cyOff);
    ctx.lineTo(hw, cyOff);
    ctx.lineTo(cxOff, hh);
    ctx.lineTo(-cxOff, hh);
    ctx.lineTo(-hw, cyOff);
    ctx.lineTo(-hw, -cyOff);
    ctx.closePath();
  } else if (s.shape === 'arch') {
    const r = hw;
    const bodyTop = Math.min(hh * 0.4, -hh + Math.min(hw, hh * 0.85));
    ctx.moveTo(-hw, hh);
    ctx.lineTo(-hw, bodyTop);
    ctx.ellipse(0, bodyTop, r, Math.max(8, bodyTop + hh), 0, Math.PI, 0, false);
    ctx.lineTo(hw, hh);
    ctx.closePath();
  } else if (s.shape === 'plaque') {
    const notch = Math.min(hw * 0.25, hh * 0.25, 18);
    ctx.moveTo(-hw + notch, -hh);
    ctx.lineTo(hw - notch, -hh);
    ctx.lineTo(hw, -hh + notch);
    ctx.lineTo(hw, hh - notch);
    ctx.lineTo(hw - notch, hh);
    ctx.lineTo(-hw + notch, hh);
    ctx.lineTo(-hw, hh - notch);
    ctx.lineTo(-hw, -hh + notch);
    ctx.closePath();
  } else if (s.shape === 'ribbon') {
    const notch = Math.min(hw * 0.16, 18);
    ctx.moveTo(-hw, -hh);
    ctx.lineTo(hw, -hh);
    ctx.lineTo(hw - notch, 0);
    ctx.lineTo(hw, hh);
    ctx.lineTo(-hw, hh);
    ctx.lineTo(-hw + notch, 0);
    ctx.closePath();
  } else if (s.shape === 'arrow') {
    const shaftH = hh * 0.42;
    const headStart = hw * 0.28;
    ctx.moveTo(-hw, -shaftH);
    ctx.lineTo(headStart, -shaftH);
    ctx.lineTo(headStart, -hh);
    ctx.lineTo(hw, 0);
    ctx.lineTo(headStart, hh);
    ctx.lineTo(headStart, shaftH);
    ctx.lineTo(-hw, shaftH);
    ctx.closePath();
  } else if (s.shape === 'star' || s.shape === 'burst') {
    const spikes = s.shape === 'burst' ? Math.max(8, Math.min(24, s.starPoints ?? 12)) : Math.max(3, Math.min(16, s.starPoints ?? 5));
    const innerR = s.shape === 'burst' ? (s.starInnerRatio ?? 0.68) : (s.starInnerRatio ?? 0.42);
    for (let i = 0; i < spikes * 2; i++) {
      const ang = (i * Math.PI) / spikes - Math.PI / 2;
      const radX = i % 2 === 0 ? hw : hw * innerR;
      const radY = i % 2 === 0 ? hh : hh * innerR;
      const px = Math.cos(ang) * radX;
      const py = Math.sin(ang) * radY;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else if (s.shape === 'polygon') {
    const sides = Math.max(3, Math.min(16, s.polygonSides ?? 6));
    for (let i = 0; i < sides; i++) {
      const ang = (i * Math.PI * 2) / sides - Math.PI / 2;
      const px = Math.cos(ang) * hw;
      const py = Math.sin(ang) * hh;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else if (s.shape === 'parallelogram') {
    const sk = hw * 0.32;
    ctx.moveTo(-hw + sk, -hh);
    ctx.lineTo(hw, -hh);
    ctx.lineTo(hw - sk, hh);
    ctx.lineTo(-hw, hh);
    ctx.closePath();
  } else if (s.shape === 'cross') {
    const aw = hw * 0.34;
    const ah = hh * 0.34;
    ctx.moveTo(-aw, -hh);
    ctx.lineTo(aw, -hh);
    ctx.lineTo(aw, -ah);
    ctx.lineTo(hw, -ah);
    ctx.lineTo(hw, ah);
    ctx.lineTo(aw, ah);
    ctx.lineTo(aw, hh);
    ctx.lineTo(-aw, hh);
    ctx.lineTo(-aw, ah);
    ctx.lineTo(-hw, ah);
    ctx.lineTo(-hw, -ah);
    ctx.lineTo(-aw, -ah);
    ctx.closePath();
  } else if (s.shape === 'shield') {
    ctx.moveTo(-hw, -hh);
    ctx.lineTo(hw, -hh);
    ctx.lineTo(hw, hh * 0.08);
    ctx.bezierCurveTo(hw, hh * 0.58, hw * 0.55, hh * 0.85, 0, hh);
    ctx.bezierCurveTo(-hw * 0.55, hh * 0.85, -hw, hh * 0.58, -hw, hh * 0.08);
    ctx.closePath();
  } else if (s.shape === 'wave') {
    const amp = hh * 0.46;
    const topY = -hh + amp;
    ctx.moveTo(-hw, hh);
    ctx.lineTo(-hw, topY);
    ctx.bezierCurveTo(-hw * 0.45, -hh - amp * 0.45, -hw * 0.4, -hh + amp * 1.4, 0, topY);
    ctx.bezierCurveTo(hw * 0.4, -hh - amp * 0.5, hw * 0.45, -hh + amp * 1.5, hw, topY);
    ctx.lineTo(hw, hh);
    ctx.closePath();
  } else if (s.shape === 'crescent') {
    ctx.ellipse(0, 0, hw, hh, 0, -Math.PI * 0.42, Math.PI * 1.23, false);
    ctx.ellipse(hw * 0.34, -hh * 0.1, hw * 0.72, hh * 0.72, 0, Math.PI * 1.23, -Math.PI * 0.42, true);
    ctx.closePath();
  } else {
    const r = Math.min(s.cornerRadius || 0, hw, hh);
    ctx.roundRect(-hw, -hh, w, h, r);
  }
}

function drawShapeLayersOnRect(
  ctx: CanvasRenderingContext2D,
  shapes: CoverShapeLayer[],
  ox: number,
  oy: number,
  boxW: number,
  boxH: number,
): void {
  const ordered = [...shapes].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
  for (const s of ordered) {
    if (s.visible === false) continue;
    const w = (s.widthPct / 100) * boxW;
    const h = s.shape === 'line' ? Math.max(2, s.strokeWidth || 2) : (s.heightPct / 100) * boxH;
    const cx = ox + (s.xPct / 100) * boxW;
    const cy = oy + (s.yPct / 100) * boxH;
    const hw = w / 2;
    const hh = h / 2;
    ctx.save();
    ctx.globalAlpha = Math.max(0.02, Math.min(1, s.opacity));
    ctx.globalCompositeOperation = canvasBlendOp(s.blendMode);
    ctx.translate(cx, cy);
    ctx.rotate((s.rotationDeg * Math.PI) / 180);
    if (s.flipX || s.flipY) {
      ctx.scale(s.flipX ? -1 : 1, s.flipY ? -1 : 1);
    }
    if (s.shadowBlur && s.shadowBlur > 0) {
      ctx.shadowColor = s.shadowColor || 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = s.shadowBlur;
    }

    traceShapePath(ctx, s, w, h);

    if (s.shape !== 'line' && s.fillColor && s.fillColor !== 'transparent') {
      if (s.gradientEndColor) {
        const ang = ((s.gradientAngle ?? 135) * Math.PI) / 180;
        const gx = Math.cos(ang) * hw;
        const gy = Math.sin(ang) * hh;
        const grad = ctx.createLinearGradient(-gx, -gy, gx, gy);
        grad.addColorStop(0, s.fillColor);
        grad.addColorStop(1, s.gradientEndColor);
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = s.fillColor;
      }
      ctx.fill();
    }
    if (s.strokeWidth > 0 && s.strokeColor) {
      ctx.strokeStyle = s.strokeColor;
      ctx.lineWidth = s.strokeWidth * (boxW / 400);
      if (s.strokeDash === 'dashed') ctx.setLineDash([8, 6]);
      else if (s.strokeDash === 'dotted') ctx.setLineDash([2, 4]);
      ctx.stroke();
      if (s.shape === 'double-frame' && w > 24 && h > 24) {
        ctx.beginPath();
        const inset = Math.max(8, Math.min(w, h) * 0.04);
        ctx.roundRect(-hw + inset, -hh + inset, w - inset * 2, h - inset * 2, Math.max(0, (s.cornerRadius || 0) - 4));
        ctx.lineWidth = Math.max(1, (s.strokeWidth * 0.6) * (boxW / 400));
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

function drawCustomTextLayersOnRect(
  ctx: CanvasRenderingContext2D,
  textLayers: CoverTextLayer[],
  defaultFontStack: string,
  ox: number,
  oy: number,
  boxW: number,
  boxH: number,
): void {
  const scaleFactor = boxW / 400;
  const ordered = [...textLayers].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
  for (const tl of ordered) {
    if (tl.visible === false || !tl.text.trim()) continue;
    const pxSize = Math.round(tl.fontSize * scaleFactor);
    const fontStack = tl.fontFamily ? resolveEffectiveFontCss('garamond', tl.fontFamily) : defaultFontStack;
    ctx.save();
    ctx.globalAlpha = Math.max(0.05, Math.min(1, tl.opacity));
    ctx.globalCompositeOperation = canvasBlendOp(tl.blendMode);
    ctx.translate(ox + (tl.xPct / 100) * boxW, oy + (tl.yPct / 100) * boxH);
    ctx.rotate((tl.rotationDeg * Math.PI) / 180);
    ctx.font = `${tl.italic ? 'italic ' : ''}${tl.fontWeight || '500'} ${pxSize}px ${fontStack}`;
    ctx.textAlign = tl.align;
    ctx.textBaseline = 'middle';
    if (tl.shadowBlur && tl.shadowBlur > 0) {
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = tl.shadowBlur;
    }
    const content = tl.uppercase ? tl.text.toUpperCase() : tl.text;
    const lines = wrapCanvasLines(ctx, content, boxW * 0.85);
    const step = pxSize * (tl.lineHeight || 1.2);
    if (tl.backgroundColor && tl.backgroundColor !== 'transparent') {
      let maxLineW = 0;
      for (const line of lines) {
        maxLineW = Math.max(maxLineW, ctx.measureText(line).width);
      }
      const padX = pxSize * 0.45;
      const padY = pxSize * 0.25;
      const boxBgW = maxLineW + padX * 2;
      const boxBgH = lines.length * step + padY * 2;
      const alignOffsetX =
        tl.align === 'left' ? 0 : tl.align === 'right' ? -boxBgW : -boxBgW / 2;
      ctx.save();
      ctx.fillStyle = tl.backgroundColor;
      ctx.beginPath();
      ctx.roundRect(alignOffsetX, -boxBgH / 2, boxBgW, boxBgH, 6 * scaleFactor);
      ctx.fill();
      ctx.restore();
    }
    let y = -((lines.length - 1) * step) / 2;
    for (const line of lines) {
      if (tl.strokeWidth && tl.strokeWidth > 0 && tl.strokeColor) {
        ctx.strokeStyle = tl.strokeColor;
        ctx.lineWidth = tl.strokeWidth * scaleFactor;
        ctx.strokeText(line, 0, y);
      }
      ctx.fillStyle = tl.color;
      ctx.fillText(line, 0, y);
      if (tl.textDecoration === 'underline' || tl.textDecoration === 'line-through') {
        const lw = ctx.measureText(line).width;
        const startX = tl.align === 'left' ? 0 : tl.align === 'right' ? -lw : -lw / 2;
        const lineY = tl.textDecoration === 'underline' ? y + pxSize * 0.42 : y;
        ctx.save();
        ctx.strokeStyle = tl.color;
        ctx.lineWidth = Math.max(1.5, pxSize * 0.06);
        ctx.beginPath();
        ctx.moveTo(startX, lineY);
        ctx.lineTo(startX + lw, lineY);
        ctx.stroke();
        ctx.restore();
      }
      y += step;
    }
    ctx.restore();
  }
}

async function paintFaceBackdropOnContext(
  ctx: CanvasRenderingContext2D,
  cover: BookCoverConfig,
  face: CoverFaceId,
  ox: number,
  oy: number,
  widthPx: number,
  heightPx: number,
  transparentBackground = false,
): Promise<void> {
  const bd = resolveFaceBackdrop(cover, face);
  if (!transparentBackground) {
    if (bd.bgMode === 'linear-gradient') {
      const rad = (bd.gradientAngle * Math.PI) / 180;
      const dx = Math.cos(rad) * (widthPx / 2);
      const dy = Math.sin(rad) * (heightPx / 2);
      const grad = ctx.createLinearGradient(
        ox + widthPx / 2 - dx,
        oy + heightPx / 2 - dy,
        ox + widthPx / 2 + dx,
        oy + heightPx / 2 + dy,
      );
      grad.addColorStop(0, bd.baseColor);
      grad.addColorStop(1, bd.gradientEnd);
      ctx.fillStyle = grad;
    } else if (bd.bgMode === 'radial-gradient') {
      const grad = ctx.createRadialGradient(
        ox + widthPx * 0.5,
        oy + heightPx * 0.35,
        widthPx * 0.05,
        ox + widthPx * 0.5,
        oy + heightPx * 0.5,
        Math.max(widthPx, heightPx) * 0.72,
      );
      grad.addColorStop(0, bd.gradientEnd);
      grad.addColorStop(1, bd.baseColor);
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = bd.baseColor;
    }
    ctx.fillRect(ox, oy, widthPx, heightPx);
  }

  if (bd.imageDataUrl) {
    const art = await loadImage(bd.imageDataUrl);
    if (art) {
      const scale = Math.max(widthPx / art.width, heightPx / art.height);
      const dw = art.width * scale;
      const dh = art.height * scale;
      ctx.save();
      if ('filter' in ctx && (bd.brightnessPct !== 100 || bd.contrastPct !== 100 || bd.saturationPct !== 100 || bd.blurPx > 0)) {
        ctx.filter = `brightness(${bd.brightnessPct}%) contrast(${bd.contrastPct}%) saturate(${bd.saturationPct}%) blur(${bd.blurPx}px)`;
      }
      ctx.drawImage(art, ox + (widthPx - dw) / 2, oy + (heightPx - dh) / 2, dw, dh);
      ctx.restore();
      ctx.fillStyle = bd.baseColor;
      ctx.globalAlpha = bd.overlayOpacity;
      ctx.fillRect(ox, oy, widthPx, heightPx);
      ctx.globalAlpha = 1;
    }
  }

  if (bd.vignettePct > 0) {
    const vigGrad = ctx.createRadialGradient(
      ox + widthPx * 0.5,
      oy + heightPx * 0.5,
      Math.min(widthPx, heightPx) * 0.25,
      ox + widthPx * 0.5,
      oy + heightPx * 0.5,
      Math.max(widthPx, heightPx) * 0.78,
    );
    vigGrad.addColorStop(0, 'rgba(0,0,0,0)');
    vigGrad.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, bd.vignettePct / 100)})`);
    ctx.fillStyle = vigGrad;
    ctx.fillRect(ox, oy, widthPx, heightPx);
  }
}

async function paintFrontFaceOnContext(
  ctx: CanvasRenderingContext2D,
  project: BookProject,
  ox: number,
  oy: number,
  widthPx: number,
  heightPx: number,
  options: { transparentBackground?: boolean; outerClip?: { x: number; w: number } } = {},
): Promise<void> {
  const cover = ensureCoverDefaults(project.cover ?? defaultBookCover(project), project);
  const identity = ensureAuthorIdentity(project);
  const penName = identity.penName || project.author || 'Author';
  const fontStack = resolveEffectiveFontCss(
    project.typography.fontFamily,
    cover.customFontFamily || project.typography.customFontFamily,
  );

  ctx.save();
  ctx.beginPath();
  ctx.rect(options.outerClip ? options.outerClip.x : ox, oy, options.outerClip ? options.outerClip.w : widthPx, heightPx);
  ctx.clip();

  ctx.save();
  ctx.beginPath();
  ctx.rect(ox, oy, widthPx, heightPx);
  ctx.clip();
  await paintFaceBackdropOnContext(
    ctx,
    cover,
    'front',
    ox,
    oy,
    widthPx,
    heightPx,
    Boolean(options.transparentBackground),
  );
  ctx.restore();

  const pad = Math.round(widthPx * 0.075);
  ctx.strokeStyle = cover.accentColor;
  ctx.lineWidth = Math.max(2, Math.round(widthPx * 0.003));
  const hasSeededFrames = (cover.shapeLayers ?? []).some((s) => s.face === 'front' && s.templateSeeded);
  if (!hasSeededFrames && (cover.template === 'obsidian-foil' || cover.template === 'ivory-classic')) {
    ctx.strokeRect(ox + pad, oy + pad, widthPx - pad * 2, heightPx - pad * 2);
  } else if (!hasSeededFrames && cover.template === 'editorial-band') {
    ctx.fillStyle = cover.accentColor;
    ctx.fillRect(ox, oy + Math.round(heightPx * 0.62), widthPx, Math.round(heightPx * 0.014));
  } else if (!hasSeededFrames && cover.template === 'minimal-spine') {
    ctx.fillStyle = cover.accentColor;
    ctx.fillRect(ox + pad, oy + pad, Math.round(widthPx * 0.012), heightPx - pad * 2);
  }

  drawShapeLayersOnRect(
    ctx,
    (cover.shapeLayers ?? []).filter((l) => l.face === 'front'),
    ox,
    oy,
    widthPx,
    heightPx,
  );

  await drawGraphicLayersOnRect(
    ctx,
    (cover.graphicLayers ?? []).filter((l) => l.face === 'front'),
    ox,
    oy,
    widthPx,
    heightPx,
  );

  drawPathLayersOnRect(
    ctx,
    (cover.pathLayers ?? []).filter((l) => l.face === 'front'),
    ox,
    oy,
    widthPx,
    heightPx,
  );

  const scaleFactor = widthPx / 400;
  const drawTextElement = (
    text: string,
    placement: BookCoverConfig['elements']['title'],
    options: { italic?: boolean; uppercase?: boolean; weight?: string; color?: string },
  ) => {
    if (!placement.visible || !text.trim()) return;
    const content = (placement.uppercase ?? options.uppercase) ? text.toUpperCase() : text;
    const pxSize = Math.round(placement.fontSize * scaleFactor);
    ctx.save();
    ctx.globalAlpha = placement.opacity ?? 1;
    ctx.fillStyle = placement.color ?? options.color ?? cover.textColor;
    ctx.font = `${(placement.italic ?? options.italic) ? 'italic ' : ''}${placement.fontWeight ?? options.weight ?? '500'} ${pxSize}px ${fontStack}`;
    ctx.textAlign = placement.align;
    ctx.textBaseline = 'middle';
    if (placement.shadowBlur && placement.shadowBlur > 0) {
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = placement.shadowBlur;
    }
    const x = ox + (placement.xPct / 100) * widthPx;
    let y = oy + (placement.yPct / 100) * heightPx;
    const maxW = widthPx - pad * 2.2;
    const lines = wrapCanvasLines(ctx, content, maxW);
    const lineStep = pxSize * (placement.lineHeight ?? 1.18);
    const totalH = (lines.length - 1) * lineStep;
    y -= totalH / 2;
    for (const line of lines) {
      if (placement.strokeWidth && placement.strokeWidth > 0 && placement.strokeColor) {
        ctx.strokeStyle = placement.strokeColor;
        ctx.lineWidth = placement.strokeWidth * scaleFactor;
        ctx.strokeText(line, x, y);
      }
      ctx.fillText(line, x, y);
      y += lineStep;
    }
    ctx.restore();
  };

  drawTextElement(cover.editionLabel, cover.elements.edition, {
    uppercase: true,
    weight: '600',
    color: cover.accentColor,
  });
  drawTextElement(project.title, cover.elements.title, { weight: '600' });
  drawTextElement(project.subtitle, cover.elements.subtitle, { italic: true });
  drawTextElement(penName, cover.elements.author, { uppercase: true, weight: '600' });

  drawCustomTextLayersOnRect(
    ctx,
    (cover.textLayers ?? []).filter((l) => l.face === 'front'),
    fontStack,
    ox,
    oy,
    widthPx,
    heightPx,
  );

  if (cover.elements.signature.visible) {
    if (identity.signatureSvgDataUrl) {
      const sigImg = await loadImage(identity.signatureSvgDataUrl);
      if (sigImg) {
        const sigW = Math.round(widthPx * 0.34);
        const sigH = Math.round(sigW * (sigImg.height / Math.max(1, sigImg.width)));
        const sx = ox + (cover.elements.signature.xPct / 100) * widthPx - sigW / 2;
        const sy = oy + (cover.elements.signature.yPct / 100) * heightPx - sigH / 2;
        ctx.drawImage(sigImg, sx, sy, sigW, sigH);
      }
    } else if (identity.signatureText) {
      drawTextElement(identity.signatureText, cover.elements.signature, {
        italic: true,
        color: cover.accentColor,
      });
    }
  }
  ctx.restore();
}

export async function renderCoverToDataUrl(
  project: BookProject,
  widthPx = 1200,
  heightPx = 1920,
  options: { format?: 'image/png' | 'image/jpeg'; quality?: number; transparentBackground?: boolean } = {},
): Promise<string> {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const fmt = options.format ?? 'image/png';
  await paintFrontFaceOnContext(ctx, project, 0, 0, widthPx, heightPx, {
    transparentBackground: fmt === 'image/png' && Boolean(options.transparentBackground),
  });
  return canvas.toDataURL(fmt, options.quality ?? 0.92);
}

export async function renderCoverToPngDataUrl(
  project: BookProject,
  widthPx = 1200,
  heightPx = 1920,
  transparentBackground = false,
): Promise<string> {
  return renderCoverToDataUrl(project, widthPx, heightPx, {
    format: 'image/png',
    transparentBackground,
  });
}

export async function renderCoverToJpegDataUrl(
  project: BookProject,
  widthPx = 1200,
  heightPx = 1920,
  quality = 0.92,
): Promise<string> {
  return renderCoverToDataUrl(project, widthPx, heightPx, {
    format: 'image/jpeg',
    quality,
  });
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function svgShapeMarkup(s: CoverShapeLayer, boxW: number, boxH: number): string {
  if (s.visible === false) return '';
  const cx = (s.xPct / 100) * boxW;
  const cy = (s.yPct / 100) * boxH;
  const w = (s.widthPct / 100) * boxW;
  const h = s.shape === 'line' ? Math.max(2, s.strokeWidth || 2) : (s.heightPct / 100) * boxH;
  const hw = w / 2;
  const hh = h / 2;
  const fill = s.shape === 'line' || !s.fillColor || s.fillColor === 'transparent' ? 'none' : escapeXml(s.fillColor);
  const stroke = s.strokeWidth > 0 && s.strokeColor ? escapeXml(s.strokeColor) : 'none';
  const sw = s.strokeWidth > 0 ? s.strokeWidth * (boxW / 400) : 0;
  const op = Math.max(0.02, Math.min(1, s.opacity));
  const tf = `translate(${cx.toFixed(1)}, ${cy.toFixed(1)}) rotate(${s.rotationDeg})`;

  if (s.shape === 'circle') {
    return `<ellipse transform="${tf}" cx="0" cy="0" rx="${hw.toFixed(1)}" ry="${hh.toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" opacity="${op}" />`;
  }
  if (s.shape === 'line') {
    return `<line transform="${tf}" x1="${(-hw).toFixed(1)}" y1="0" x2="${hw.toFixed(1)}" y2="0" stroke="${stroke !== 'none' ? stroke : fill}" stroke-width="${Math.max(1.5, sw)}" opacity="${op}" />`;
  }
  if (s.shape === 'triangle') {
    return `<polygon transform="${tf}" points="0,${(-hh).toFixed(1)} ${hw.toFixed(1)},${hh.toFixed(1)} ${(-hw).toFixed(1)},${hh.toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" opacity="${op}" />`;
  }
  if (s.shape === 'diamond') {
    return `<polygon transform="${tf}" points="0,${(-hh).toFixed(1)} ${hw.toFixed(1)},0 0,${hh.toFixed(1)} ${(-hw).toFixed(1)},0" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" opacity="${op}" />`;
  }
  if (s.shape === 'octagon') {
    const cxO = (hw * 0.42).toFixed(1);
    const cyO = (hh * 0.42).toFixed(1);
    const pts = `-${cxO},${(-hh).toFixed(1)} ${cxO},${(-hh).toFixed(1)} ${hw.toFixed(1)},-${cyO} ${hw.toFixed(1)},${cyO} ${cxO},${hh.toFixed(1)} -${cxO},${hh.toFixed(1)} ${(-hw).toFixed(1)},${cyO} ${(-hw).toFixed(1)},-${cyO}`;
    return `<polygon transform="${tf}" points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" opacity="${op}" />`;
  }
  if (s.shape === 'arrow') {
    const sh = (hh * 0.42).toFixed(1);
    const hs = (hw * 0.28).toFixed(1);
    const pts = `${(-hw).toFixed(1)},-${sh} ${hs},-${sh} ${hs},${(-hh).toFixed(1)} ${hw.toFixed(1)},0 ${hs},${hh.toFixed(1)} ${hs},${sh} ${(-hw).toFixed(1)},${sh}`;
    return `<polygon transform="${tf}" points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" opacity="${op}" />`;
  }
  if (s.shape === 'ribbon') {
    const notch = Math.min(hw * 0.16, 18).toFixed(1);
    const pts = `${(-hw).toFixed(1)},${(-hh).toFixed(1)} ${hw.toFixed(1)},${(-hh).toFixed(1)} ${(hw - Number(notch)).toFixed(1)},0 ${hw.toFixed(1)},${hh.toFixed(1)} ${(-hw).toFixed(1)},${hh.toFixed(1)} ${(-hw + Number(notch)).toFixed(1)},0`;
    return `<polygon transform="${tf}" points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" opacity="${op}" />`;
  }
  if (s.shape === 'plaque') {
    const n = Math.min(hw * 0.25, hh * 0.25, 18);
    const pts = `${(-hw + n).toFixed(1)},${(-hh).toFixed(1)} ${(hw - n).toFixed(1)},${(-hh).toFixed(1)} ${hw.toFixed(1)},${(-hh + n).toFixed(1)} ${hw.toFixed(1)},${(hh - n).toFixed(1)} ${(hw - n).toFixed(1)},${hh.toFixed(1)} ${(-hw + n).toFixed(1)},${hh.toFixed(1)} ${(-hw).toFixed(1)},${(hh - n).toFixed(1)} ${(-hw).toFixed(1)},${(-hh + n).toFixed(1)}`;
    return `<polygon transform="${tf}" points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" opacity="${op}" />`;
  }
  if (s.shape === 'star' || s.shape === 'burst' || s.shape === 'polygon') {
    const pts: string[] = [];
    const isPoly = s.shape === 'polygon';
    const spikes = isPoly ? Math.max(3, Math.min(16, s.polygonSides ?? 6)) : s.shape === 'burst' ? Math.max(8, Math.min(24, s.starPoints ?? 12)) : Math.max(3, Math.min(16, s.starPoints ?? 5));
    const total = isPoly ? spikes : spikes * 2;
    const innerR = s.shape === 'burst' ? (s.starInnerRatio ?? 0.68) : (s.starInnerRatio ?? 0.42);
    for (let i = 0; i < total; i++) {
      const ang = (i * Math.PI * 2) / total - Math.PI / 2;
      const rx = !isPoly && i % 2 === 1 ? hw * innerR : hw;
      const ry = !isPoly && i % 2 === 1 ? hh * innerR : hh;
      pts.push(`${(Math.cos(ang) * rx).toFixed(1)},${(Math.sin(ang) * ry).toFixed(1)}`);
    }
    return `<polygon transform="${tf}" points="${pts.join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" opacity="${op}" />`;
  }
  if (s.shape === 'parallelogram') {
    const sk = hw * 0.32;
    const pts = `${(-hw + sk).toFixed(1)},${(-hh).toFixed(1)} ${hw.toFixed(1)},${(-hh).toFixed(1)} ${(hw - sk).toFixed(1)},${hh.toFixed(1)} ${(-hw).toFixed(1)},${hh.toFixed(1)}`;
    return `<polygon transform="${tf}" points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" opacity="${op}" />`;
  }
  if (s.shape === 'cross') {
    const aw = (hw * 0.34).toFixed(1);
    const ah = (hh * 0.34).toFixed(1);
    const pts = `-${aw},${(-hh).toFixed(1)} ${aw},${(-hh).toFixed(1)} ${aw},-${ah} ${hw.toFixed(1)},-${ah} ${hw.toFixed(1)},${ah} ${aw},${ah} ${aw},${hh.toFixed(1)} -${aw},${hh.toFixed(1)} -${aw},${ah} ${(-hw).toFixed(1)},${ah} ${(-hw).toFixed(1)},-${ah} -${aw},-${ah}`;
    return `<polygon transform="${tf}" points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" opacity="${op}" />`;
  }
  if (s.shape === 'shield') {
    const d = `M ${(-hw).toFixed(1)},${(-hh).toFixed(1)} L ${hw.toFixed(1)},${(-hh).toFixed(1)} L ${hw.toFixed(1)},${(hh * 0.08).toFixed(1)} C ${hw.toFixed(1)},${(hh * 0.58).toFixed(1)} ${(hw * 0.55).toFixed(1)},${(hh * 0.85).toFixed(1)} 0,${hh.toFixed(1)} C ${(-hw * 0.55).toFixed(1)},${(hh * 0.85).toFixed(1)} ${(-hw).toFixed(1)},${(hh * 0.58).toFixed(1)} ${(-hw).toFixed(1)},${(hh * 0.08).toFixed(1)} Z`;
    return `<path transform="${tf}" d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" opacity="${op}" />`;
  }
  if (s.shape === 'wave') {
    const amp = hh * 0.46;
    const topY = -hh + amp;
    const d = `M ${(-hw).toFixed(1)},${hh.toFixed(1)} L ${(-hw).toFixed(1)},${topY.toFixed(1)} C ${(-hw * 0.45).toFixed(1)},${(-hh - amp * 0.45).toFixed(1)} ${(-hw * 0.4).toFixed(1)},${(-hh + amp * 1.4).toFixed(1)} 0,${topY.toFixed(1)} C ${(hw * 0.4).toFixed(1)},${(-hh - amp * 0.5).toFixed(1)} ${(hw * 0.45).toFixed(1)},${(-hh + amp * 1.5).toFixed(1)} ${hw.toFixed(1)},${topY.toFixed(1)} L ${hw.toFixed(1)},${hh.toFixed(1)} Z`;
    return `<path transform="${tf}" d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" opacity="${op}" />`;
  }
  if (s.shape === 'crescent') {
    const d = `M ${(hw * 0.25).toFixed(1)},${(-hh * 0.96).toFixed(1)} A ${hw.toFixed(1)},${hh.toFixed(1)} 0 1 0 ${(hw * 0.65).toFixed(1)},${(hh * 0.72).toFixed(1)} A ${(hw * 0.74).toFixed(1)},${(hh * 0.74).toFixed(1)} 0 1 1 ${(hw * 0.25).toFixed(1)},${(-hh * 0.96).toFixed(1)} Z`;
    return `<path transform="${tf}" d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" opacity="${op}" />`;
  }
  const rx = s.shape === 'arch' ? hw.toFixed(1) : Math.min(s.cornerRadius || 0, hw, hh);
  return `<rect transform="${tf}" x="${(-hw).toFixed(1)}" y="${(-hh).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" opacity="${op}" />`;
}

export function renderCoverToVectorSvg(
  project: BookProject,
  widthPx = 1200,
  heightPx = 1920,
): string {
  const cover = project.cover ?? defaultBookCover(project);
  const identity = ensureAuthorIdentity(project);
  const penName = identity.penName || project.author || 'Author';
  const fontStack = resolveEffectiveFontCss(
    project.typography.fontFamily,
    cover.customFontFamily || project.typography.customFontFamily,
  );
  const scaleFactor = widthPx / 400;
  const pad = Math.round(widthPx * 0.075);

  const defs: string[] = [];
  let bgFill = escapeXml(cover.backgroundColor);
  if (cover.bgMode === 'linear-gradient') {
    defs.push(
      `<linearGradient id="qvBgGrad" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${escapeXml(cover.backgroundColor)}" /><stop offset="100%" stop-color="${escapeXml(cover.bgGradientEnd || cover.accentColor)}" /></linearGradient>`,
    );
    bgFill = 'url(#qvBgGrad)';
  } else if (cover.bgMode === 'radial-gradient') {
    defs.push(
      `<radialGradient id="qvBgGrad" cx="50%" cy="35%" r="72%"><stop offset="0%" stop-color="${escapeXml(cover.bgGradientEnd || cover.accentColor)}" /><stop offset="100%" stop-color="${escapeXml(cover.backgroundColor)}" /></radialGradient>`,
    );
    bgFill = 'url(#qvBgGrad)';
  }

  const shapesMarkup = [...(cover.shapeLayers ?? [])]
    .filter((s) => s.face === 'front')
    .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
    .map((s) => svgShapeMarkup(s, widthPx, heightPx))
    .join('\n  ');

  const graphicsMarkup = [...(cover.graphicLayers ?? [])]
    .filter((g) => g.face === 'front' && g.visible !== false)
    .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
    .map((g) => {
      const w = (Math.max(2, Math.min(300, g.widthPct)) / 100) * widthPx;
      const cx = (g.xPct / 100) * widthPx;
      const cy = (g.yPct / 100) * heightPx;
      const sx = g.flipX ? -1 : 1;
      const sy = g.flipY ? -1 : 1;
      const safeRotation = Number(g.rotationDeg) || 0;
      const safeOpacity = Math.max(0, Math.min(1, Number(g.opacity ?? 1)));
      const safeHref = /^(?:data:image\/(?:png|jpeg|jpg|webp|gif|svg\+xml);base64,|blob:)/i.test(g.dataUrl)
        ? g.dataUrl
        : '';
      return `<g transform="translate(${cx.toFixed(1)}, ${cy.toFixed(1)}) rotate(${safeRotation}) scale(${sx}, ${sy})" opacity="${safeOpacity}"><image href="${escapeXml(safeHref)}" x="${(-w / 2).toFixed(1)}" y="${(-w / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${w.toFixed(1)}" preserveAspectRatio="xMidYMid meet" /></g>`;
    })
    .join('\n  ');

  const renderCoreText = (
    text: string,
    placement: BookCoverConfig['elements']['title'],
    fallbackColor: string,
    fallbackWeight = '500',
    uppercase = false,
  ) => {
    if (!placement.visible || !text.trim()) return '';
    const content = (placement.uppercase ?? uppercase) ? text.toUpperCase() : text;
    const x = (placement.xPct / 100) * widthPx;
    const y = (placement.yPct / 100) * heightPx;
    const anchor = placement.align === 'left' ? 'start' : placement.align === 'right' ? 'end' : 'middle';
    const pxSize = Math.round(placement.fontSize * scaleFactor);
    const safeFont = fontStack.replace(/[;{}<>]/g, '');
    const safeWeight = Math.max(100, Math.min(900, Math.round(Number(placement.fontWeight ?? fallbackWeight) || 600)));
    return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" fill="${escapeXml(placement.color ?? fallbackColor)}" font-family="${escapeXml(safeFont)}" font-size="${Number(pxSize) || 24}" font-weight="${safeWeight}" text-anchor="${escapeXml(anchor)}" dominant-baseline="central">${escapeXml(content)}</text>`;
  };

  const customTextsMarkup = [...(cover.textLayers ?? [])]
    .filter((t) => t.face === 'front' && t.visible !== false && t.text.trim())
    .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
    .map((tl) => {
      const x = (tl.xPct / 100) * widthPx;
      const y = (tl.yPct / 100) * heightPx;
      const anchor = tl.align === 'left' ? 'start' : tl.align === 'right' ? 'end' : 'middle';
      const pxSize = Math.round(tl.fontSize * scaleFactor);
      const tf = `translate(${x.toFixed(1)}, ${y.toFixed(1)}) rotate(${Number(tl.rotationDeg) || 0})`;
      const content = tl.uppercase ? tl.text.toUpperCase() : tl.text;
      const layerStack = tl.fontFamily
        ? resolveEffectiveFontCss('garamond', tl.fontFamily)
        : fontStack;
      const safeFont = layerStack.replace(/[;{}<>]/g, '');
      const safeOpacity = Math.max(0, Math.min(1, Number(tl.opacity ?? 1)));
      const safeWeight = Math.max(100, Math.min(900, Math.round(Number(tl.fontWeight) || 600)));
      return `<text transform="${tf}" x="0" y="0" fill="${escapeXml(tl.color)}" opacity="${safeOpacity}" font-family="${escapeXml(safeFont)}" font-size="${Number(pxSize) || 24}" font-weight="${safeWeight}" font-style="${tl.italic ? 'italic' : 'normal'}" text-anchor="${escapeXml(anchor)}" dominant-baseline="central">${escapeXml(content)}</text>`;
    })
    .join('\n  ');

  const pathsMarkup = [...(cover.pathLayers ?? [])]
    .filter((p) => p.face === 'front' && p.visible !== false && p.points.length >= 2)
    .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
    .map((p, idx) => {
      const d = buildSvgPathD(p.points, p.closed, p.subpaths, widthPx, heightPx, 0, 0);
      const b = computePathBounds(p);
      const cxPx = ((b.cx / 100) * widthPx).toFixed(1);
      const cyPx = ((b.cy / 100) * heightPx).toFixed(1);
      let fill = p.fillColor && p.fillColor !== 'transparent' ? escapeXml(p.fillColor) : 'none';
      if (fill !== 'none' && p.gradientEndColor && p.gradientMode && p.gradientMode !== 'solid') {
        const gid = `qvPathGrad_${idx}`;
        if (p.gradientMode === 'radial') {
          defs.push(`<radialGradient id="${gid}" cx="50%" cy="50%" r="60%"><stop offset="0%" stop-color="${escapeXml(p.fillColor)}" /><stop offset="100%" stop-color="${escapeXml(p.gradientEndColor)}" /></radialGradient>`);
        } else {
          defs.push(`<linearGradient id="${gid}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${escapeXml(p.fillColor)}" /><stop offset="100%" stop-color="${escapeXml(p.gradientEndColor)}" /></linearGradient>`);
        }
        fill = `url(#${gid})`;
      }
      const stroke = p.strokeWidth > 0 && p.strokeColor ? escapeXml(p.strokeColor) : 'none';
      const sw = p.strokeWidth > 0 ? (p.strokeWidth * scaleFactor).toFixed(1) : '0';
      const dashMap: Record<string, string> = {
        dashed: `${8 * scaleFactor} ${6 * scaleFactor}`,
        dotted: `${2 * scaleFactor} ${4 * scaleFactor}`,
        'dash-dot': `${9 * scaleFactor} ${4 * scaleFactor} ${2 * scaleFactor} ${4 * scaleFactor}`,
        'long-dash': `${16 * scaleFactor} ${6 * scaleFactor}`,
      };
      const dashAttr = p.strokeDash && dashMap[p.strokeDash] ? ` stroke-dasharray="${dashMap[p.strokeDash]}"` : '';
      const safeCap = p.strokeCap === 'butt' || p.strokeCap === 'square' ? p.strokeCap : 'round';
      const safeJoin = p.strokeJoin === 'miter' || p.strokeJoin === 'bevel' ? p.strokeJoin : 'round';
      const safeRule = p.fillRule === 'evenodd' ? 'evenodd' : 'nonzero';
      const safeBlendModes = new Set([
        'multiply',
        'screen',
        'overlay',
        'darken',
        'lighten',
        'soft-light',
        'hard-light',
        'difference',
        'exclusion',
        'hue',
        'saturation',
        'color',
        'luminosity',
      ]);
      const blendStyle = p.blendMode && safeBlendModes.has(p.blendMode) ? ` style="mix-blend-mode:${p.blendMode}"` : '';
      const needsTf = Boolean(p.rotationDeg) || Boolean(p.flipX) || Boolean(p.flipY);
      const tf = needsTf
        ? ` transform="translate(${cxPx}, ${cyPx}) rotate(${Number(p.rotationDeg) || 0}) scale(${p.flipX ? -1 : 1}, ${p.flipY ? -1 : 1}) translate(-${cxPx}, -${cyPx})"`
        : '';
      return `<path${tf} d="${escapeXml(d)}" fill="${fill}" fill-rule="${safeRule}" stroke="${stroke}" stroke-width="${Number(sw) || 0}" stroke-linecap="${safeCap}" stroke-linejoin="${safeJoin}"${dashAttr} opacity="${Math.max(0, Math.min(1, Number(p.opacity ?? 1)))}"${blendStyle} />`;
    })
    .join('\n  ');

  const bgImageHref =
    cover.backgroundImageDataUrl &&
    /^(?:data:image\/(?:png|jpeg|jpg|webp|gif|svg\+xml);base64,|blob:)/i.test(cover.backgroundImageDataUrl)
      ? cover.backgroundImageDataUrl
      : '';
  const bgImageOverlayOpacity = Math.max(0, Math.min(0.9, Number(cover.imageOverlayOpacity ?? 0.35)));
  const bgImageMarkup = bgImageHref
    ? `<image href="${escapeXml(bgImageHref)}" x="0" y="0" width="${widthPx}" height="${heightPx}" preserveAspectRatio="xMidYMid slice" />
  <rect width="${widthPx}" height="${heightPx}" fill="${escapeXml(cover.backgroundColor)}" opacity="${bgImageOverlayOpacity}" />`
    : '';

  const frameBorder =
    cover.template === 'obsidian-foil' || cover.template === 'ivory-classic'
      ? `<rect x="${pad}" y="${pad}" width="${widthPx - pad * 2}" height="${heightPx - pad * 2}" fill="none" stroke="${escapeXml(cover.accentColor)}" stroke-width="${Math.max(2, Math.round(widthPx * 0.003))}" />`
      : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}" viewBox="0 0 ${widthPx} ${heightPx}">
  ${defs.length ? `<defs>${defs.join('')}</defs>` : ''}
  <rect width="${widthPx}" height="${heightPx}" fill="${bgFill}" />
  ${bgImageMarkup}
  ${frameBorder}
  ${shapesMarkup}
  ${graphicsMarkup}
  ${pathsMarkup}
  ${renderCoreText(cover.editionLabel, cover.elements.edition, cover.accentColor, '600', true)}
  ${renderCoreText(project.title, cover.elements.title, cover.textColor, '600')}
  ${renderCoreText(project.subtitle, cover.elements.subtitle, cover.textColor, '400')}
  ${renderCoreText(penName, cover.elements.author, cover.textColor, '600', true)}
  ${customTextsMarkup}
</svg>`;
}

export async function renderFullWrapToPngDataUrl(
  project: BookProject,
  faceW = 1000,
  faceH = 1500,
): Promise<string> {
  if (typeof document === 'undefined') return '';
  const cover = ensureCoverDefaults(project.cover ?? defaultBookCover(project), project);
  const identity = ensureAuthorIdentity(project);
  const penName = identity.penName || project.author || 'Author';
  const spineIn = estimateSpineInches(project);
  const spineW = Math.max(90, Math.round((spineIn / 6) * faceW));
  const totalW = faceW * 2 + spineW;

  const canvas = document.createElement('canvas');
  canvas.width = totalW;
  canvas.height = faceH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const fontStack = resolveEffectiveFontCss(
    project.typography.fontFamily,
    cover.customFontFamily || project.typography.customFontFamily,
  );

  // Seamless full-wrap background image spanning across back + spine + front if enabled
  if (cover.bgImageSpanWrap && cover.backgroundImageDataUrl) {
    const art = await loadImage(cover.backgroundImageDataUrl);
    if (art) {
      const scale = Math.max(totalW / art.width, faceH / art.height);
      const dw = art.width * scale;
      const dh = art.height * scale;
      ctx.save();
      const b = cover.bgBrightnessPct ?? 100;
      const c = cover.bgContrastPct ?? 100;
      const s = cover.bgSaturationPct ?? 100;
      const bl = cover.bgBlurPx ?? 0;
      if ('filter' in ctx && (b !== 100 || c !== 100 || s !== 100 || bl > 0)) {
        ctx.filter = `brightness(${b}%) contrast(${c}%) saturate(${s}%) blur(${bl}px)`;
      }
      ctx.drawImage(art, (totalW - dw) / 2, (faceH - dh) / 2, dw, dh);
      ctx.restore();
      ctx.fillStyle = cover.backgroundColor;
      ctx.globalAlpha = Math.max(0, Math.min(0.9, cover.imageOverlayOpacity ?? 0.45));
      ctx.fillRect(0, 0, totalW, faceH);
      ctx.globalAlpha = 1;
    }
  } else {
    // Back face backdrop & Photo FX
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, faceW, faceH);
    ctx.clip();
    await paintFaceBackdropOnContext(ctx, cover, 'back', 0, 0, faceW, faceH, false);
    ctx.restore();

    // Spine face backdrop & Photo FX
    ctx.save();
    ctx.beginPath();
    ctx.rect(faceW, 0, spineW, faceH);
    ctx.clip();
    await paintFaceBackdropOnContext(ctx, cover, 'spine', faceW, 0, spineW, faceH, false);
    ctx.restore();
  }

  // Back face vector/graphic/text layers (full-wrap clipped so elements can bridge back/spine/front seams)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, totalW, faceH);
  ctx.clip();
  drawShapeLayersOnRect(ctx, (cover.shapeLayers ?? []).filter((l) => l.face === 'back'), 0, 0, faceW, faceH);
  await drawGraphicLayersOnRect(ctx, (cover.graphicLayers ?? []).filter((l) => l.face === 'back'), 0, 0, faceW, faceH);
  drawPathLayersOnRect(ctx, (cover.pathLayers ?? []).filter((l) => l.face === 'back'), 0, 0, faceW, faceH);
  drawCustomTextLayersOnRect(ctx, (cover.textLayers ?? []).filter((l) => l.face === 'back'), fontStack, 0, 0, faceW, faceH);

  const scaleFactor = faceW / 400;
  const bhCfg = cover.faceElements?.['back-headline'];
  if (bhCfg?.visible !== false) {
    const headline = cover.backHeadline || project.title;
    if (headline.trim()) {
      const sz = Math.round((bhCfg?.fontSize ?? 18) * scaleFactor);
      const bx = ((bhCfg?.xPct ?? 50) / 100) * faceW;
      const by = ((bhCfg?.yPct ?? 15) / 100) * faceH;
      const boxW = ((bhCfg?.widthPct ?? 80) / 100) * faceW;
      ctx.save();
      ctx.fillStyle = bhCfg?.color || cover.accentColor;
      ctx.font = `${bhCfg?.italic ? 'italic ' : ''}${bhCfg?.fontWeight ?? '600'} ${sz}px ${bhCfg?.fontFamily ? resolveEffectiveFontCss('garamond', bhCfg.fontFamily) : fontStack}`;
      ctx.textAlign = bhCfg?.align ?? 'left';
      ctx.textBaseline = 'middle';
      ctx.globalAlpha = bhCfg?.opacity ?? 1;
      const tx = bhCfg?.align === 'left' ? bx - boxW / 2 : bhCfg?.align === 'right' ? bx + boxW / 2 : bx;
      let ly = by;
      for (const line of wrapCanvasLines(ctx, headline, boxW)) {
        ctx.fillText(line, tx, ly);
        ly += sz * (bhCfg?.lineHeight ?? 1.25);
      }
      ctx.restore();
    }
  }
  const bbCfg = cover.faceElements?.['back-blurb'];
  if (bbCfg?.visible !== false && cover.backBlurb.trim()) {
    const sz = Math.round((bbCfg?.fontSize ?? 13) * scaleFactor);
    const bx = ((bbCfg?.xPct ?? 50) / 100) * faceW;
    const by = ((bbCfg?.yPct ?? 40) / 100) * faceH;
    const boxW = ((bbCfg?.widthPct ?? 80) / 100) * faceW;
    const lines = wrapCanvasLines(ctx, cover.backBlurb, boxW);
    const step = sz * (bbCfg?.lineHeight ?? 1.55);
    ctx.save();
    ctx.fillStyle = bbCfg?.color || cover.textColor;
    ctx.font = `${bbCfg?.italic ? 'italic ' : ''}${bbCfg?.fontWeight ?? '400'} ${sz}px ${bbCfg?.fontFamily ? resolveEffectiveFontCss('garamond', bbCfg.fontFamily) : fontStack}`;
    ctx.textAlign = bbCfg?.align ?? 'left';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = bbCfg?.opacity ?? 0.9;
    const tx = bbCfg?.align === 'left' ? bx - boxW / 2 : bbCfg?.align === 'right' ? bx + boxW / 2 : bx;
    let ly = by - ((lines.length - 1) * step) / 2;
    for (const line of lines) {
      ctx.fillText(line, tx, ly);
      ly += step;
    }
    ctx.restore();
  }
  const bioCfg = cover.faceElements?.['author-bio'];
  if (bioCfg?.visible !== false && cover.authorBio?.trim()) {
    const sz = Math.round((bioCfg?.fontSize ?? 11.5) * scaleFactor);
    const bx = ((bioCfg?.xPct ?? 50) / 100) * faceW;
    const by = ((bioCfg?.yPct ?? 68) / 100) * faceH;
    const boxW = ((bioCfg?.widthPct ?? 80) / 100) * faceW;
    const lines = wrapCanvasLines(ctx, cover.authorBio, boxW);
    const step = sz * (bioCfg?.lineHeight ?? 1.5);
    ctx.save();
    ctx.fillStyle = bioCfg?.color || cover.textColor;
    ctx.font = `${bioCfg?.italic ? 'italic ' : ''}${bioCfg?.fontWeight ?? '400'} ${sz}px ${bioCfg?.fontFamily ? resolveEffectiveFontCss('garamond', bioCfg.fontFamily) : fontStack}`;
    ctx.textAlign = bioCfg?.align ?? 'left';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = bioCfg?.opacity ?? 0.78;
    const tx = bioCfg?.align === 'left' ? bx - boxW / 2 : bioCfg?.align === 'right' ? bx + boxW / 2 : bx;
    let ly = by - ((lines.length - 1) * step) / 2;
    for (const line of lines) {
      ctx.fillText(line, tx, ly);
      ly += step;
    }
    ctx.restore();
  }

  // Customized scanner code rendering on designated face (back/front/spine)
  const barcode = cover.barcode;
  if (barcode && barcode.visible && cover.showBarcodeBox !== false) {
    const svgUrl = encodeSvgStringToDataUrl(buildScannerCodeSvgMarkup(barcode));
    const bcImg = await loadImage(svgUrl);
    if (bcImg) {
      const targetRect =
        barcode.face === 'front'
          ? { ox: faceW + spineW, w: faceW }
          : barcode.face === 'spine'
            ? { ox: faceW, w: spineW }
            : { ox: 0, w: faceW };
      const bw = (barcode.widthPct / 100) * targetRect.w;
      const bh = (barcode.heightPct / 100) * faceH;
      const cx = targetRect.ox + (barcode.xPct / 100) * targetRect.w;
      const cy = (barcode.yPct / 100) * faceH;
      ctx.save();
      ctx.globalAlpha = barcode.opacity ?? 1;
      ctx.translate(cx, cy);
      ctx.rotate(((barcode.rotationDeg || 0) * Math.PI) / 180);
      ctx.drawImage(bcImg, -bw / 2, -bh / 2, bw, bh);
      ctx.restore();
    }
  }
  ctx.restore();

  // Spine layers & text (full-wrap clipped for seam-bridging elements)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, totalW, faceH);
  ctx.clip();
  drawShapeLayersOnRect(ctx, (cover.shapeLayers ?? []).filter((l) => l.face === 'spine'), faceW, 0, spineW, faceH);
  await drawGraphicLayersOnRect(ctx, (cover.graphicLayers ?? []).filter((l) => l.face === 'spine'), faceW, 0, spineW, faceH);
  drawPathLayersOnRect(ctx, (cover.pathLayers ?? []).filter((l) => l.face === 'spine'), faceW, 0, spineW, faceH);
  const spCfg = cover.faceElements?.['spine-title'];
  if (spCfg?.visible !== false) {
    ctx.save();
    ctx.translate(faceW + ((spCfg?.xPct ?? 50) / 100) * spineW, ((spCfg?.yPct ?? 50) / 100) * faceH);
    ctx.rotate(Math.PI / 2 + (((spCfg?.rotationDeg ?? 0) * Math.PI) / 180));
    ctx.fillStyle = spCfg?.color || cover.accentColor;
    ctx.globalAlpha = spCfg?.opacity ?? 1;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.round(spineW * 0.34)}px ${fontStack}`;
    ctx.fillText(`${cover.spineTitle || project.title}  —  ${penName}`, 0, 0);
    ctx.restore();
  }
  ctx.restore();

  // Front face (clipped to full wrap width so overhanging front elements bridge seams)
  await paintFrontFaceOnContext(ctx, project, faceW + spineW, 0, faceW, faceH, {
    transparentBackground: Boolean(cover.bgImageSpanWrap && cover.backgroundImageDataUrl),
    outerClip: { x: 0, w: totalW },
  });

  // Trim seam hairlines
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(faceW, 0);
  ctx.lineTo(faceW, faceH);
  ctx.moveTo(faceW + spineW, 0);
  ctx.lineTo(faceW + spineW, faceH);
  ctx.stroke();

  return canvas.toDataURL('image/png');
}
