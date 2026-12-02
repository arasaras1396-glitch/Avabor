import {useState} from 'react';
import {Check, Download, Film, ImagePlus, Music, Share2, Trash2} from 'lucide-react';
import type {ExportedClip} from '../types/media';
import {canShareFiles, downloadClipFile, shareClipFile} from '../utils/downloadFile';
import {formatBytes, formatTimecode} from '../utils/timecode';

interface ExportsListProps {
  clips: ExportedClip[];
  onDelete: (id: string) => void;
  onClearAll: () => void;
  onUseInPhotoClip?: (clip: ExportedClip) => void;
}

function getFileExtension(format: ExportedClip['format']): string {
  if (format === 'mp3') return 'mp3';
  if (format === 'wav') return 'wav';
  return 'webm';
}

function getFormatLabel(format: ExportedClip['format']): string {
  if (format === 'mp3') return 'MP3';
  if (format === 'wav') return 'WAV';
  return 'WebM';
}

export function ExportsList({clips, onDelete, onClearAll, onUseInPhotoClip}: ExportsListProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [downloadedId, setDownloadedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{type: 'ok' | 'err'; text: string} | null>(null);
  const showShareButton = canShareFiles();

  const handleDownload = async (clip: ExportedClip, downloadName: string) => {
    setBusyId(clip.id);
    setFeedback(null);
    try {
      const res = await downloadClipFile(clip.blob, downloadName);
      setDownloadedId(clip.id);
      setFeedback({type: 'ok', text: res.message});
      setTimeout(() => {
        setDownloadedId((prev) => (prev === clip.id ? null : prev));
      }, 2500);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'خطا در دانلود فایل',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleShare = async (clip: ExportedClip, downloadName: string) => {
    setBusyId(clip.id);
    setFeedback(null);
    try {
      const res = await shareClipFile(clip.blob, downloadName);
      setFeedback({type: 'ok', text: res.message});
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setFeedback({
          type: 'err',
          text: err instanceof Error ? err.message : 'امکان اشتراک‌گذاری فایل در این مرورگر نیست.',
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section
      id="exports"
      className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131720]"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            خروجی‌های آماده
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            پیش‌نمایش صوتی یا تصویری فایل‌های ساخته‌شده و دانلود مستقیم روی دستگاه
          </p>
        </div>

        {clips.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="whitespace-nowrap text-xs font-medium text-slate-500 transition-colors hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 cursor-pointer"
          >
            پاک‌کردن لیست
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`border-b px-5 py-2.5 text-xs ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300'
              : 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {clips.length === 0 ? (
        <div className="px-5 py-12 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            هنوز فایل خروجی ساخته نشده است
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            پس از برش ویدیو و تبدیل به صوت، یا ساخت کلیپ از عکس و آهنگ، فایل نهایی برای پخش و دانلود در این بخش قرار می‌گیرد.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {clips.map((clip) => {
            const ext = getFileExtension(clip.format);
            const downloadName = `${clip.title}.${ext}`;
            const isBusy = busyId === clip.id;
            const isDone = downloadedId === clip.id;
            return (
              <div
                key={clip.id}
                className="flex flex-col gap-4 px-5 py-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2.5">
                    {clip.mediaKind === 'audio' ? (
                      <Music className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                    ) : (
                      <Film className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                    )}
                    <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {downloadName}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                      {getFormatLabel(clip.format)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span dir="ltr" className="font-mono tabular-nums">
                      {formatTimecode(clip.startTime)} → {formatTimecode(clip.endTime)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span dir="ltr" className="font-mono tabular-nums">
                      {formatTimecode(clip.duration)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span dir="ltr" className="font-mono tabular-nums">
                      {formatBytes(clip.sizeBytes)}
                    </span>
                    {clip.bitrateKbps ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span dir="ltr" className="font-mono tabular-nums">
                          {clip.bitrateKbps} kbps
                        </span>
                      </>
                    ) : null}
                  </div>
                </div>

                {/* Built-in Player */}
                <div className="w-full lg:w-72 shrink-0">
                  {clip.mediaKind === 'audio' ? (
                    <audio controls src={clip.url} className="h-10 w-full" preload="metadata" />
                  ) : (
                    <video
                      controls
                      src={clip.url}
                      className="max-h-24 w-full rounded-lg border border-slate-200 bg-black dark:border-slate-700"
                      preload="metadata"
                    />
                  )}
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {clip.mediaKind === 'audio' && onUseInPhotoClip && (
                    <button
                      type="button"
                      onClick={() => onUseInPhotoClip(clip)}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-amber-500 hover:text-amber-600 dark:border-slate-700 dark:bg-[#1C2230] dark:text-slate-200 dark:hover:border-amber-500 dark:hover:text-amber-400 cursor-pointer"
                    >
                      <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>استفاده در کلیپ عکس</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleDownload(clip, downloadName)}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-60 cursor-pointer"
                  >
                    {isDone ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>ذخیره شد</span>
                      </>
                    ) : (
                      <>
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isBusy ? 'در حال ذخیره...' : 'دانلود'}</span>
                      </>
                    )}
                  </button>
                  {showShareButton && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleShare(clip, downloadName)}
                      title="اشتراک‌گذاری یا ذخیره فایل"
                      aria-label={`اشتراک‌گذاری ${downloadName}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:border-amber-500 hover:text-amber-600 dark:border-slate-700 dark:bg-[#1C2230] dark:text-slate-200 dark:hover:border-amber-500 dark:hover:text-amber-400 cursor-pointer"
                    >
                      <Share2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDelete(clip.id)}
                    aria-label={`حذف ${downloadName}`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:border-red-900 dark:hover:bg-red-950/50 dark:hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
