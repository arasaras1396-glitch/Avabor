const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

export function toEnglishDigits(value: string): string {
  let result = value;
  for (let i = 0; i < 10; i++) {
    result = result.replaceAll(PERSIAN_DIGITS[i], String(i));
    result = result.replaceAll(ARABIC_DIGITS[i], String(i));
  }
  return result;
}

export function formatTimecode(seconds: number, includeMs = true): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return includeMs ? '00:00.00' : '00:00';
  }
  const totalMs = Math.round(seconds * 100);
  const cs = totalMs % 100;
  const totalSec = Math.floor(totalMs / 100);
  const secs = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const mins = totalMin % 60;
  const hrs = Math.floor(totalMin / 60);

  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  const cc = String(cs).padStart(2, '0');

  if (hrs > 0) {
    const hh = String(hrs).padStart(2, '0');
    return includeMs ? `${hh}:${mm}:${ss}.${cc}` : `${hh}:${mm}:${ss}`;
  }
  return includeMs ? `${mm}:${ss}.${cc}` : `${mm}:${ss}`;
}

export function parseTimecode(raw: string): number | null {
  const cleaned = toEnglishDigits(raw).trim();
  if (!cleaned) return null;

  const parts = cleaned.split(':');
  if (parts.length === 1) {
    const num = Number(parts[0]);
    return Number.isFinite(num) && num >= 0 ? num : null;
  }
  if (parts.length === 2) {
    const mins = Number(parts[0]);
    const secs = Number(parts[1]);
    if (!Number.isFinite(mins) || !Number.isFinite(secs) || mins < 0 || secs < 0) {
      return null;
    }
    return mins * 60 + secs;
  }
  if (parts.length === 3) {
    const hrs = Number(parts[0]);
    const mins = Number(parts[1]);
    const secs = Number(parts[2]);
    if (
      !Number.isFinite(hrs) ||
      !Number.isFinite(mins) ||
      !Number.isFinite(secs) ||
      hrs < 0 ||
      mins < 0 ||
      secs < 0
    ) {
      return null;
    }
    return hrs * 3600 + mins * 60 + secs;
  }
  return null;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function sanitizeBaseFilename(filename: string): string {
  const withoutExt = filename.replace(/\.[^/.]+$/, '');
  return withoutExt.trim() || 'clip';
}
