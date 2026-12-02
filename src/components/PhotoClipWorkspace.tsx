import {useCallback, useEffect, useRef, useState} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Film,
  ImagePlus,
  Music,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AspectRatioPreset,
  ExportedClip,
  ImageFitMode,
  PhotoClipAudioTrack,
  PhotoClipOptions,
  PhotoSlideItem,
  SlideTransition,
} from '../types/media';
import {decodeAudioFromFile} from '../utils/audioProcessor';
import {
  computeSlideDuration,
  exportPhotoSlideshowVideo,
  generateSampleMusicBuffer,
  generateSamplePhotoFiles,
  getDimensionsForAspect,
  loadPhotoFile,
  renderSlideshowFrame,
} from '../utils/photoVideoBuilder';
import {formatTimecode, sanitizeBaseFilename} from '../utils/timecode';

interface PhotoClipWorkspaceProps {
  slides: PhotoSlideItem[];
  onSlidesChange: (next: PhotoSlideItem[]) => void;
  audioTrack: PhotoClipAudioTrack | null;
  onAudioTrackChange: (next: PhotoClipAudioTrack | null) => void;
  onClipExported: (clip: ExportedClip) => void;
}

const ASPECT_PRESETS: Array<{id: AspectRatioPreset; label: string; size: string}> = [
  {id: '16:9', label: 'افقی 16:9', size: '1280×720'},
  {id: '9:16', label: 'استوری 9:16', size: '720×1280'},
  {id: '1:1', label: 'مربعی 1:1', size: '1080×1080'},
];

const TRANSITIONS: Array<{id: SlideTransition; label: string}> = [
  {id: 'crossfade', label: 'محوشدن نرم'},
  {id: 'ken-burns', label: 'بزرگ‌نمایی سینمایی'},
  {id: 'slide', label: 'لغزش افقی'},
  {id: 'cut', label: 'برش ساده'},
];

export function PhotoClipWorkspace({
  slides,
  onSlidesChange,
  audioTrack,
  onAudioTrackChange,
  onClipExported,
}: PhotoClipWorkspaceProps) {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const previewAudioRef = useRef<HTMLAudioElement>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  const [options, setOptions] = useState<PhotoClipOptions>({
    aspectRatio: '16:9',
    secondsPerSlide: 3,
    syncToAudio: false,
    transition: 'ken-burns',
    fitMode: 'contain-blur',
    audioStartOffset: 0,
    audioGainPercent: 100,
    fadeAudio: true,
    overlayText: '',
    clipName: 'photo-clip',
  });

  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [previewTime, setPreviewTime] = useState(0);
  const [isLoadingMedia, setIsLoadingMedia] = useState(false);
  const [isDraggingImages, setIsDraggingImages] = useState(false);

  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const perSlideSec = computeSlideDuration(slides.length, options, audioTrack);
  const totalDuration = slides.length * perSlideSec;

  // Draw current preview frame whenever state changes
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const {width, height} = getDimensionsForAspect(options.aspectRatio);
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderSlideshowFrame(
      ctx,
      slides,
      previewTime,
      perSlideSec,
      options.transition,
      options.fitMode,
      options.overlayText,
      width,
      height,
    );
  }, [
    slides,
    previewTime,
    perSlideSec,
    options.aspectRatio,
    options.transition,
    options.fitMode,
    options.overlayText,
  ]);

  // Synchronized live preview loop
  useEffect(() => {
    if (!isPlayingPreview || slides.length === 0 || totalDuration <= 0) return;

    const audioEl = previewAudioRef.current;
    if (audioEl && audioTrack) {
      const targetAudioTime =
        (options.audioStartOffset + previewTime) % Math.max(0.5, audioTrack.duration);
      if (Math.abs(audioEl.currentTime - targetAudioTime) > 0.25) {
        audioEl.currentTime = targetAudioTime;
      }
      audioEl.volume = Math.min(1, Math.max(0, options.audioGainPercent / 100));
      audioEl.play().catch(() => undefined);
    }

    let rafId = 0;
    const startWallMs = performance.now() - previewTime * 1000;

    const tick = () => {
      const elapsed = (performance.now() - startWallMs) / 1000;
      if (elapsed >= totalDuration) {
        setPreviewTime(0);
        setIsPlayingPreview(false);
        audioEl?.pause();
        return;
      }
      setPreviewTime(elapsed);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      audioEl?.pause();
    };
  }, [
    isPlayingPreview,
    slides.length,
    totalDuration,
    audioTrack,
    options.audioStartOffset,
    options.audioGainPercent,
  ]);

  // Update audio volume live during preview
  useEffect(() => {
    if (previewAudioRef.current) {
      previewAudioRef.current.volume = Math.min(1, Math.max(0, options.audioGainPercent / 100));
    }
  }, [options.audioGainPercent]);

  const handleAddImages = useCallback(
    async (fileList: FileList | File[]) => {
      const validFiles = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
      if (validFiles.length === 0) {
        setErrorMessage('لطفاً فایل‌های تصویری معتبر (JPG، PNG یا WebP) انتخاب کنید.');
        return;
      }
      setErrorMessage(null);
      setIsLoadingMedia(true);
      try {
        const loaded = await Promise.all(validFiles.map((f) => loadPhotoFile(f)));
        onSlidesChange([...slides, ...loaded]);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'خطا در بارگذاری تصاویر');
      } finally {
        setIsLoadingMedia(false);
      }
    },
    [slides, onSlidesChange],
  );

  const handleAudioFilePick = async (file: File) => {
    setErrorMessage(null);
    setIsLoadingMedia(true);
    try {
      const buffer = await decodeAudioFromFile(file);
      if (!buffer) {
        setErrorMessage('امکان رمزگشایی صدای این فایل وجود ندارد. فایل MP3، WAV یا MP4 دیگری امتحان کنید.');
        return;
      }
      const url = URL.createObjectURL(file);
      if (audioTrack?.url) {
        URL.revokeObjectURL(audioTrack.url);
      }
      onAudioTrackChange({
        name: file.name,
        url,
        duration: buffer.duration,
        audioBuffer: buffer,
      });
      setOptions((prev) => ({
        ...prev,
        audioStartOffset: 0,
        clipName: prev.clipName === 'photo-clip' ? `${sanitizeBaseFilename(file.name)}-clip` : prev.clipName,
      }));
    } catch {
      setErrorMessage('خطا در خواندن فایل صوتی انتخاب‌شده');
    } finally {
      setIsLoadingMedia(false);
    }
  };

  const handleLoadSampleSet = async () => {
    setErrorMessage(null);
    setIsLoadingMedia(true);
    try {
      const [sampleFiles, sampleMusic] = await Promise.all([
        generateSamplePhotoFiles(),
        generateSampleMusicBuffer(),
      ]);
      const loadedSlides = await Promise.all(sampleFiles.map((f) => loadPhotoFile(f)));
      slides.forEach((s) => URL.revokeObjectURL(s.url));
      if (audioTrack?.url) URL.revokeObjectURL(audioTrack.url);

      onSlidesChange(loadedSlides);
      onAudioTrackChange({
        name: sampleMusic.name,
        url: URL.createObjectURL(sampleMusic.blob),
        duration: sampleMusic.buffer.duration,
        audioBuffer: sampleMusic.buffer,
      });
      setOptions((prev) => ({
        ...prev,
        syncToAudio: true,
        audioStartOffset: 0,
        clipName: 'sample-photo-clip',
      }));
      setPreviewTime(0);
    } catch {
      setErrorMessage('خطا در ساخت بسته نمونه');
    } finally {
      setIsLoadingMedia(false);
    }
  };

  const moveSlide = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= slides.length) return;
    const next = [...slides];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    onSlidesChange(next);
  };

  const removeSlide = (id: string) => {
    const target = slides.find((s) => s.id === id);
    if (target) URL.revokeObjectURL(target.url);
    const next = slides.filter((s) => s.id !== id);
    onSlidesChange(next);
    setPreviewTime(0);
    setIsPlayingPreview(false);
  };

  const handleExportVideo = async () => {
    if (slides.length === 0) return;

    setIsPlayingPreview(false);
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsExporting(true);
    setExportProgress(0);

    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const blob = await exportPhotoSlideshowVideo(
        slides,
        audioTrack,
        options,
        (pct) => setExportProgress(pct),
        controller.signal,
      );

      const url = URL.createObjectURL(blob);
      const title = options.clipName.trim() || 'photo-clip';

      onClipExported({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title,
        format: 'webm-video',
        mediaKind: 'video',
        url,
        blob,
        sizeBytes: blob.size,
        duration: totalDuration,
        startTime: 0,
        endTime: totalDuration,
        createdAt: Date.now(),
      });

      setSuccessMessage('کلیپ تصویری با موفقیت ساخته شد و در لیست خروجی‌ها قرار گرفت.');
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorMessage(err instanceof Error ? err.message : 'خطا در تولید کلیپ');
      }
    } finally {
      setIsExporting(false);
      exportAbortRef.current = null;
    }
  };

  const currentSlideIndex =
    slides.length > 0 && perSlideSec > 0
      ? Math.min(slides.length - 1, Math.floor(previewTime / perSlideSec))
      : 0;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            handleAddImages(e.target.files);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*,video/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleAudioFilePick(f);
          e.target.value = '';
        }}
      />

      {audioTrack && (
        <audio ref={previewAudioRef} src={audioTrack.url} loop preload="auto" className="hidden" />
      )}

      {/* Main Column */}
      <div className="space-y-6 lg:col-span-8">
        {/* Live Preview Stage / Empty Dropzone */}
        <section
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingImages(true);
          }}
          onDragLeave={() => setIsDraggingImages(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingImages(false);
            if (e.dataTransfer.files?.length) {
              handleAddImages(e.dataTransfer.files);
            }
          }}
          className={`overflow-hidden rounded-xl border bg-white dark:bg-[#131720] transition-colors ${
            isDraggingImages
              ? 'border-amber-500 ring-2 ring-amber-500/30'
              : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          {slides.length === 0 ? (
            <div className="flex min-h-[380px] flex-col items-center justify-center px-6 py-12 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-amber-500 dark:border-slate-800 dark:bg-[#0B0E14]">
                <ImagePlus className="h-6 w-6" aria-hidden="true" />
              </div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                ساخت کلیپ تصویری از عکس و آهنگ‌گذاری
              </h1>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                چند عکس را انتخاب کرده و اینجا رها کنید، موزیک دلخواه یا صوت استخراج‌شده را اضافه کنید و کلیپ ویدیویی آماده تحویل بگیرید.
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={isLoadingMedia}
                  onClick={() => imageInputRef.current?.click()}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>انتخاب تصاویر</span>
                </button>

                <button
                  type="button"
                  disabled={isLoadingMedia}
                  onClick={handleLoadSampleSet}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-[#1C2230] dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Sparkles className="h-4 w-4 text-amber-500" aria-hidden="true" />
                  <span>{isLoadingMedia ? 'در حال آماده‌سازی...' : 'تست با تصاویر و آهنگ نمونه'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div>
              {/* Preview Canvas Stage */}
              <div className="flex items-center justify-center bg-[#07090D] p-4">
                <canvas
                  ref={previewCanvasRef}
                  className={`rounded-md shadow-sm ${
                    options.aspectRatio === '9:16'
                      ? 'max-h-[420px] w-auto'
                      : options.aspectRatio === '1:1'
                        ? 'max-h-[400px] w-auto'
                        : 'max-h-[420px] w-full object-contain'
                  }`}
                />
              </div>

              {/* Preview Transport Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPlayingPreview((prev) => !prev)}
                    aria-label={isPlayingPreview ? 'توقف پیش‌نمایش' : 'پخش پیش‌نمایش'}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500 text-slate-950 transition-colors hover:bg-amber-400 cursor-pointer"
                  >
                    {isPlayingPreview ? (
                      <Pause className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Play className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsPlayingPreview(false);
                      setPreviewTime(0);
                    }}
                    title="بازگشت به ابتدا"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0E1219] dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <div dir="ltr" className="px-2 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatTimecode(previewTime)}
                    </span>
                    <span className="mx-1 text-slate-400">/</span>
                    <span>{formatTimecode(totalDuration)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    تصویر {currentSlideIndex + 1} از {slides.length}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>هر تصویر:</span>
                  <span dir="ltr" className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                    {perSlideSec.toFixed(1)}s
                  </span>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Slides Sequence Strip */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-[#131720]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                ترتیب تصاویر کلیپ
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                ترتیب نمایش عکس‌ها را با فلش‌ها جابه‌جا کنید یا تصویر جدید بیفزایید.
              </p>
            </div>
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-amber-500 hover:text-amber-600 dark:border-slate-700 dark:bg-[#1C2230] dark:text-slate-200 dark:hover:border-amber-500 dark:hover:text-amber-400 cursor-pointer"
            >
              <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>افزودن عکس</span>
            </button>
          </div>

          {slides.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
              هنوز تصویری اضافه نشده است.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {slides.map((slide, idx) => (
                <div
                  key={slide.id}
                  className="group relative overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-[#0B0E14]"
                >
                  <div className="aspect-video w-full overflow-hidden bg-slate-900">
                    <img
                      src={slide.url}
                      alt={slide.name}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                    <span dir="ltr" className="font-mono text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveSlide(idx, -1)}
                        title="انتقال به قبل"
                        className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-500 hover:bg-slate-200 disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === slides.length - 1}
                        onClick={() => moveSlide(idx, 1)}
                        title="انتقال به بعد"
                        className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-500 hover:bg-slate-200 disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeSlide(slide.id)}
                        title="حذف عکس"
                        className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Background Music / Audio Track Selector */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-[#131720]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Music className="h-4 w-4 text-amber-500" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  آهنگ یا صدای پس‌زمینه کلیپ
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  فایل MP3/WAV/OGG بارگذاری کنید، یا صدای استخراج‌شده از بخش برش را اینجا بفرستید.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => audioInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-amber-500 hover:text-amber-600 dark:border-slate-700 dark:bg-[#1C2230] dark:text-slate-200 dark:hover:border-amber-500 dark:hover:text-amber-400 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{audioTrack ? 'تغییر آهنگ' : 'انتخاب فایل صوتی'}</span>
              </button>

              {audioTrack && (
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(audioTrack.url);
                    onAudioTrackChange(null);
                    setIsPlayingPreview(false);
                  }}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-500 hover:border-red-300 hover:text-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:border-red-900 dark:hover:text-red-400 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>حذف صدا</span>
                </button>
              )}
            </div>
          </div>

          {audioTrack ? (
            <div className="mt-4 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {audioTrack.name}
                </span>
                <span dir="ltr" className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  مدت آهنگ: {formatTimecode(audioTrack.duration)}
                </span>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                  <label htmlFor="audio-offset-slider">شروع پخش آهنگ از ثانیه</label>
                  <span dir="ltr" className="font-mono tabular-nums">
                    {formatTimecode(options.audioStartOffset)}
                  </span>
                </div>
                <input
                  id="audio-offset-slider"
                  type="range"
                  min={0}
                  max={Math.max(0, Math.floor((audioTrack.duration - 0.5) * 10) / 10)}
                  step={0.1}
                  value={options.audioStartOffset}
                  onChange={(e) =>
                    setOptions({...options, audioStartOffset: Number(e.target.value)})
                  }
                  className="h-2 w-full cursor-pointer accent-amber-500"
                />
              </div>
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              در صورت انتخاب نکردن صدا، کلیپ تصویری بی‌صدا ساخته می‌شود.
            </p>
          )}
        </section>
      </div>

      {/* Right Control Panel */}
      <aside
        id="export-settings"
        className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#131720] lg:col-span-4"
      >
        <div className="space-y-5">
          <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              تنظیمات کلیپ تصویری
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              ابعاد قاب، زمان نمایش هر تصویر و افکت انتقال بین عکس‌ها را مشخص کنید.
            </p>
          </div>

          {/* Aspect Ratio */}
          <div>
            <span className="mb-2 block text-xs font-medium text-slate-700 dark:text-slate-300">
              نسبت تصویر ویدیو
            </span>
            <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-100 p-1 dark:bg-[#0B0E14]">
              {ASPECT_PRESETS.map((preset) => {
                const active = options.aspectRatio === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setOptions({...options, aspectRatio: preset.id})}
                    className={`flex flex-col items-center rounded-md px-2 py-2 text-center transition-colors cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-[#1C2230] dark:text-slate-50'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    <span className="whitespace-nowrap text-xs font-semibold">{preset.label}</span>
                    <span dir="ltr" className="mt-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {preset.size}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Timing & Sync */}
          <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            {audioTrack && (
              <div className="flex items-center justify-between gap-3">
                <label
                  htmlFor="sync-audio-toggle"
                  className="text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  تنظیم خودکار زمان با طول آهنگ
                </label>
                <button
                  id="sync-audio-toggle"
                  type="button"
                  role="switch"
                  aria-checked={options.syncToAudio}
                  onClick={() => setOptions({...options, syncToAudio: !options.syncToAudio})}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    options.syncToAudio ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                      options.syncToAudio ? '-translate-x-6' : '-translate-x-1'
                    }`}
                  />
                </button>
              </div>
            )}

            {(!options.syncToAudio || !audioTrack) && (
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <label
                    htmlFor="slide-seconds-slider"
                    className="font-medium text-slate-700 dark:text-slate-300"
                  >
                    مدت نمایش هر عکس
                  </label>
                  <span dir="ltr" className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {options.secondsPerSlide}s
                  </span>
                </div>
                <input
                  id="slide-seconds-slider"
                  type="range"
                  min={1}
                  max={12}
                  step={0.5}
                  value={options.secondsPerSlide}
                  onChange={(e) =>
                    setOptions({...options, secondsPerSlide: Number(e.target.value)})
                  }
                  className="h-2 w-full cursor-pointer accent-amber-500"
                />
              </div>
            )}
          </div>

          {/* Transition & Fit */}
          <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div>
              <span className="mb-2 block text-xs font-medium text-slate-700 dark:text-slate-300">
                جلوه حرکت و انتقال عکس‌ها
              </span>
              <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1 dark:bg-[#0B0E14]">
                {TRANSITIONS.map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => setOptions({...options, transition: tr.id})}
                    className={`rounded-md px-2 py-1.5 text-xs transition-colors cursor-pointer ${
                      options.transition === tr.id
                        ? 'bg-white font-semibold text-slate-900 shadow-sm dark:bg-[#1C2230] dark:text-amber-400'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {tr.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="fit-mode-select"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                نحوه چیدمان عکس در قاب
              </label>
              <select
                id="fit-mode-select"
                value={options.fitMode}
                onChange={(e) =>
                  setOptions({...options, fitMode: e.target.value as ImageFitMode})
                }
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0E14] dark:text-slate-100"
              >
                <option value="contain-blur">نمایش کامل عکس + پس‌زمینه تار</option>
                <option value="cover">پر کردن کامل قاب (برش لبه‌ها)</option>
              </select>
            </div>
          </div>

          {/* Overlay Caption & Audio Gain */}
          <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div>
              <label
                htmlFor="overlay-text-input"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                متن عنوان روی کلیپ (اختیاری)
              </label>
              <input
                id="overlay-text-input"
                type="text"
                value={options.overlayText}
                onChange={(e) => setOptions({...options, overlayText: e.target.value})}
                placeholder="مثلاً: سفر به شمال ۱۴۰۴"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-amber-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#0B0E14] dark:text-slate-100 dark:focus:bg-[#0E1219]"
              />
            </div>

            <div>
              <label
                htmlFor="photo-clip-name"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                نام فایل خروجی
              </label>
              <input
                id="photo-clip-name"
                type="text"
                value={options.clipName}
                onChange={(e) => setOptions({...options, clipName: e.target.value})}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-amber-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#0B0E14] dark:text-slate-100 dark:focus:bg-[#0E1219]"
              />
            </div>

            {audioTrack && (
              <>
                <div className="flex items-center justify-between gap-3">
                  <label
                    htmlFor="fade-audio-toggle"
                    className="text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    نرم‌شدن ابتدای و انتهای آهنگ (Fade)
                  </label>
                  <button
                    id="fade-audio-toggle"
                    type="button"
                    role="switch"
                    aria-checked={options.fadeAudio}
                    onClick={() => setOptions({...options, fadeAudio: !options.fadeAudio})}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      options.fadeAudio ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                        options.fadeAudio ? '-translate-x-6' : '-translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <label
                      htmlFor="music-gain-slider"
                      className="font-medium text-slate-700 dark:text-slate-300"
                    >
                      بلندی صدای آهنگ
                    </label>
                    <span dir="ltr" className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {options.audioGainPercent}%
                    </span>
                  </div>
                  <input
                    id="music-gain-slider"
                    type="range"
                    min={30}
                    max={180}
                    step={5}
                    value={options.audioGainPercent}
                    onChange={(e) =>
                      setOptions({...options, audioGainPercent: Number(e.target.value)})
                    }
                    className="h-2 w-full cursor-pointer accent-amber-500"
                  />
                </div>
              </>
            )}
          </div>
        </div>

        {/* Render Action */}
        <div className="mt-6 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>مدت کل کلیپ نهایی</span>
            <span dir="ltr" className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
              {formatTimecode(totalDuration)}
            </span>
          </div>

          {errorMessage && (
            <div className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && !isExporting && (
            <div className="flex items-start gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{successMessage}</span>
            </div>
          )}

          {isExporting ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-200">
                <span>در حال رندر و ذخیره کلیپ...</span>
                <span dir="ltr" className="font-mono tabular-nums">
                  {exportProgress}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full bg-amber-500 transition-[width] duration-150"
                  style={{width: `${exportProgress}%`}}
                />
              </div>
              <button
                type="button"
                onClick={() => exportAbortRef.current?.abort()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1C2230] dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                <span>لغو رندر</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={slides.length === 0}
              onClick={handleExportVideo}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-3 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 cursor-pointer"
            >
              <Film className="h-4 w-4" aria-hidden="true" />
              <span>ساخت و ذخیره کلیپ تصویری</span>
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
