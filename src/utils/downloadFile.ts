import type {AndroidBaseDirectory, SaveLocationConfig} from './storagePreferences';

export interface DownloadResult {
  ok: boolean;
  method:
    | 'capacitor-filesystem'
    | 'capacitor-share'
    | 'directory-handle'
    | 'save-picker'
    | 'browser'
    | 'web-share';
  message: string;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    Filesystem?: {
      checkPermissions?: () => Promise<{publicStorage?: string}>;
      requestPermissions?: () => Promise<{publicStorage?: string}>;
      writeFile: (opts: {
        path: string;
        data: string;
        directory: string;
        recursive?: boolean;
      }) => Promise<{uri: string}>;
    };
    Share?: {
      share: (opts: {title?: string; text?: string; url?: string}) => Promise<void>;
    };
  };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(new Error('خطا در خواندن داده‌های فایل'));
    reader.readAsDataURL(blob);
  });
}

export function sanitizeDownloadFilename(name: string): string {
  const cleaned = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
  return cleaned || 'avabor-clip';
}

function sanitizeSubfolder(folder: string): string {
  return folder
    .replace(/[<>:"\\|?*\x00-\x1f]/g, '_')
    .replace(/^\/+|\/+$/g, '')
    .trim();
}

function resolveAndroidTarget(
  base: AndroidBaseDirectory,
  subfolder: string,
  filename: string,
): {directory: string; path: string; displayPath: string} {
  const cleanSub = sanitizeSubfolder(subfolder);
  const rel = cleanSub ? `${cleanSub}/${filename}` : filename;

  switch (base) {
    case 'downloads':
      return {
        directory: 'EXTERNAL_STORAGE',
        path: `Download/${rel}`,
        displayPath: `Download/${rel}`,
      };
    case 'music':
      return {
        directory: 'EXTERNAL_STORAGE',
        path: `Music/${rel}`,
        displayPath: `Music/${rel}`,
      };
    case 'movies':
      return {
        directory: 'EXTERNAL_STORAGE',
        path: `Movies/${rel}`,
        displayPath: `Movies/${rel}`,
      };
    case 'app-external':
      return {
        directory: 'EXTERNAL',
        path: rel,
        displayPath: `Android/data/.../files/${rel}`,
      };
    case 'documents':
    default:
      return {
        directory: 'DOCUMENTS',
        path: rel,
        displayPath: `Documents/${rel}`,
      };
  }
}

export async function downloadClipFile(
  blob: Blob,
  filename: string,
  config?: SaveLocationConfig,
  customDirHandle?: FileSystemDirectoryHandle | null,
): Promise<DownloadResult> {
  const safeName = sanitizeDownloadFilename(filename);
  const cap = (window as unknown as {Capacitor?: CapacitorGlobal}).Capacitor;

  // 1. Native Android / iOS Capacitor App
  if (cap?.isNativePlatform?.() && cap.Plugins?.Filesystem) {
    const fs = cap.Plugins.Filesystem;
    const base64 = await blobToBase64(blob);
    const uniqueName = `${Date.now()}-${safeName}`;

    // If user prefers choosing location / sharing each time
    if (config?.mode === 'ask' && cap.Plugins.Share) {
      const res = await fs.writeFile({
        path: uniqueName,
        data: base64,
        directory: 'CACHE',
        recursive: true,
      });
      await cap.Plugins.Share.share({
        title: safeName,
        url: res.uri,
      });
      return {
        ok: true,
        method: 'capacitor-share',
        message: 'پنجره انتخاب مسیر و ذخیره فایل باز شد.',
      };
    }

    const baseDir: AndroidBaseDirectory =
      config?.mode === 'custom' ? config.androidBaseDir : 'documents';
    const sub = config?.mode === 'custom' ? config.subfolder : 'AvaBor';
    const target = resolveAndroidTarget(baseDir, sub, uniqueName);

    // Ensure storage permissions on Android <= 12
    if (target.directory !== 'EXTERNAL' && fs.requestPermissions) {
      try {
        await fs.requestPermissions();
      } catch {
        // Proceed and rely on fallback if denied
      }
    }

    try {
      await fs.writeFile({
        path: target.path,
        data: base64,
        directory: target.directory,
        recursive: true,
      });
      return {
        ok: true,
        method: 'capacitor-filesystem',
        message: `فایل در مسیر ${target.displayPath} ذخیره شد.`,
      };
    } catch {
      // Fallback 1: App external directory (always writable without permission)
      try {
        const extTarget = resolveAndroidTarget('app-external', sub || 'AvaBor', uniqueName);
        await fs.writeFile({
          path: extTarget.path,
          data: base64,
          directory: extTarget.directory,
          recursive: true,
        });

        // Also offer share sheet if available so user can move/save anywhere easily
        if (cap.Plugins.Share) {
          const cacheRes = await fs.writeFile({
            path: uniqueName,
            data: base64,
            directory: 'CACHE',
            recursive: true,
          });
          await cap.Plugins.Share.share({
            title: safeName,
            url: cacheRes.uri,
          });
          return {
            ok: true,
            method: 'capacitor-share',
            message: `فایل در حافظه برنامه (${extTarget.displayPath}) ذخیره و پنجره اشتراک‌گذاری باز شد.`,
          };
        }

        return {
          ok: true,
          method: 'capacitor-filesystem',
          message: `فایل در مسیر ${extTarget.displayPath} ذخیره شد.`,
        };
      } catch {
        // Fallback 2: Pure Share sheet from Cache
        if (cap.Plugins.Share) {
          const cacheRes = await fs.writeFile({
            path: uniqueName,
            data: base64,
            directory: 'CACHE',
            recursive: true,
          });
          await cap.Plugins.Share.share({
            title: safeName,
            url: cacheRes.uri,
          });
          return {
            ok: true,
            method: 'capacitor-share',
            message: 'برای ذخیره در پوشه دلخواه، مسیر مورد نظر را از پنجره اشتراک‌گذاری انتخاب کنید.',
          };
        }
        throw new Error('دسترسی ذخیره‌سازی در گوشی مسدود است. لطفاً دسترسی حافظه را در تنظیمات گوشی فعال کنید.');
      }
    }
  }

  // 2. Desktop / Web: Direct write to user-selected custom folder (File System Access API)
  if (config?.mode === 'custom' && customDirHandle) {
    type HandleWithPerm = FileSystemDirectoryHandle & {
      queryPermission?: (opts: {mode: 'readwrite'}) => Promise<PermissionState>;
      requestPermission?: (opts: {mode: 'readwrite'}) => Promise<PermissionState>;
    };
    const permHandle = customDirHandle as HandleWithPerm;
    try {
      let state: PermissionState = 'granted';
      if (permHandle.queryPermission) {
        state = await permHandle.queryPermission({mode: 'readwrite'});
      }
      if (state !== 'granted' && permHandle.requestPermission) {
        state = await permHandle.requestPermission({mode: 'readwrite'});
      }
      if (state === 'granted') {
        const fileHandle = await customDirHandle.getFileHandle(safeName, {create: true});
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();
        return {
          ok: true,
          method: 'directory-handle',
          message: `فایل مستقیماً در پوشه «${customDirHandle.name}» ذخیره شد.`,
        };
      }
    } catch {
      // Fall through to standard download if folder handle permission failed or inside iframe
    }
  }

  // 3. Desktop / Web: Ask where to save via Save File Picker
  if (config?.mode === 'ask') {
    const savePicker = (
      window as unknown as {
        showSaveFilePicker?: (opts?: {suggestedName?: string}) => Promise<FileSystemFileHandle>;
      }
    ).showSaveFilePicker;
    if (savePicker) {
      try {
        const handle = await savePicker({suggestedName: safeName});
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return {
          ok: true,
          method: 'save-picker',
          message: `فایل در مسیر انتخاب‌شده (${handle.name}) ذخیره شد.`,
        };
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          throw new Error('ذخیره فایل توسط شما لغو شد.');
        }
        // SecurityError in iframe -> fall through to browser download
      }
    }
  }

  // 4. Standard Browser / PWA programmatic Blob download
  const downloadBlob = new Blob([blob], {
    type: blob.type || 'application/octet-stream',
  });
  const objectUrl = URL.createObjectURL(downloadBlob);

  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = safeName;
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();

    setTimeout(() => {
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
    }, 30_000);

    return {
      ok: true,
      method: 'browser',
      message: 'فایل برای ذخیره به پوشه دانلودهای مرورگر ارسال شد.',
    };
  } catch {
    URL.revokeObjectURL(objectUrl);
    throw new Error('مرورگر اجازه دانلود مستقیم نداد. از گزینه اشتراک‌گذاری استفاده کنید.');
  }
}

export async function shareClipFile(blob: Blob, filename: string): Promise<DownloadResult> {
  const safeName = sanitizeDownloadFilename(filename);
  const cap = (window as unknown as {Capacitor?: CapacitorGlobal}).Capacitor;

  if (cap?.isNativePlatform?.() && cap.Plugins?.Filesystem && cap.Plugins?.Share) {
    const base64 = await blobToBase64(blob);
    const res = await cap.Plugins.Filesystem.writeFile({
      path: `${Date.now()}-${safeName}`,
      data: base64,
      directory: 'CACHE',
      recursive: true,
    });
    await cap.Plugins.Share.share({
      title: safeName,
      url: res.uri,
    });
    return {
      ok: true,
      method: 'capacitor-share',
      message: 'فایل برای اشتراک‌گذاری و ذخیره آماده شد.',
    };
  }

  const file = new File([blob], safeName, {type: blob.type || 'application/octet-stream'});
  if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare?.({files: [file]})) {
    await navigator.share({
      title: safeName,
      files: [file],
    });
    return {
      ok: true,
      method: 'web-share',
      message: 'فایل به اشتراک گذاشته شد.',
    };
  }

  throw new Error('اشتراک‌گذاری مستقیم فایل در این مرورگر پشتیبانی نمی‌شود.');
}

export function canShareFiles(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as {Capacitor?: CapacitorGlobal}).Capacitor;
  if (cap?.isNativePlatform?.() && cap.Plugins?.Share) return true;
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function';
}
