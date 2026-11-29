import { uint8ArrayToBase64 } from './codec';
import {
  ALL_OFFICIAL_EXTENSIONS,
  LEGACY_IMPORT_EXTENSIONS,
  getExtensionDefinition,
} from './extensions';
import { buildDocxBytes } from './docx-export';
import {
  buildEpubBlobBytes,
  buildEpubExportPayload,
  buildHtmlExport,
  buildMarkdownExport,
  buildPlainTextExport,
} from './export';
import { buildTypesetPdfBytes } from './pdf-export';
import type {
  AssociationReport,
  BookProject,
  ExportFormatId,
  LanSessionInfo,
  OpenedFileResult,
  QuillvibeExtension,
} from './types';

const LOCAL_STORAGE_KEY = 'quillvibe.activeProject.v2';
const LEGACY_LOCAL_STORAGE_KEY = 'bookvibe.activeProject.v1';
const LIBRARY_STORAGE_KEY = 'quillvibe.library.v2';
const LEGACY_LIBRARY_STORAGE_KEY = 'bookvibe.library.v1';
const DEFAULT_EXPORT_KEY = 'quillvibe.defaultExport.v2';
const LEGACY_DEFAULT_EXPORT_KEY = 'bookvibe.defaultExport.v1';

const VALID_EXPORT_FORMATS = new Set<string>([
  '.qv',
  '.qvbible',
  '.qvscene',
  '.qvstyle',
  '.qvdesign',
  '.pdf',
  '.epub',
  '.docx',
  '.md',
  '.html',
  '.txt',
]);

export function loadDefaultExportFormat(): ExportFormatId {
  try {
    const val =
      window.localStorage.getItem(DEFAULT_EXPORT_KEY) ??
      window.localStorage.getItem(LEGACY_DEFAULT_EXPORT_KEY);
    if (val === '.quillvibe' || val === '.qvibe' || val === '.qvbook') return '.qv';
    if (val && VALID_EXPORT_FORMATS.has(val)) return val as ExportFormatId;
  } catch {
    // Fallback cleanly
  }
  return '.qv';
}

export function saveDefaultExportFormat(fmt: ExportFormatId): void {
  try {
    window.localStorage.setItem(DEFAULT_EXPORT_KEY, fmt);
  } catch {
    // Ignore quota issues
  }
}

export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as unknown as Record<string, unknown>).__TAURI_INTERNALS__)
  );
}

export function isDesktopShellRuntime(): boolean {
  return (
    isTauriRuntime() ||
    (typeof document !== 'undefined' && document.documentElement.dataset.runtime === 'desktop')
  );
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

function triggerBrowserDownload(filename: string, data: BlobPart, mimeType: string): void {
  const blob = new Blob([data], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}

export function sanitizeSlug(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'quillvibe-manuscript';
}

export async function getStartupOpenedFile(): Promise<OpenedFileResult | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await tauriInvoke<OpenedFileResult | null>('get_startup_opened_file');
  } catch {
    return null;
  }
}

const IDB_NAME = 'quillvibe.storage.v1';
const IDB_STORE = 'kv';

function openStorageDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet(key: string): Promise<string | null> {
  const db = await openStorageDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(key: string, value: string): Promise<boolean> {
  const db = await openStorageDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
      tx.objectStore(IDB_STORE).put(value, key);
    } catch {
      resolve(false);
    }
  });
}

export async function loadPersistedProject(): Promise<string | null> {
  if (isTauriRuntime()) {
    try {
      const nativeData = await tauriInvoke<string | null>('load_default_project');
      if (nativeData) return nativeData;
    } catch {
      // Fallback safely to local storage
    }
  }
  const idbVal = await idbGet(LOCAL_STORAGE_KEY);
  if (idbVal) return idbVal;
  try {
    return (
      window.localStorage.getItem(LOCAL_STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_LOCAL_STORAGE_KEY)
    );
  } catch {
    return null;
  }
}

export async function persistProject(serializedJson: string): Promise<boolean> {
  let saved = false;
  if (isTauriRuntime()) {
    try {
      await tauriInvoke('save_default_project', { payload: serializedJson });
      saved = true;
    } catch {
      // Keep local backup below
    }
  }
  const idbSaved = await idbSet(LOCAL_STORAGE_KEY, serializedJson);
  if (idbSaved) saved = true;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, serializedJson);
    saved = true;
  } catch {
    // Storage quota exceeded or unavailable; clear stale localStorage shadow if IDB succeeded
    if (idbSaved) {
      try {
        window.localStorage.removeItem(LOCAL_STORAGE_KEY);
      } catch {
        // Ignore
      }
    }
  }
  return saved;
}

export async function loadPersistedLibrary(): Promise<string | null> {
  if (isTauriRuntime()) {
    try {
      const data = await tauriInvoke<string | null>('load_book_library');
      if (data) return data;
    } catch {
      // Fallback safely
    }
  }
  const idbVal = await idbGet(LIBRARY_STORAGE_KEY);
  if (idbVal) return idbVal;
  try {
    return (
      window.localStorage.getItem(LIBRARY_STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_LIBRARY_STORAGE_KEY)
    );
  } catch {
    return null;
  }
}

export async function persistLibrary(serializedLibraryJson: string): Promise<boolean> {
  let saved = false;
  if (isTauriRuntime()) {
    try {
      await tauriInvoke('save_book_library', { payload: serializedLibraryJson });
      saved = true;
    } catch {
      // Keep local storage mirror
    }
  }
  const idbSaved = await idbSet(LIBRARY_STORAGE_KEY, serializedLibraryJson);
  if (idbSaved) saved = true;
  try {
    window.localStorage.setItem(LIBRARY_STORAGE_KEY, serializedLibraryJson);
    saved = true;
  } catch {
    // Storage quota exceeded or unavailable; clear stale localStorage shadow if IDB succeeded
    if (idbSaved) {
      try {
        window.localStorage.removeItem(LIBRARY_STORAGE_KEY);
      } catch {
        // Ignore
      }
    }
  }
  return saved;
}

export async function readPickedBrowserFile(file: File): Promise<OpenedFileResult> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const dotIdx = file.name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '.qv';
  const isBinary =
    bytes.length >= 4 &&
    bytes[0] === 0x51 &&
    bytes[1] === 0x56 &&
    bytes[2] === 0x42 &&
    bytes[3] === 0x58;

  return {
    path: file.name,
    filename: file.name,
    extension: ext,
    content: isBinary ? '' : new TextDecoder().decode(bytes),
    bytes,
    isBinary,
  };
}

export async function openQuillvibeFile(): Promise<OpenedFileResult | null> {
  if (isTauriRuntime()) {
    return tauriInvoke<OpenedFileResult | null>('open_quillvibe_file_dialog');
  }

  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = [...ALL_OFFICIAL_EXTENSIONS.map((item) => item.extension), '.qvext', '.bvext'].join(',');
    input.addEventListener(
      'change',
      async () => {
        const file = input.files?.[0];
        if (!file) {
          resolve(null);
          return;
        }
        resolve(await readPickedBrowserFile(file));
      },
      { once: true },
    );
    input.click();
  });
}

export async function importLegacyBookFile(): Promise<OpenedFileResult | null> {
  if (isTauriRuntime()) {
    return tauriInvoke<OpenedFileResult | null>('import_legacy_book_dialog');
  }

  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = LEGACY_IMPORT_EXTENSIONS.map((item) => item.extension).join(',');
    input.addEventListener(
      'change',
      async () => {
        const file = input.files?.[0];
        if (!file) {
          resolve(null);
          return;
        }
        resolve(await readPickedBrowserFile(file));
      },
      { once: true },
    );
    input.click();
  });
}

export async function saveQuillvibeExtensionFile(
  extension: QuillvibeExtension,
  binaryPayload: Uint8Array,
  suggestedBaseName: string,
): Promise<string | null> {
  const def = getExtensionDefinition(extension);
  const base = sanitizeSlug(suggestedBaseName);
  const fullName = `${base}${extension}`;

  if (isTauriRuntime()) {
    return tauriInvoke<string | null>('save_quillvibe_file_dialog', {
      payload: null,
      payloadBase64: uint8ArrayToBase64(binaryPayload),
      suggestedName: base,
      extension,
      description: def?.name ?? 'Quillvibe File',
    });
  }

  const copy = new Uint8Array(binaryPayload.byteLength);
  copy.set(binaryPayload);
  triggerBrowserDownload(fullName, copy.buffer, def?.mimeType ?? 'application/octet-stream');
  return fullName;
}

export async function exportBookAsEpub(
  project: BookProject,
  coverPngDataUrl?: string,
): Promise<string | null> {
  const base = sanitizeSlug(project.title);
  if (isTauriRuntime()) {
    const payload = buildEpubExportPayload(project, coverPngDataUrl);
    return tauriInvoke<string | null>('export_epub_file', {
      payload,
      suggestedName: base,
    });
  }

  const bytes = buildEpubBlobBytes(project, coverPngDataUrl);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  triggerBrowserDownload(`${base}.epub`, copy.buffer, 'application/epub+zip');
  return `${base}.epub`;
}

export async function exportBookAsMarkdown(project: BookProject): Promise<string | null> {
  const base = sanitizeSlug(project.title);
  const md = buildMarkdownExport(project);
  if (isTauriRuntime()) {
    return tauriInvoke<string | null>('export_markdown_file', {
      content: md,
      suggestedName: base,
    });
  }

  triggerBrowserDownload(`${base}.md`, md, 'text/markdown;charset=utf-8');
  return `${base}.md`;
}

export async function exportGenericFile(options: {
  suggestedName: string;
  extension: string;
  description: string;
  mimeType: string;
  textContent?: string;
  binaryBytes?: Uint8Array;
}): Promise<string | null> {
  const cleanExt = options.extension.replace(/^\./, '').toLowerCase();
  const base = sanitizeSlug(options.suggestedName);
  const fullName = `${base}.${cleanExt}`;

  if (isTauriRuntime()) {
    return tauriInvoke<string | null>('export_generic_file', {
      payloadText: options.binaryBytes ? null : (options.textContent ?? ''),
      payloadBase64: options.binaryBytes ? uint8ArrayToBase64(options.binaryBytes) : null,
      suggestedName: base,
      extension: cleanExt,
      description: options.description,
    });
  }

  if (options.binaryBytes) {
    const copy = new Uint8Array(options.binaryBytes.byteLength);
    copy.set(options.binaryBytes);
    triggerBrowserDownload(fullName, copy.buffer, options.mimeType);
  } else {
    triggerBrowserDownload(fullName, options.textContent ?? '', options.mimeType);
  }
  return fullName;
}

export async function exportBookAsPdf(project: BookProject): Promise<string | null> {
  const bytes = buildTypesetPdfBytes(project);
  return exportGenericFile({
    suggestedName: project.title,
    extension: 'pdf',
    description: 'Print-Ready Interior PDF',
    mimeType: 'application/pdf',
    binaryBytes: bytes,
  });
}

export async function exportBookAsDocx(project: BookProject): Promise<string | null> {
  const bytes = buildDocxBytes(project);
  return exportGenericFile({
    suggestedName: project.title,
    extension: 'docx',
    description: 'Standard Word-Compatible Document (.docx)',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    binaryBytes: bytes,
  });
}

export async function exportBookAsHtml(project: BookProject): Promise<string | null> {
  const html = buildHtmlExport(project);
  return exportGenericFile({
    suggestedName: project.title,
    extension: 'html',
    description: 'Standalone Web Book (HTML)',
    mimeType: 'text/html;charset=utf-8',
    textContent: html,
  });
}

export async function exportBookAsPlainText(project: BookProject): Promise<string | null> {
  const txt = buildPlainTextExport(project);
  return exportGenericFile({
    suggestedName: project.title,
    extension: 'txt',
    description: 'Plain Text Manuscript',
    mimeType: 'text/plain;charset=utf-8',
    textContent: txt,
  });
}

export async function exportCoverPngDownload(
  pngDataUrl: string,
  bookTitle: string,
  variant: 'front' | 'wrap' = 'front',
): Promise<string | null> {
  return exportCoverDataUrlDownload(pngDataUrl, bookTitle, 'png', variant);
}

export async function exportCoverDataUrlDownload(
  payload: string,
  bookTitle: string,
  extension: 'png' | 'jpeg' | 'svg',
  variant = 'front',
): Promise<string | null> {
  const base = sanitizeSlug(bookTitle);
  const suggestedName = variant === 'wrap' ? `${base}-full-wrap` : `${base}-cover`;
  if (extension === 'svg') {
    return exportGenericFile({
      suggestedName,
      extension: 'svg',
      description: 'Vector Book Cover SVG',
      mimeType: 'image/svg+xml',
      textContent: payload,
    });
  }
  const b64 = payload.replace(/^data:image\/(png|jpeg);base64,/, '');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return exportGenericFile({
    suggestedName,
    extension,
    description:
      extension === 'jpeg'
        ? 'Book Cover JPEG'
        : variant === 'wrap'
          ? 'Print Full Cover Wrap PNG'
          : 'Front Book Cover PNG',
    mimeType: extension === 'jpeg' ? 'image/jpeg' : 'image/png',
    binaryBytes: bytes,
  });
}

export async function registerOsExtensions(): Promise<AssociationReport> {
  if (isTauriRuntime()) {
    return tauriInvoke<AssociationReport>('register_file_associations');
  }
  return getOsExtensionStatus();
}

export async function getOsExtensionStatus(): Promise<AssociationReport> {
  if (isTauriRuntime()) {
    return tauriInvoke<AssociationReport>('get_file_association_status');
  }
  return {
    platform: 'browser-preview',
    executablePath: 'Launch native Quillvibe binary to write OS shell registry',
    scope: 'Requires Desktop Binary (quillvibe.exe / Quillvibe.app / AppImage)',
    allRegistered: false,
    items: ALL_OFFICIAL_EXTENSIONS.map((item) => ({
      extension: item.extension,
      name: item.name,
      mimeType: item.mimeType,
      uti: item.uti,
      progId: item.progId,
      registered: false,
      detail: 'Desktop app registers OS double-click handlers automatically.',
    })),
  };
}

// --- Offline Desktop-to-Desktop Collaboration (Same Wi-Fi LAN & Bluetooth / Nearby Share) ---

export interface BluetoothShareOptions {
  filePath?: string;
  mode?: 'send' | 'receive';
  filename?: string;
  payloadBytes?: Uint8Array;
  title?: string;
}

export async function startLanSyncHost(
  bookJson: string,
  hostName: string,
  port?: number,
): Promise<LanSessionInfo> {
  if (!isTauriRuntime()) {
    throw new Error('Direct Wi-Fi LAN hosting requires the native desktop executable.');
  }
  return tauriInvoke<LanSessionInfo>('start_lan_sync_host_cmd', {
    bookJson,
    hostName,
    port: port ?? null,
  });
}

export async function updateLanSyncHostBook(bookJson: string): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return tauriInvoke<boolean>('update_lan_sync_host_book_cmd', { bookJson });
}

export async function stopLanSyncHost(): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke('stop_lan_sync_host_cmd');
}

export async function getLanSyncStatus(): Promise<LanSessionInfo | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await tauriInvoke<LanSessionInfo | null>('get_lan_sync_status_cmd');
  } catch {
    return null;
  }
}

export async function pollLanIncomingSync(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return tauriInvoke<string | null>('poll_lan_incoming_sync_cmd');
}

export async function pullFromLanPeer(peerAddr: string, pin: string): Promise<string> {
  if (!isTauriRuntime()) {
    throw new Error('LAN peer sync requires the native desktop executable.');
  }
  return tauriInvoke<string>('pull_book_from_lan_peer_cmd', { peerAddr: peerAddr.trim(), pin: pin.trim() });
}

export async function pushToLanPeer(
  peerAddr: string,
  pin: string,
  bookJson: string,
): Promise<string> {
  if (!isTauriRuntime()) {
    throw new Error('LAN peer sync requires the native desktop executable.');
  }
  return tauriInvoke<string>('push_book_to_lan_peer_cmd', {
    peerAddr: peerAddr.trim(),
    pin: pin.trim(),
    bookJson,
  });
}

export async function launchBluetoothShare(options?: BluetoothShareOptions): Promise<string> {
  const mode = options?.mode ?? 'send';
  if (isTauriRuntime()) {
    return tauriInvoke<string>('launch_os_bluetooth_share_cmd', {
      filePath: options?.filePath ?? null,
      mode,
    });
  }

  if (mode === 'receive') {
    return 'Receive the .qv file via device Bluetooth or Nearby Share, then pick it with Open File.';
  }

  if (options?.payloadBytes && options?.filename) {
    const copy = new Uint8Array(options.payloadBytes.byteLength);
    copy.set(options.payloadBytes);
    triggerBrowserDownload(options.filename, copy.buffer, 'application/octet-stream');
    return 'Downloaded .qv package.';
  }

  return 'Save the .qv package and share it via Bluetooth or OS Nearby Share.';
}

export async function minimizeDesktopWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  await getCurrentWindow().minimize();
}

export async function toggleMaximizeDesktopWindow(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  const win = getCurrentWindow();
  await win.toggleMaximize();
  return win.isMaximized();
}

export async function isDesktopWindowMaximized(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  return getCurrentWindow().isMaximized();
}

export async function closeDesktopWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  await getCurrentWindow().close();
}

export async function startDesktopWindowDrag(): Promise<void> {
  if (!isTauriRuntime()) return;
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  await getCurrentWindow().startDragging();
}

export async function setDesktopWindowTitle(title: string): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().setTitle(title || 'Quillvibe');
  } catch {
    // Ignore window title errors on unsupported shells
  }
}

export async function setDesktopFullscreen(fullscreen: boolean): Promise<boolean> {
  if (!isTauriRuntime()) {
    if (typeof document !== 'undefined') {
      try {
        if (fullscreen && !document.fullscreenElement && document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen().catch(() => undefined);
        } else if (!fullscreen && document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen().catch(() => undefined);
        }
      } catch {
        // Keep HUD state toggled cleanly even if Fullscreen API is blocked
      }
    }
    return fullscreen;
  }
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    const win = getCurrentWindow();
    await win.setFullscreen(fullscreen);
    return await win.isFullscreen();
  } catch {
    return fullscreen;
  }
}

export async function isDesktopFullscreen(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    return await getCurrentWindow().isFullscreen();
  } catch {
    return false;
  }
}

export interface DesktopWindowBounds {
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  scaleFactor: number;
}

export async function getDesktopWindowLabel(): Promise<string> {
  if (!isTauriRuntime()) return 'web';
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    return getCurrentWindow().label;
  } catch {
    return 'main';
  }
}

export async function listDesktopWindowBounds(): Promise<DesktopWindowBounds[]> {
  if (!isTauriRuntime()) return [];
  try {
    return await tauriInvoke<DesktopWindowBounds[]>('list_desktop_window_bounds');
  } catch {
    return [];
  }
}

export async function focusDesktopWindow(label: string): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    return await tauriInvoke<boolean>('focus_desktop_window', { label });
  } catch {
    return false;
  }
}

export async function moveDesktopWindow(x: number, y: number, label?: string): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    await tauriInvoke('move_desktop_window', { label: label ?? null, x, y });
  } catch {
    // ignore move failure
  }
}

export async function listenDesktopOpenFile(
  onFile: (payload: OpenedFileResult) => void,
): Promise<() => void> {
  if (!isTauriRuntime()) return () => { };
  try {
    const { listen } = await import('@tauri-apps/api/event');
    const unlisten = await listen<OpenedFileResult>('quillvibe://open-file', (ev) => {
      if (ev.payload) onFile(ev.payload);
    });
    return unlisten;
  } catch {
    return () => { };
  }
}

export interface DesktopRuntimeInfo {
  os: string;
  arch: string;
  version: string;
  dataDir: string;
  crashLogPath: string;
  backupCount: number;
  windowCount: number;
}

export async function getDesktopRuntimeInfo(): Promise<DesktopRuntimeInfo | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await tauriInvoke<DesktopRuntimeInfo>('get_desktop_runtime_info');
  } catch {
    return null;
  }
}

export async function listenDesktopMenuAction(
  onAction: (actionId: string) => void,
): Promise<() => void> {
  if (!isTauriRuntime()) return () => { };
  try {
    const { listen } = await import('@tauri-apps/api/event');
    const unlisten = await listen<string>('quillvibe://menu-action', (ev) => {
      if (typeof ev.payload === 'string' && ev.payload.trim()) {
        onAction(ev.payload.trim());
      }
    });
    return unlisten;
  } catch {
    return () => { };
  }
}

export async function closeDesktopWindowByLabel(label: string): Promise<boolean> {
  if (!isTauriRuntime() || !label) return false;
  try {
    return await tauriInvoke<boolean>('close_desktop_window_by_label', { label });
  } catch {
    return false;
  }
}

export async function openBookInNewDesktopWindow(
  bookId?: string,
  title?: string,
  options?: { maximized?: boolean; focused?: boolean; posX?: number; posY?: number },
): Promise<{ ok: boolean; label?: string; error?: string }> {
  if (!isTauriRuntime()) return { ok: false, error: 'Multi-window mode requires the desktop app.' };
  try {
    const label = await tauriInvoke<string>('open_book_in_new_window', {
      bookId: bookId ?? null,
      title: title ?? 'Quillvibe',
      maximized: options?.maximized ?? true,
      focused: options?.focused ?? true,
      posX: options?.posX ?? null,
      posY: options?.posY ?? null,
    });
    return { ok: true, label };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err || 'Could not open new desktop window.'),
    };
  }
}

const CUSTOM_ALARM_AUDIO_KEY = 'quillvibe.customAlarmAudio.v1';

export interface SystemAlarmSoundInfo {
  id: string;
  label: string;
  format: string;
}

export async function saveCustomAlarmAudio(name: string, dataUrl: string): Promise<boolean> {
  if (!name || !dataUrl.startsWith('data:audio/')) return false;
  const payload = JSON.stringify({ name: name.slice(0, 120), dataUrl });
  const saved = await idbSet(CUSTOM_ALARM_AUDIO_KEY, payload);
  if (saved) return true;
  try {
    window.localStorage.setItem(CUSTOM_ALARM_AUDIO_KEY, payload);
    return true;
  } catch {
    return false;
  }
}

export async function loadCustomAlarmAudio(): Promise<{ name: string; dataUrl: string } | null> {
  try {
    const raw = (await idbGet(CUSTOM_ALARM_AUDIO_KEY)) ?? window.localStorage.getItem(CUSTOM_ALARM_AUDIO_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { name?: string; dataUrl?: string } | null;
    if (parsed && typeof parsed.dataUrl === 'string' && parsed.dataUrl.startsWith('data:audio/')) {
      return { name: String(parsed.name || 'Device Audio'), dataUrl: parsed.dataUrl };
    }
  } catch {
    // Ignore malformed audio record
  }
  return null;
}

export async function clearCustomAlarmAudio(): Promise<void> {
  try {
    window.localStorage.removeItem(CUSTOM_ALARM_AUDIO_KEY);
  } catch {
    // Ignore
  }
  const db = await openStorageDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.objectStore(IDB_STORE).delete(CUSTOM_ALARM_AUDIO_KEY);
    } catch {
      resolve();
    }
  });
}

export async function listSystemAlarmSounds(): Promise<SystemAlarmSoundInfo[]> {
  if (!isTauriRuntime()) return [];
  try {
    const rows = await tauriInvoke<SystemAlarmSoundInfo[]>('list_system_alarm_sounds');
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

export async function readSystemAlarmSoundDataUrl(soundId: string): Promise<string | null> {
  if (!isTauriRuntime() || !soundId.startsWith('os:')) return null;
  try {
    const res = await tauriInvoke<{ mime_type: string; base64_data: string }>('read_system_alarm_sound', {
      soundId,
    });
    if (!res?.base64_data || !res?.mime_type) return null;
    return `data:${res.mime_type};base64,${res.base64_data}`;
  } catch {
    return null;
  }
}

export async function openOsNativeClockApp(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    return await tauriInvoke<boolean>('open_os_native_clock_app');
  } catch {
    return false;
  }
}
