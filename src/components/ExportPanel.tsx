import {AlertCircle, CheckCircle2, Film, Music, Scissors, X} from 'lucide-react';
import type {
  AudioChannelMode,
  AudioExportOptions,
  BitrateOption,
  FadeOption,
  OutputFormat,
  SampleRateOption,
} from '../types/media';
import {formatTimecode} from '../utils/timecode';

interface ExportPanelProps {
  options: AudioExportOptions;
  onChange: (next: AudioExportOptions) => void;
  hasVideo: boolean;
  hasAudio: boolean;
  decodeFallbackUsed: boolean;
  trimDuration: number;
  isExporting: boolean;
  exportProgress: number;
  exportError: string | null;
  exportSuccessMessage: string | null;
  onExport: () => void;
  onCancelExport: () => void;
}

const FORMAT_ITEMS: Array<{id: OutputFormat; label: string; sub: string}> = [
  {id: 'mp3', label: 'MP3 صوتی', sub: 'کم‌حجم و همه‌کاره'},
  {id: 'wav', label: 'WAV استودیویی', sub: 'بدون افت کیفیت'},
  {id: 'webm-video', label: 'ویدیوی برش‌خورده', sub: 'خروجی تصویری WebM'},
];

const BITRATES: BitrateOption[] = [128, 192, 320];
const FADES: FadeOption[] = [0, 0.5, 1, 2];

export function ExportPanel({
  options,
  onChange,
  hasVideo,
  hasAudio,
  decodeFallbackUsed,
  trimDuration,
  isExporting,
  exportProgress,
  exportError,
  exportSuccessMessage,
  onExport,
  onCancelExport,
}: ExportPanelProps) {
  const isAudioOutput = options.format !== 'webm-video';
  const canExport = hasVideo && trimDuration >= 0.2 && (!isAudioOutput || hasAudio);

  return (
    <aside
      id="export-settings"
      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#131720]"
    >
      <div className="space-y-5">
        <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            تنظیمات تبدیل و خروجی
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            قسمت برش‌خورده را به فایل صوتی استخراج کنید یا همان بخش ویدیو را ذخیره نمایید.
          </p>
        </div>

        {/* Format Segmented Control */}
        <div>
          <span className="mb-2 block text-xs font-medium text-slate-700 dark:text-slate-300">
            نوع خروجی
          </span>
          <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-100 p-1 dark:bg-[#0B0E14]">
            {FORMAT_ITEMS.map((item) => {
              const active = options.format === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChange({...options, format: item.id})}
                  className={`flex flex-col items-center rounded-md px-2 py-2 text-center transition-colors cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-[#1C2230] dark:text-slate-50'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <span className="whitespace-nowrap text-xs font-semibold">{item.label}</span>
                  <span className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {item.sub}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Output Clip Name */}
        <div>
          <label
            htmlFor="clip-name-input"
            className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            نام فایل خروجی
          </label>
          <input
            id="clip-name-input"
            type="text"
            value={options.clipName}
            onChange={(e) => onChange({...options, clipName: e.target.value})}
            placeholder="نام فایل..."
            className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-amber-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#0B0E14] dark:text-slate-100 dark:focus:bg-[#0E1219]"
          />
        </div>

        {/* Audio-specific Options */}
        {isAudioOutput && !decodeFallbackUsed && (
          <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
            {options.format === 'mp3' && (
              <div>
                <span className="mb-2 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  کیفیت بیت‌ریت MP3
                </span>
                <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-100 p-1 dark:bg-[#0B0E14]">
                  {BITRATES.map((kbps) => (
                    <button
                      key={kbps}
                      type="button"
                      onClick={() => onChange({...options, bitrateKbps: kbps})}
                      dir="ltr"
                      className={`rounded-md py-1.5 font-mono text-xs tabular-nums transition-colors cursor-pointer ${
                        options.bitrateKbps === kbps
                          ? 'bg-white font-semibold text-slate-900 shadow-sm dark:bg-[#1C2230] dark:text-amber-400'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      {kbps} kbps
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="channels-select"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  کانال صدا
                </label>
                <select
                  id="channels-select"
                  value={options.channels}
                  onChange={(e) =>
                    onChange({...options, channels: e.target.value as AudioChannelMode})
                  }
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0E14] dark:text-slate-100"
                >
                  <option value="stereo">استریو (۲ کاناله)</option>
                  <option value="mono">مونو (تک‌کاناله)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="samplerate-select"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  نرخ نمونه‌برداری
                </label>
                <select
                  id="samplerate-select"
                  value={String(options.sampleRate)}
                  onChange={(e) => {
                    const val = e.target.value;
                    const parsed: SampleRateOption =
                      val === 'original' ? 'original' : (Number(val) as 48000 | 44100 | 22050);
                    onChange({...options, sampleRate: parsed});
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0E14] dark:text-slate-100"
                >
                  <option value="original">اصلی فایل</option>
                  <option value="48000">48,000 Hz</option>
                  <option value="44100">44,100 Hz</option>
                  <option value="22050">22,050 Hz</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="normalize-toggle"
                className="text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                نرمال‌سازی خودکار بلندی صدا
              </label>
              <button
                id="normalize-toggle"
                type="button"
                role="switch"
                aria-checked={options.normalize}
                onClick={() => onChange({...options, normalize: !options.normalize})}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                  options.normalize ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                    options.normalize ? '-translate-x-6' : '-translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>
        )}

        {/* Fade & Gain Controls (Available for both audio and video) */}
        <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
          <div>
            <span className="mb-2 block text-xs font-medium text-slate-700 dark:text-slate-300">
              افکت نرم‌شدن ابتدا و انتها (Fade)
            </span>
            <div className="grid grid-cols-4 gap-1.5 rounded-lg bg-slate-100 p-1 dark:bg-[#0B0E14]">
              {FADES.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onChange({...options, fadeSeconds: sec})}
                  className={`rounded-md py-1.5 text-xs transition-colors cursor-pointer ${
                    options.fadeSeconds === sec
                      ? 'bg-white font-semibold text-slate-900 shadow-sm dark:bg-[#1C2230] dark:text-amber-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {sec === 0 ? 'خاموش' : `${sec} ثانیه`}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <label
                htmlFor="gain-slider"
                className="font-medium text-slate-700 dark:text-slate-300"
              >
                سطح صدای خروجی
              </label>
              <span dir="ltr" className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                {options.gainPercent}%
              </span>
            </div>
            <input
              id="gain-slider"
              type="range"
              min={50}
              max={200}
              step={5}
              value={options.gainPercent}
              onChange={(e) => onChange({...options, gainPercent: Number(e.target.value)})}
              className="h-2 w-full cursor-pointer accent-amber-500"
            />
          </div>
        </div>
      </div>

      {/* Action Area */}
      <div className="mt-6 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>مدت بخش انتخاب‌شده</span>
          <span dir="ltr" className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
            {formatTimecode(trimDuration)}
          </span>
        </div>

        {exportError && (
          <div className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{exportError}</span>
          </div>
        )}

        {exportSuccessMessage && !isExporting && (
          <div className="flex items-start gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{exportSuccessMessage}</span>
          </div>
        )}

        {isExporting ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-200">
              <span>در حال پردازش و تبدیل...</span>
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
              onClick={onCancelExport}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1C2230] dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span>لغو پردازش</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={!canExport}
            onClick={onExport}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-3 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 cursor-pointer"
          >
            {isAudioOutput ? (
              <>
                <Music className="h-4 w-4" aria-hidden="true" />
                <span>برش و تبدیل به فایل صوتی</span>
              </>
            ) : (
              <>
                <Film className="h-4 w-4" aria-hidden="true" />
                <span>برش و ذخیره کلیپ ویدیویی</span>
              </>
            )}
          </button>
        )}

        {!hasVideo && (
          <p className="flex items-center justify-center gap-1.5 text-center text-xs text-slate-500 dark:text-slate-400">
            <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
            <span>ابتدا یک فایل تصویری بارگذاری کنید.</span>
          </p>
        )}
      </div>
    </aside>
  );
}
