export type SaveLocationMode = 'auto' | 'ask' | 'custom';

export type AndroidBaseDirectory =
  | 'documents'
  | 'downloads'
  | 'music'
  | 'movies'
  | 'app-external';

export interface SaveLocationConfig {
  mode: SaveLocationMode;
  androidBaseDir: AndroidBaseDirectory;
  subfolder: string;
}

const STORAGE_KEY = 'avabor_save_location_v1';
const IDB_NAME = 'avabor_fs_handles';
const IDB_STORE = 'handles';
const IDB_DIR_KEY = 'custom_output_dir';

export const DEFAULT_SAVE_CONFIG: SaveLocationConfig = {
  mode: 'auto',
  androidBaseDir: 'documents',
  subfolder: 'AvaBor',
};

export function loadSaveLocationConfig(): SaveLocationConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SAVE_CONFIG;
    const parsed = JSON.parse(raw) as Partial<SaveLocationConfig>;
    return {
      mode:
        parsed.mode === 'auto' || parsed.mode === 'ask' || parsed.mode === 'custom'
          ? parsed.mode
          : 'auto',
      androidBaseDir:
        parsed.androidBaseDir === 'documents' ||
        parsed.androidBaseDir === 'downloads' ||
        parsed.androidBaseDir === 'music' ||
        parsed.androidBaseDir === 'movies' ||
        parsed.androidBaseDir === 'app-external'
          ? parsed.androidBaseDir
          : 'documents',
      subfolder:
        typeof parsed.subfolder === 'string' && parsed.subfolder.trim()
          ? parsed.subfolder.trim()
          : 'AvaBor',
    };
  } catch {
    return DEFAULT_SAVE_CONFIG;
  }
}

export function persistSaveLocationConfig(config: SaveLocationConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as {Capacitor?: {isNativePlatform?: () => boolean}}).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export function supportsDirectoryPicker(): boolean {
  if (typeof window === 'undefined' || isCapacitorNative()) return false;
  return typeof (window as unknown as {showDirectoryPicker?: unknown}).showDirectoryPicker === 'function';
}

export function supportsSaveFilePicker(): boolean {
  if (typeof window === 'undefined' || isCapacitorNative()) return false;
  return typeof (window as unknown as {showSaveFilePicker?: unknown}).showSaveFilePicker === 'function';
}

function openHandlesDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveDirectoryHandle(handle: FileSystemDirectoryHandle | null): Promise<void> {
  try {
    const db = await openHandlesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      if (handle) {
        store.put(handle, IDB_DIR_KEY);
      } else {
        store.delete(IDB_DIR_KEY);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IndexedDB unavailability
  }
}

export async function loadDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await openHandlesDb();
    const handle = await new Promise<FileSystemDirectoryHandle | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_DIR_KEY);
      req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

export async function pickCustomDirectory(): Promise<FileSystemDirectoryHandle> {
  const picker = (
    window as unknown as {
      showDirectoryPicker?: (opts?: {mode?: 'read' | 'readwrite'}) => Promise<FileSystemDirectoryHandle>;
    }
  ).showDirectoryPicker;
  if (!picker) {
    throw new Error('انتخاب مستقیم پوشه در این مرورگر پشتیبانی نمی‌شود.');
  }
  const handle = await picker({mode: 'readwrite'});
  await saveDirectoryHandle(handle);
  return handle;
}
