export interface DownloadResult {
  ok: boolean;
  method: 'capacitor-documents' | 'capacitor-share' | 'browser' | 'web-share';
  message: string;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    Filesystem?: {
      writeFile: (opts: {
        path: string;
        data: string;
        directory: string;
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

export async function downloadClipFile(blob: Blob, filename: string): Promise<DownloadResult> {
  const safeName = sanitizeDownloadFilename(filename);
  const cap = (window as unknown as {Capacitor?: CapacitorGlobal}).Capacitor;

  // 1. Native Android / iOS Capacitor App
  if (cap?.isNativePlatform?.() && cap.Plugins?.Filesystem) {
    const base64 = await blobToBase64(blob);
    const uniqueName = `${Date.now()}-${safeName}`;
    try {
      await cap.Plugins.Filesystem.writeFile({
        path: uniqueName,
        data: base64,
        directory: 'DOCUMENTS',
      });
      return {
        ok: true,
        method: 'capacitor-documents',
        message: `فایل با نام ${uniqueName} در پوشه Documents گوشی ذخیره شد.`,
      };
    } catch {
      if (cap.Plugins.Share) {
        const res = await cap.Plugins.Filesystem.writeFile({
          path: uniqueName,
          data: base64,
          directory: 'CACHE',
        });
        await cap.Plugins.Share.share({
          title: safeName,
          url: res.uri,
        });
        return {
          ok: true,
          method: 'capacitor-share',
          message: 'پنجره ذخیره و اشتراک‌گذاری فایل باز شد.',
        };
      }
    }
  }

  // 2. Standard Browser / PWA programmatic Blob download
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
      message: 'درخواست دانلود به مرورگر ارسال شد.',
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
