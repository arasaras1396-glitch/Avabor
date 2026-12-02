import {useEffect, useRef, useState} from 'react';
import {ChevronLeft, ChevronRight, Crosshair} from 'lucide-react';
import {formatTimecode, parseTimecode} from '../utils/timecode';

interface WaveformTimelineProps {
  duration: number;
  currentTime: number;
  startTime: number;
  endTime: number;
  peaks: number[];
  sampleRate?: number;
  hasAudio: boolean;
  decodeFallbackUsed: boolean;
  isDark: boolean;
  onSeek: (time: number) => void;
  onRangeChange: (start: number, end: number) => void;
}

type DragMode = 'none' | 'start' | 'end' | 'move' | 'seek';

const MIN_CLIP_SECONDS = 0.25;

export function WaveformTimeline({
  duration,
  currentTime,
  startTime,
  endTime,
  peaks,
  sampleRate,
  hasAudio,
  decodeFallbackUsed,
  isDark,
  onSeek,
  onRangeChange,
}: WaveformTimelineProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [dragMode, setDragMode] = useState<DragMode>('none');
  const dragOriginRef = useRef<{
    clientX: number;
    initStart: number;
    initEnd: number;
  }>({clientX: 0, initStart: 0, initEnd: 0});

  const [startInput, setStartInput] = useState(() => formatTimecode(startTime));
  const [endInput, setEndInput] = useState(() => formatTimecode(endTime));

  useEffect(() => {
    setStartInput(formatTimecode(startTime));
  }, [startTime]);

  useEffect(() => {
    setEndInput(formatTimecode(endTime));
  }, [endTime]);

  // Draw crisp HiDPI waveform on canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = trackRef.current;
    if (!canvas || !container) return;

    const draw = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(rect.width * dpr);
      canvas.height = Math.floor(rect.height * dpr);

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.scale(dpr, dpr);

      const w = rect.width;
      const h = rect.height;
      ctx.clearRect(0, 0, w, h);

      const safeDuration = Math.max(0.1, duration);
      const startRatio = startTime / safeDuration;
      const endRatio = endTime / safeDuration;
      const playRatio = Math.max(0, Math.min(1, currentTime / safeDuration));

      // Shaded active trim region
      const selX = startRatio * w;
      const selW = Math.max(2, (endRatio - startRatio) * w);
      ctx.fillStyle = isDark ? 'rgba(245, 158, 11, 0.12)' : 'rgba(245, 158, 11, 0.16)';
      ctx.fillRect(selX, 0, selW, h);

      // Center baseline
      ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(100, 116, 139, 0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      // Waveform bars
      const barCount = peaks.length || 120;
      const step = w / barCount;
      const barWidth = Math.max(1.5, step * 0.62);

      for (let i = 0; i < barCount; i++) {
        const barCenterRatio = (i + 0.5) / barCount;
        const inSelection = barCenterRatio >= startRatio && barCenterRatio <= endRatio;
        const amp = peaks[i] ?? 0.1;
        const barH = Math.max(4, amp * (h * 0.78));
        const x = i * step + (step - barWidth) / 2;
        const y = (h - barH) / 2;

        if (!hasAudio) {
          ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(100, 116, 139, 0.24)';
        } else if (inSelection) {
          ctx.fillStyle = isDark ? '#F59E0B' : '#D97706';
        } else {
          ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.36)' : 'rgba(100, 116, 139, 0.36)';
        }

        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, 1.5);
        ctx.fill();
      }

      // Dimmed masks outside selection
      ctx.fillStyle = isDark ? 'rgba(11, 14, 20, 0.48)' : 'rgba(248, 250, 252, 0.48)';
      if (selX > 0) ctx.fillRect(0, 0, selX, h);
      if (selX + selW < w) ctx.fillRect(selX + selW, 0, w - (selX + selW), h);

      // Playhead needle
      const playX = playRatio * w;
      ctx.strokeStyle = isDark ? '#F8FAFC' : '#0F172A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(playX, 0);
      ctx.lineTo(playX, h);
      ctx.stroke();

      // Playhead top cap
      ctx.fillStyle = isDark ? '#F8FAFC' : '#0F172A';
      ctx.beginPath();
      ctx.arc(playX, 6, 4, 0, Math.PI * 2);
      ctx.fill();
    };

    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(container);
    return () => observer.disconnect();
  }, [duration, currentTime, startTime, endTime, peaks, hasAudio, isDark]);

  const timeFromClientX = (clientX: number): number => {
    const el = trackRef.current;
    if (!el || duration <= 0) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * duration;
  };

  useEffect(() => {
    if (dragMode === 'none') return;

    const handleMove = (e: PointerEvent) => {
      const el = trackRef.current;
      if (!el || duration <= 0) return;

      if (dragMode === 'start') {
        const t = timeFromClientX(e.clientX);
        const clamped = Math.max(0, Math.min(t, endTime - MIN_CLIP_SECONDS));
        onRangeChange(clamped, endTime);
      } else if (dragMode === 'end') {
        const t = timeFromClientX(e.clientX);
        const clamped = Math.min(duration, Math.max(t, startTime + MIN_CLIP_SECONDS));
        onRangeChange(startTime, clamped);
      } else if (dragMode === 'move') {
        const rect = el.getBoundingClientRect();
        const deltaSec = ((e.clientX - dragOriginRef.current.clientX) / rect.width) * duration;
        const span = dragOriginRef.current.initEnd - dragOriginRef.current.initStart;
        let nextStart = dragOriginRef.current.initStart + deltaSec;
        nextStart = Math.max(0, Math.min(duration - span, nextStart));
        onRangeChange(nextStart, nextStart + span);
      } else if (dragMode === 'seek') {
        onSeek(timeFromClientX(e.clientX));
      }
    };

    const handleUp = () => {
      setDragMode('none');
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [dragMode, duration, startTime, endTime, onRangeChange, onSeek]);

  const safeDuration = Math.max(0.1, duration);
  const startPercent = (startTime / safeDuration) * 100;
  const endPercent = (endTime / safeDuration) * 100;
  const selectedSpan = Math.max(0, endTime - startTime);

  const commitStartInput = () => {
    const parsed = parseTimecode(startInput);
    if (parsed === null) {
      setStartInput(formatTimecode(startTime));
      return;
    }
    const clamped = Math.max(0, Math.min(parsed, endTime - MIN_CLIP_SECONDS));
    onRangeChange(clamped, endTime);
    setStartInput(formatTimecode(clamped));
  };

  const commitEndInput = () => {
    const parsed = parseTimecode(endInput);
    if (parsed === null) {
      setEndInput(formatTimecode(endTime));
      return;
    }
    const clamped = Math.min(duration, Math.max(parsed, startTime + MIN_CLIP_SECONDS));
    onRangeChange(startTime, clamped);
    setEndInput(formatTimecode(clamped));
  };

  const nudgeStart = (delta: number) => {
    const next = Math.max(0, Math.min(startTime + delta, endTime - MIN_CLIP_SECONDS));
    onRangeChange(next, endTime);
  };

  const nudgeEnd = (delta: number) => {
    const next = Math.min(duration, Math.max(endTime + delta, startTime + MIN_CLIP_SECONDS));
    onRangeChange(startTime, next);
  };

  const setStartToCurrent = () => {
    const next = Math.max(0, Math.min(currentTime, endTime - MIN_CLIP_SECONDS));
    onRangeChange(next, endTime);
  };

  const setEndToCurrent = () => {
    const next = Math.min(duration, Math.max(currentTime, startTime + MIN_CLIP_SECONDS));
    onRangeChange(startTime, next);
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-[#131720]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          خط زمانی و برش موج صدا
        </h2>
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>کل فایل:</span>
          <span dir="ltr" className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
            {formatTimecode(duration)}
          </span>
          <span aria-hidden="true">·</span>
          <span>بازه برش:</span>
          <span dir="ltr" className="font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400">
            {formatTimecode(selectedSpan)}
          </span>
          {sampleRate ? (
            <>
              <span aria-hidden="true">·</span>
              <span dir="ltr" className="font-mono tabular-nums">
                {sampleRate.toLocaleString('en-US')} Hz
              </span>
            </>
          ) : null}
        </div>
      </div>

      {!hasAudio && (
        <p className="mb-3 text-xs text-amber-600 dark:text-amber-400">
          این فایل ویدیویی فاقد مسیر صوتی قابل پخش است؛ امکان برش تصویری همچنان فعال می‌باشد.
        </p>
      )}
      {hasAudio && decodeFallbackUsed && (
        <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
          کدک صوتی این فایل برای رسم موج مستقیم پشتیبانی نشد؛ برش دقیق روی خط زمانی با حالت ضبط مستقیم انجام می‌شود.
        </p>
      )}

      {/* Interactive LTR Waveform Container */}
      <div
        ref={trackRef}
        dir="ltr"
        className="relative h-28 w-full select-none touch-none overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-[#0B0E14]"
        onPointerDown={(e) => {
          if (e.target === canvasRef.current || e.target === trackRef.current) {
            setDragMode('seek');
            onSeek(timeFromClientX(e.clientX));
          }
        }}
      >
        <canvas ref={canvasRef} className="block h-full w-full cursor-crosshair" />

        {/* Draggable Selection Body */}
        <div
          role="slider"
          aria-label="جابجایی بازه برش"
          aria-valuemin={0}
          aria-valuemax={duration}
          aria-valuenow={startTime}
          tabIndex={0}
          style={{
            left: `${startPercent}%`,
            width: `${Math.max(0.5, endPercent - startPercent)}%`,
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
            dragOriginRef.current = {
              clientX: e.clientX,
              initStart: startTime,
              initEnd: endTime,
            };
            setDragMode('move');
          }}
          className="absolute inset-y-0 border-y-2 border-amber-500/80 cursor-grab active:cursor-grabbing"
        />

        {/* Start Trim Handle */}
        <button
          type="button"
          aria-label="دستگیره شروع برش"
          style={{left: `${startPercent}%`}}
          onPointerDown={(e) => {
            e.stopPropagation();
            setDragMode('start');
          }}
          className="group absolute inset-y-0 z-10 -translate-x-1/2 flex w-5 items-center justify-center cursor-ew-resize focus-visible:outline-2 focus-visible:outline-amber-500"
        >
          <span className="h-full w-1 bg-amber-500 transition-transform group-hover:scale-x-150" />
          <span className="absolute top-1/2 -translate-y-1/2 flex h-7 w-3.5 items-center justify-center rounded bg-amber-500 text-slate-950 shadow-sm">
            <span className="h-3.5 w-0.5 rounded-full bg-slate-950/70" />
          </span>
        </button>

        {/* End Trim Handle */}
        <button
          type="button"
          aria-label="دستگیره پایان برش"
          style={{left: `${endPercent}%`}}
          onPointerDown={(e) => {
            e.stopPropagation();
            setDragMode('end');
          }}
          className="group absolute inset-y-0 z-10 -translate-x-1/2 flex w-5 items-center justify-center cursor-ew-resize focus-visible:outline-2 focus-visible:outline-amber-500"
        >
          <span className="h-full w-1 bg-amber-500 transition-transform group-hover:scale-x-150" />
          <span className="absolute top-1/2 -translate-y-1/2 flex h-7 w-3.5 items-center justify-center rounded bg-amber-500 text-slate-950 shadow-sm">
            <span className="h-3.5 w-0.5 rounded-full bg-slate-950/70" />
          </span>
        </button>
      </div>

      {/* Fine Numeric Trim Controls */}
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {/* Start Point Control */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-[#0E1219]">
          <div className="flex items-center gap-2">
            <label
              htmlFor="trim-start-input"
              className="text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              نقطه شروع
            </label>
            <input
              id="trim-start-input"
              dir="ltr"
              type="text"
              value={startInput}
              onChange={(e) => setStartInput(e.target.value)}
              onBlur={commitStartInput}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitStartInput();
              }}
              className="w-24 rounded-md border border-slate-300 bg-white px-2 py-1 text-center font-mono text-xs tabular-nums text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-[#161B26] dark:text-slate-100"
            />
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => nudgeStart(-0.1)}
              title="۰.۱ ثانیه عقب‌تر"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#161B26] dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => nudgeStart(0.1)}
              title="۰.۱ ثانیه جلوتر"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#161B26] dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={setStartToCurrent}
              className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-amber-500 hover:text-amber-600 dark:border-slate-700 dark:bg-[#161B26] dark:text-slate-200 dark:hover:border-amber-500 dark:hover:text-amber-400 cursor-pointer"
            >
              <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
              <span>از مکان فعلی</span>
            </button>
          </div>
        </div>

        {/* End Point Control */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-[#0E1219]">
          <div className="flex items-center gap-2">
            <label
              htmlFor="trim-end-input"
              className="text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              نقطه پایان
            </label>
            <input
              id="trim-end-input"
              dir="ltr"
              type="text"
              value={endInput}
              onChange={(e) => setEndInput(e.target.value)}
              onBlur={commitEndInput}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitEndInput();
              }}
              className="w-24 rounded-md border border-slate-300 bg-white px-2 py-1 text-center font-mono text-xs tabular-nums text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-[#161B26] dark:text-slate-100"
            />
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => nudgeEnd(-0.1)}
              title="۰.۱ ثانیه عقب‌تر"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#161B26] dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => nudgeEnd(0.1)}
              title="۰.۱ ثانیه جلوتر"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#161B26] dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={setEndToCurrent}
              className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-amber-500 hover:text-amber-600 dark:border-slate-700 dark:bg-[#161B26] dark:text-slate-200 dark:hover:border-amber-500 dark:hover:text-amber-400 cursor-pointer"
            >
              <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
              <span>از مکان فعلی</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
