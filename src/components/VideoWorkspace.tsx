import {useCallback, useEffect, useRef, useState} from 'react';
import {
  Film,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {AudioExportOptions, ExportedClip, VideoFileInfo} from '../types/media';
import {
  captureTrimmedAudioFallback,
  decodeAudioFromFile,
  encodeMp3Blob,
  encodeWavBlob,
  extractWaveformPeaks,
  renderTrimmedAudioBuffer,
} from '../utils/audioProcessor';
import {generateSampleStudioVideo} from '../utils/sampleVideo';
import {formatBytes, formatTimecode, sanitizeBaseFilename} from '../utils/timecode';
import {exportTrimmedVideoClip} from '../utils/videoTrimmer';
import {ExportPanel} from './ExportPanel';
import {WaveformTimeline} from './WaveformTimeline';

interface VideoWorkspaceProps {
  videoInfo: VideoFileInfo | null;
  onVideoLoaded: (info: VideoFileInfo | null) => void;
  onClipExported: (clip: ExportedClip) => void;
  isDark: boolean;
  externalPickTrigger: number;
}

const PLAYBACK_RATES = [0.5, 1, 1.5, 2];

export function VideoWorkspace({
  videoInfo,
  onVideoLoaded,
  onClipExported,
  isDark,
  externalPickTrigger,
}: VideoWorkspaceProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [sampleProgress, setSampleProgress] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [startTime, setStartTime] = useState(0);
  const [endTime, setEndTime] = useState(0);
  const [loopSelection, setLoopSelection] = useState(true);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);

  const [exportOptions, setExportOptions] = useState<AudioExportOptions>({
    format: 'mp3',
    bitrateKbps: 192,
    sampleRate: 'original',
    channels: 'stereo',
    fadeSeconds: 0.5,
    normalize: false,
    gainPercent: 100,
    clipName: 'extracted-audio',
  });

  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportSuccessMessage, setExportSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (externalPickTrigger > 0) {
      fileInputRef.current?.click();
    }
  }, [externalPickTrigger]);

  const handleLoadVideoFile = useCallback(
    async (file: File) => {
      if (!file.type.startsWith('video/') && !/\.(mp4|webm|mov|mkv|ogg|avi|m4v)$/i.test(file.name)) {
        setLoadError('فرمت فایل انتخاب‌شده پشتیبانی نمی‌شود. لطفاً یک فایل تصویری (MP4، WebM، MOV) انتخاب کنید.');
        return;
      }

      setLoadError(null);
      setExportError(null);
      setExportSuccessMessage(null);
      setIsLoadingFile(true);
      setIsPlaying(false);

      const url = URL.createObjectURL(file);

      try {
        // Read metadata from hidden probe video
        const probe = document.createElement('video');
        probe.preload = 'metadata';
        probe.src = url;

        const meta = await new Promise<{
          duration: number;
          width: number;
          height: number;
        }>((resolve, reject) => {
          probe.onloadedmetadata = () => {
            if (!Number.isFinite(probe.duration) || probe.duration <= 0) {
              // Handle WebM files whose duration resolves after seeking
              probe.currentTime = 1e101;
              probe.ontimeupdate = () => {
                probe.ontimeupdate = null;
                resolve({
                  duration: Number.isFinite(probe.duration) ? probe.duration : 0,
                  width: probe.videoWidth,
                  height: probe.videoHeight,
                });
              };
            } else {
              resolve({
                duration: probe.duration,
                width: probe.videoWidth,
                height: probe.videoHeight,
              });
            }
          };
          probe.onerror = () => reject(new Error('مرورگر قادر به پخش این فایل تصویری نیست.'));
        });

        const decodedBuffer = await decodeAudioFromFile(file);
        const duration = meta.duration || decodedBuffer?.duration || 0;

        if (duration <= 0) {
          throw new Error('مدت زمان فایل تصویری قابل تشخیص نیست.');
        }

        const hasAudio = decodedBuffer ? decodedBuffer.length > 0 : true;
        const decodeFallbackUsed = decodedBuffer === null;
        const waveformPeaks = decodedBuffer
          ? extractWaveformPeaks(decodedBuffer, 180)
          : new Array(180).fill(0.28);

        if (videoInfo?.url) {
          URL.revokeObjectURL(videoInfo.url);
        }

        const info: VideoFileInfo = {
          file,
          url,
          name: file.name,
          sizeBytes: file.size,
          duration,
          width: meta.width,
          height: meta.height,
          hasAudio,
          audioBuffer: decodedBuffer,
          waveformPeaks,
          decodeFallbackUsed,
        };

        onVideoLoaded(info);
        setCurrentTime(0);
        setStartTime(0);
        setEndTime(duration);
        setExportOptions((prev) => ({
          ...prev,
          clipName: `${sanitizeBaseFilename(file.name)}-cut`,
        }));
      } catch (err) {
        URL.revokeObjectURL(url);
        setLoadError(err instanceof Error ? err.message : 'خطا در باز کردن فایل ویدیویی');
      } finally {
        setIsLoadingFile(false);
      }
    },
    [videoInfo, onVideoLoaded],
  );

  const handleGenerateSample = async () => {
    setLoadError(null);
    setIsGeneratingSample(true);
    setSampleProgress(0);
    try {
      const sampleFile = await generateSampleStudioVideo((pct) => setSampleProgress(pct));
      await handleLoadVideoFile(sampleFile);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'خطا در ساخت ویدیوی نمونه');
    } finally {
      setIsGeneratingSample(false);
    }
  };

  // Smooth playhead animation & trim boundary enforcement
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !videoInfo) return;

    let rafId = 0;

    const syncLoop = () => {
      if (!vid.paused) {
        const now = vid.currentTime;
        if (now >= endTime) {
          if (loopSelection) {
            vid.currentTime = startTime;
            setCurrentTime(startTime);
          } else {
            vid.pause();
            vid.currentTime = endTime;
            setCurrentTime(endTime);
            setIsPlaying(false);
          }
        } else {
          setCurrentTime(now);
        }
        rafId = requestAnimationFrame(syncLoop);
      }
    };

    if (isPlaying) {
      rafId = requestAnimationFrame(syncLoop);
    }

    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, startTime, endTime, loopSelection, videoInfo]);

  const seekTo = useCallback((time: number) => {
    const vid = videoRef.current;
    if (!vid || !videoInfo) return;
    const clamped = Math.max(0, Math.min(videoInfo.duration, time));
    vid.currentTime = clamped;
    setCurrentTime(clamped);
  }, [videoInfo]);

  const togglePlay = useCallback(() => {
    const vid = videoRef.current;
    if (!vid || !videoInfo) return;
    if (vid.paused) {
      if (vid.currentTime < startTime || vid.currentTime >= endTime) {
        vid.currentTime = startTime;
      }
      vid.play().then(() => setIsPlaying(true)).catch(() => undefined);
    } else {
      vid.pause();
      setIsPlaying(false);
    }
  }, [videoInfo, startTime, endTime]);

  // Keyboard shortcuts for fast studio editing
  useEffect(() => {
    if (!videoInfo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === '[' || e.key === 'ج') {
        e.preventDefault();
        setStartTime((prev) => Math.max(0, Math.min(currentTime, endTime - 0.25)));
      } else if (e.key === ']' || e.key === 'چ') {
        e.preventDefault();
        setEndTime((prev) => Math.min(videoInfo.duration, Math.max(currentTime, startTime + 0.25)));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [videoInfo, togglePlay, currentTime, startTime, endTime]);

  const handleExport = async () => {
    if (!videoInfo) return;
    setExportError(null);
    setExportSuccessMessage(null);
    setIsExporting(true);
    setExportProgress(0);

    const controller = new AbortController();
    exportAbortRef.current = controller;
    const clipDuration = Math.max(0.1, endTime - startTime);

    try {
      let blob: Blob;
      let actualFormat = exportOptions.format;
      let sampleRateUsed: number | undefined;
      let channelsUsed: number | undefined;

      if (exportOptions.format === 'webm-video') {
        blob = await exportTrimmedVideoClip(
          videoInfo.url,
          startTime,
          endTime,
          {
            fadeSeconds: exportOptions.fadeSeconds,
            gainPercent: exportOptions.gainPercent,
          },
          (pct) => setExportProgress(pct),
          controller.signal,
        );
      } else if (videoInfo.audioBuffer) {
        setExportProgress(12);
        const renderedBuffer = await renderTrimmedAudioBuffer({
          sourceBuffer: videoInfo.audioBuffer,
          startTime,
          endTime,
          channels: exportOptions.channels,
          sampleRate: exportOptions.sampleRate,
          fadeSeconds: exportOptions.fadeSeconds,
          normalize: exportOptions.normalize,
          gainPercent: exportOptions.gainPercent,
        });
        sampleRateUsed = renderedBuffer.sampleRate;
        channelsUsed = renderedBuffer.numberOfChannels;

        if (exportOptions.format === 'wav') {
          setExportProgress(75);
          blob = encodeWavBlob(renderedBuffer);
          setExportProgress(100);
        } else {
          blob = await encodeMp3Blob(
            renderedBuffer,
            exportOptions.bitrateKbps,
            (pct) => setExportProgress(15 + Math.round(pct * 0.85)),
            controller.signal,
          );
        }
      } else {
        // Fallback real-time capture
        const res = await captureTrimmedAudioFallback(
          videoInfo.url,
          startTime,
          endTime,
          exportOptions.gainPercent,
          (pct) => setExportProgress(pct),
          controller.signal,
        );
        blob = res.blob;
        actualFormat = 'webm-video';
      }

      const url = URL.createObjectURL(blob);
      const baseTitle = exportOptions.clipName.trim() || 'extracted-clip';

      onClipExported({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: baseTitle,
        format: actualFormat,
        mediaKind: actualFormat === 'webm-video' ? 'video' : 'audio',
        url,
        blob,
        sizeBytes: blob.size,
        duration: clipDuration,
        startTime,
        endTime,
        sampleRate: sampleRateUsed,
        channels: channelsUsed,
        bitrateKbps: actualFormat === 'mp3' ? exportOptions.bitrateKbps : undefined,
        createdAt: Date.now(),
      });

      setExportSuccessMessage(
        actualFormat === 'webm-video'
          ? 'کلیپ ویدیویی برش‌خورده با موفقیت آماده شد.'
          : 'قسمت برش‌خورده با موفقیت به فایل صوتی تبدیل شد و در بخش خروجی‌ها قرار گرفت.',
      );
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setExportError(err instanceof Error ? err.message : 'خطا در تبدیل فایل');
      }
    } finally {
      setIsExporting(false);
      exportAbortRef.current = null;
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,.mp4,.webm,.mov,.mkv,.ogg,.m4v"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleLoadVideoFile(f);
          e.target.value = '';
        }}
      />

      {/* Left / Main Column */}
      <div className="space-y-6 lg:col-span-8">
        <section
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingFile(true);
          }}
          onDragLeave={() => setIsDraggingFile(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingFile(false);
            const f = e.dataTransfer.files?.[0];
            if (f) handleLoadVideoFile(f);
          }}
          className={`overflow-hidden rounded-xl border bg-white dark:bg-[#131720] transition-colors ${
            isDraggingFile
              ? 'border-amber-500 ring-2 ring-amber-500/30'
              : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          {!videoInfo ? (
            <div className="flex min-h-[380px] flex-col items-center justify-center px-6 py-12 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-amber-500 dark:border-slate-800 dark:bg-[#0B0E14]">
                <Film className="h-6 w-6" aria-hidden="true" />
              </div>

              <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                برش فایل تصویری و تبدیل قسمت انتخابی به صوت
              </h1>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                فایل ویدیویی خود (MP4، WebM، MOV یا MKV) را اینجا رها کنید تا بازه دلخواه را برش بزنید و به فایل صوتی MP3 یا WAV تبدیل کنید.
              </p>

              {loadError && (
                <p className="mt-4 max-w-md rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {loadError}
                </p>
              )}

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={isLoadingFile || isGeneratingSample}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>{isLoadingFile ? 'در حال تحلیل فایل...' : 'انتخاب فایل تصویری'}</span>
                </button>

                <button
                  type="button"
                  disabled={isLoadingFile || isGeneratingSample}
                  onClick={handleGenerateSample}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-[#1C2230] dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Sparkles className="h-4 w-4 text-amber-500" aria-hidden="true" />
                  <span>
                    {isGeneratingSample
                      ? `در حال ساخت ویدیوی نمونه (${sampleProgress}%)`
                      : 'تست با ویدیوی نمونه'}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <div>
              {/* Video Viewport */}
              <div className="relative flex items-center justify-center bg-black">
                <video
                  ref={videoRef}
                  src={videoInfo.url}
                  playsInline
                  onClick={togglePlay}
                  onPause={() => setIsPlaying(false)}
                  onPlay={() => setIsPlaying(true)}
                  onTimeUpdate={() => {
                    if (videoRef.current) {
                      setCurrentTime(videoRef.current.currentTime);
                    }
                  }}
                  className="max-h-[420px] w-full cursor-pointer object-contain"
                />
              </div>

              {/* File Info Line */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-4 py-2 text-xs text-slate-500 dark:border-slate-800 dark:bg-[#0E1219] dark:text-slate-400">
                <span className="max-w-xs truncate font-medium text-slate-800 dark:text-slate-200">
                  {videoInfo.name}
                </span>
                <div className="flex items-center gap-2">
                  {videoInfo.width > 0 && (
                    <>
                      <span dir="ltr" className="font-mono tabular-nums">
                        {videoInfo.width}×{videoInfo.height}
                      </span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <span dir="ltr" className="font-mono tabular-nums">
                    {formatBytes(videoInfo.sizeBytes)}
                  </span>
                </div>
              </div>

              {/* Studio Transport Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label={isPlaying ? 'توقف پخش' : 'پخش'}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500 text-slate-950 transition-colors hover:bg-amber-400 cursor-pointer"
                  >
                    {isPlaying ? (
                      <Pause className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Play className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => seekTo(startTime)}
                    title="پرش به نقطه شروع برش"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0E1219] dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <SkipForward className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => seekTo(currentTime - 5)}
                    title="۵ ثانیه عقب"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0E1219] dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <RotateCw className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => seekTo(currentTime + 5)}
                    title="۵ ثانیه جلو"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0E1219] dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => seekTo(endTime)}
                    title="پرش به نقطه پایان برش"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0E1219] dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <SkipBack className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <div dir="ltr" className="px-2 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatTimecode(currentTime)}
                    </span>
                    <span className="mx-1 text-slate-400">/</span>
                    <span>{formatTimecode(videoInfo.duration)}</span>
                  </div>
                </div>

                {/* Right Controls: Loop, Rate, Volume */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setLoopSelection((prev) => !prev)}
                    className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer ${
                      loopSelection
                        ? 'border-amber-500/60 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                        : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-[#0E1219] dark:text-slate-400'
                    }`}
                  >
                    <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>تکرار بازه</span>
                  </button>

                  <select
                    aria-label="سرعت پخش"
                    value={playbackRate}
                    onChange={(e) => {
                      const r = Number(e.target.value);
                      setPlaybackRate(r);
                      if (videoRef.current) videoRef.current.playbackRate = r;
                    }}
                    dir="ltr"
                    className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2 font-mono text-xs text-slate-700 dark:border-slate-700 dark:bg-[#0E1219] dark:text-slate-200"
                  >
                    {PLAYBACK_RATES.map((rate) => (
                      <option key={rate} value={rate}>
                        {rate}x
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={isMuted ? 'وصل صدا' : 'قطع صدا'}
                      onClick={() => {
                        const nextMuted = !isMuted;
                        setIsMuted(nextMuted);
                        if (videoRef.current) videoRef.current.muted = nextMuted;
                      }}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-[#0E1219] dark:text-slate-300 cursor-pointer"
                    >
                      {isMuted || volume === 0 ? (
                        <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                    <input
                      aria-label="میزان صدا"
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={isMuted ? 0 : volume}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setVolume(v);
                        setIsMuted(v === 0);
                        if (videoRef.current) {
                          videoRef.current.volume = v;
                          videoRef.current.muted = v === 0;
                        }
                      }}
                      className="h-1.5 w-16 cursor-pointer accent-amber-500"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Interactive Waveform & Trimmer */}
        {videoInfo && (
          <WaveformTimeline
            duration={videoInfo.duration}
            currentTime={currentTime}
            startTime={startTime}
            endTime={endTime}
            peaks={videoInfo.waveformPeaks}
            sampleRate={videoInfo.audioBuffer?.sampleRate}
            hasAudio={videoInfo.hasAudio}
            decodeFallbackUsed={videoInfo.decodeFallbackUsed}
            isDark={isDark}
            onSeek={seekTo}
            onRangeChange={(nextStart, nextEnd) => {
              setStartTime(nextStart);
              setEndTime(nextEnd);
            }}
          />
        )}
      </div>

      {/* Right Column: Audio / Video Export Panel */}
      <div className="lg:col-span-4">
        <ExportPanel
          options={exportOptions}
          onChange={setExportOptions}
          hasVideo={Boolean(videoInfo)}
          hasAudio={videoInfo?.hasAudio ?? true}
          decodeFallbackUsed={videoInfo?.decodeFallbackUsed ?? false}
          trimDuration={Math.max(0, endTime - startTime)}
          isExporting={isExporting}
          exportProgress={exportProgress}
          exportError={exportError}
          exportSuccessMessage={exportSuccessMessage}
          onExport={handleExport}
          onCancelExport={() => exportAbortRef.current?.abort()}
        />
      </div>
    </div>
  );
}
