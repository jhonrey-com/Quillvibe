import { safeJsonParse } from './extensions';
import type {
  AlarmRingtoneId,
  AppThemeId,
  BookProject,
  PaperTheme,
  QuillvibeSettings,
  StudioViewId,
  ToolbarDisplayMode,
  ToolTier,
  WindowTitleMode,
} from './types';

const SETTINGS_STORAGE_KEY = 'quillvibe.settings.v2';
const LEGACY_SETTINGS_KEY = 'bookvibe.settings.v1';

export const DEFAULT_SETTINGS: QuillvibeSettings = {
  appTheme: 'ivory',
  toolTier: 'basic',
  toolbarDisplayMode: 'balanced',
  uiDensity: 'comfortable',
  editorFontFamily: '',
  editorFontSizePx: 18,
  editorLineHeight: 1.72,
  editorSheetMaxWidthPx: 820,
  binderWidthPx: 256,
  inspectorWidthPx: 288,
  studioLeftWidthPx: 296,
  studioRightWidthPx: 276,
  autoSaveDelayMs: 320,
  reducedMotionOverride: 'system',
  developerMode: false,
  defaultImprint: 'Independent Press',
  showOnboardingHints: true,
  windowTitleMode: 'book',
  windowTitleCustom: '',
  immersiveShowClock: true,
  immersiveShowDate: false,
  immersiveShowTimer: true,
  immersiveShowWords: true,
  immersiveShowTarget: true,
  immersiveShowBattery: true,
  immersiveShowMedia: true,
  immersiveShowAlarm: true,
  alarmRingtone: 'warm-chime',
  alarmVolume: 0.65,
  alarmSystemNotification: true,
  customAlarmFileName: '',
  detailedTooltips: false,
  enableSpellcheck: false,
  disableBrowserWritingExtensions: false,
  enableRichFormatting: true,
  confirmBeforeUnlock: false,
  enableDesktopBookTabs: true,
  enableSmoothAnimations: true,
  linkPaperThemeToAppTheme: false,
  immersiveHudX: -1,
  immersiveHudY: 12,
  immersiveHudCollapsed: false,
};

let memorySettings: QuillvibeSettings = { ...DEFAULT_SETTINGS };

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(min, Math.min(max, n)));
}

function normalizeTheme(val: unknown): AppThemeId {
  return val === 'system' || val === 'parchment' || val === 'obsidian' || val === 'ivory'
    ? val
    : DEFAULT_SETTINGS.appTheme;
}

export function resolveEffectiveTheme(theme: AppThemeId): 'ivory' | 'parchment' | 'obsidian' {
  if (theme === 'system') {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'obsidian' : 'ivory';
    }
    return 'ivory';
  }
  return theme;
}

function normalizeTier(val: unknown): ToolTier {
  return val === 'basic' || val === 'intermediate' || val === 'advanced'
    ? val
    : DEFAULT_SETTINGS.toolTier;
}

function normalizeToolbarMode(val: unknown): ToolbarDisplayMode {
  return val === 'icons' || val === 'balanced' || val === 'detailed'
    ? val
    : DEFAULT_SETTINGS.toolbarDisplayMode;
}

function normalizeWindowTitleMode(val: unknown): WindowTitleMode {
  return val === 'book' || val === 'author' || val === 'section' || val === 'brand' || val === 'custom'
    ? val
    : DEFAULT_SETTINGS.windowTitleMode;
}

const BUILTIN_RINGTONE_IDS = new Set<string>([
  'warm-chime',
  'brass-bell',
  'wood-marimba',
  'harbor-gong',
  'acoustic-arp',
  'radial-chime',
  'rhodes-dawn',
  'kalimba-sun',
  'westminster-bells',
  'celesta-musicbox',
  'braun-quartz',
  'chrono-watch',
  'zen-windchime',
  'grand-piano',
  'custom-device-audio',
]);

const OS_RINGTONE_RE = /^os:[A-Za-z0-9 _().-]{1,80}\.(wav|aiff|aif|caf|oga|ogg|mp3)$/i;

export function normalizeAlarmRingtone(val: unknown): AlarmRingtoneId {
  if (typeof val !== 'string') return DEFAULT_SETTINGS.alarmRingtone;
  const trimmed = val.trim();
  if (BUILTIN_RINGTONE_IDS.has(trimmed) || OS_RINGTONE_RE.test(trimmed)) {
    return trimmed as AlarmRingtoneId;
  }
  return DEFAULT_SETTINGS.alarmRingtone;
}

export function sanitizeSettings(raw: Partial<QuillvibeSettings>): QuillvibeSettings {
  const volNum = Number(raw.alarmVolume);
  const cleanVol = Number.isFinite(volNum) ? Math.max(0.05, Math.min(1, volNum)) : DEFAULT_SETTINGS.alarmVolume;
  return {
    appTheme: normalizeTheme(raw.appTheme),
    toolTier: normalizeTier(raw.toolTier),
    toolbarDisplayMode: normalizeToolbarMode(raw.toolbarDisplayMode),
    uiDensity: raw.uiDensity === 'compact' ? 'compact' : 'comfortable',
    editorFontFamily: typeof raw.editorFontFamily === 'string' ? raw.editorFontFamily.slice(0, 180) : '',
    editorFontSizePx: clampInt(raw.editorFontSizePx, 13, 28, DEFAULT_SETTINGS.editorFontSizePx),
    editorLineHeight: Math.max(1.3, Math.min(2.2, Number(raw.editorLineHeight) || DEFAULT_SETTINGS.editorLineHeight)),
    editorSheetMaxWidthPx: clampInt(raw.editorSheetMaxWidthPx, 540, 1080, DEFAULT_SETTINGS.editorSheetMaxWidthPx),
    binderWidthPx: clampInt(raw.binderWidthPx, 190, 440, DEFAULT_SETTINGS.binderWidthPx),
    inspectorWidthPx: clampInt(raw.inspectorWidthPx, 210, 480, DEFAULT_SETTINGS.inspectorWidthPx),
    studioLeftWidthPx: clampInt(raw.studioLeftWidthPx, 220, 440, DEFAULT_SETTINGS.studioLeftWidthPx),
    studioRightWidthPx: clampInt(raw.studioRightWidthPx, 220, 440, DEFAULT_SETTINGS.studioRightWidthPx),
    autoSaveDelayMs: clampInt(raw.autoSaveDelayMs, 150, 2000, DEFAULT_SETTINGS.autoSaveDelayMs),
    reducedMotionOverride: raw.reducedMotionOverride === 'reduce' ? 'reduce' : 'system',
    developerMode: Boolean(raw.developerMode),
    defaultImprint: typeof raw.defaultImprint === 'string' ? raw.defaultImprint.slice(0, 80) : DEFAULT_SETTINGS.defaultImprint,
    showOnboardingHints: raw.showOnboardingHints !== undefined ? Boolean(raw.showOnboardingHints) : true,
    windowTitleMode: normalizeWindowTitleMode(raw.windowTitleMode),
    windowTitleCustom: typeof raw.windowTitleCustom === 'string' ? raw.windowTitleCustom.slice(0, 120) : '',
    immersiveShowClock: raw.immersiveShowClock !== undefined ? Boolean(raw.immersiveShowClock) : true,
    immersiveShowDate: raw.immersiveShowDate !== undefined ? Boolean(raw.immersiveShowDate) : false,
    immersiveShowTimer: raw.immersiveShowTimer !== undefined ? Boolean(raw.immersiveShowTimer) : true,
    immersiveShowWords: raw.immersiveShowWords !== undefined ? Boolean(raw.immersiveShowWords) : true,
    immersiveShowTarget: raw.immersiveShowTarget !== undefined ? Boolean(raw.immersiveShowTarget) : true,
    immersiveShowBattery: raw.immersiveShowBattery !== undefined ? Boolean(raw.immersiveShowBattery) : true,
    immersiveShowMedia: raw.immersiveShowMedia !== undefined ? Boolean(raw.immersiveShowMedia) : true,
    immersiveShowAlarm: raw.immersiveShowAlarm !== undefined ? Boolean(raw.immersiveShowAlarm) : true,
    alarmRingtone: normalizeAlarmRingtone(raw.alarmRingtone),
    alarmVolume: cleanVol,
    alarmSystemNotification:
      raw.alarmSystemNotification !== undefined ? Boolean(raw.alarmSystemNotification) : true,
    customAlarmFileName:
      typeof raw.customAlarmFileName === 'string' ? raw.customAlarmFileName.slice(0, 120) : '',
    detailedTooltips: raw.detailedTooltips !== undefined ? Boolean(raw.detailedTooltips) : false,
    enableSpellcheck: raw.enableSpellcheck !== undefined ? Boolean(raw.enableSpellcheck) : false,
    disableBrowserWritingExtensions:
      raw.disableBrowserWritingExtensions !== undefined
        ? Boolean(raw.disableBrowserWritingExtensions)
        : false,
    enableRichFormatting:
      raw.enableRichFormatting !== undefined ? Boolean(raw.enableRichFormatting) : true,
    confirmBeforeUnlock:
      raw.confirmBeforeUnlock !== undefined ? Boolean(raw.confirmBeforeUnlock) : false,
    enableDesktopBookTabs: raw.enableDesktopBookTabs !== undefined ? Boolean(raw.enableDesktopBookTabs) : true,
    enableSmoothAnimations: raw.enableSmoothAnimations !== undefined ? Boolean(raw.enableSmoothAnimations) : true,
    linkPaperThemeToAppTheme: raw.linkPaperThemeToAppTheme !== undefined ? Boolean(raw.linkPaperThemeToAppTheme) : false,
    immersiveHudX: Number.isFinite(Number(raw.immersiveHudX)) ? Math.round(Number(raw.immersiveHudX)) : -1,
    immersiveHudY: Number.isFinite(Number(raw.immersiveHudY)) ? clampInt(raw.immersiveHudY, 0, 2400, 12) : 12,
    immersiveHudCollapsed: Boolean(raw.immersiveHudCollapsed),
  };
}

export function loadSettings(): QuillvibeSettings {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw =
        window.localStorage.getItem(SETTINGS_STORAGE_KEY) ??
        window.localStorage.getItem(LEGACY_SETTINGS_KEY);
      if (raw) {
        memorySettings = sanitizeSettings(safeJsonParse<Partial<QuillvibeSettings>>(raw));
      }
    } catch {
      // Keep defaults on malformed store
    }
  }
  return { ...memorySettings };
}

export function saveSettings(next: QuillvibeSettings): QuillvibeSettings {
  memorySettings = sanitizeSettings(next);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(memorySettings));
    } catch {
      // Ignore quota issues
    }
  }
  return { ...memorySettings };
}

export function isTierAtLeast(current: ToolTier, required: ToolTier): boolean {
  const rank: Record<ToolTier, number> = { basic: 0, intermediate: 1, advanced: 2 };
  return rank[current] >= rank[required];
}

export function formatWorkspaceLayoutName(tier: ToolTier): string {
  if (tier === 'intermediate') return 'Editorial';
  if (tier === 'advanced') return 'Full Studio';
  return 'Focused';
}

export function resolveSectionDisplayName(
  activeView: StudioViewId,
  typesetSubTab?: 'interior' | 'cover' | 'publish',
): string {
  switch (activeView) {
    case 'editor':
      return 'Manuscript';
    case 'corkboard':
      return 'Corkboard';
    case 'outline':
      return 'Outline';
    case 'bible':
      return 'Story Bible';
    case 'graph':
      return 'Story Graph';
    case 'course':
      return 'Book Writing Course';
    case 'help':
      return 'Help & FAQ';
    case 'developer':
      return 'Developer Portal';
    case 'settings':
      return 'Settings, Layouts & Themes';
    case 'manual':
      return 'Help, Course & Manual';
    case 'typeset':
      if (typesetSubTab === 'cover') return 'Book Cover Studio';
      if (typesetSubTab === 'publish') return 'Publish & Author Seal';
      return 'Interior Typeset';
    default:
      return 'Manuscript';
  }
}

/**
 * Formats the browser tab or native desktop window/taskbar title based on user preference.
 */
export function formatAppWindowTitle(
  settings: Pick<QuillvibeSettings, 'windowTitleMode' | 'windowTitleCustom'>,
  project: Pick<BookProject, 'title' | 'author' | 'authorIdentity'>,
  activeView: StudioViewId,
  typesetSubTab: 'interior' | 'cover' | 'publish' = 'interior',
  isDesktop = false,
): string {
  const bookName = project.title?.trim() || 'Untitled Book';
  const authorName =
    project.authorIdentity?.penName?.trim() || project.author?.trim() || 'Author';
  const sectionName = resolveSectionDisplayName(activeView, typesetSubTab);

  switch (settings.windowTitleMode) {
    case 'book':
      return isDesktop ? `Quillvibe - ${bookName}` : `${bookName} — Quillvibe`;
    case 'author':
      return `Quillvibe - ${authorName}`;
    case 'section':
      return `Quillvibe - ${sectionName}`;
    case 'brand':
      return 'Quillvibe';
    case 'custom': {
      const tpl = settings.windowTitleCustom.trim();
      if (!tpl) return 'Quillvibe';
      return tpl
        .replace(/\{book\}/gi, bookName)
        .replace(/\{author\}/gi, authorName)
        .replace(/\{section\}/gi, sectionName);
    }
    default:
      return isDesktop ? `Quillvibe - ${bookName}` : `${bookName} — Quillvibe`;
  }
}

export function mapAppThemeToPaperTheme(theme: AppThemeId): PaperTheme {
  const effective = resolveEffectiveTheme(theme);
  if (effective === 'obsidian') return 'obsidian';
  if (effective === 'parchment') return 'parchment';
  return 'ivory';
}

export function mapPaperThemeToAppTheme(paper: PaperTheme): AppThemeId {
  if (paper === 'obsidian') return 'obsidian';
  if (paper === 'parchment') return 'parchment';
  return 'ivory';
}

export function applySettingsToDocument(settings: QuillvibeSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const effectiveTheme = resolveEffectiveTheme(settings.appTheme);
  root.dataset.theme = effectiveTheme;
  root.dataset.themePref = settings.appTheme;
  root.dataset.tier = settings.toolTier;
  root.dataset.toolbarMode = settings.toolbarDisplayMode;
  root.dataset.density = settings.uiDensity;
  root.dataset.devMode = settings.developerMode ? 'true' : 'false';
  root.dataset.motion = settings.reducedMotionOverride;
  root.dataset.smoothAnimations = settings.enableSmoothAnimations ? 'true' : 'false';
  root.dataset.blockBrowserExt = settings.disableBrowserWritingExtensions ? 'true' : 'false';
  root.dataset.detailedTooltips = settings.detailedTooltips ? 'true' : 'false';

  if (settings.editorFontFamily.trim()) {
    root.style.setProperty('--bv-editor-font', settings.editorFontFamily.trim());
  } else {
    root.style.removeProperty('--bv-editor-font');
  }
  root.style.setProperty('--bv-editor-size', `${settings.editorFontSizePx}px`);
  root.style.setProperty('--bv-editor-lh', String(settings.editorLineHeight));
  root.style.setProperty('--bv-sheet-max-w', `${settings.editorSheetMaxWidthPx}px`);
  root.style.setProperty('--qv-binder-w', `${settings.binderWidthPx}px`);
  root.style.setProperty('--qv-inspector-w', `${settings.inspectorWidthPx}px`);
  root.style.setProperty('--qv-studio-left-w', `${settings.studioLeftWidthPx}px`);
  root.style.setProperty('--qv-studio-right-w', `${settings.studioRightWidthPx}px`);

  const metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.content =
      effectiveTheme === 'obsidian'
        ? '#08080a'
        : effectiveTheme === 'parchment'
          ? '#ebe4d5'
          : '#f6f4ef';
  }
}
