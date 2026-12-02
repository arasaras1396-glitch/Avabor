import {Upload} from 'lucide-react';

interface TopBarProps {
  onPickFile: () => void;
  actionLabel: string;
}

export function TopBar({onPickFile, actionLabel}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800/80 dark:bg-[#0B0E14]/95">
      <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-8 px-4 py-3.5 sm:px-6 lg:px-8">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#workspace"
          className="whitespace-nowrap shrink-0 text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-500"
        >
          آوا بُر
        </a>

        {/* Zone 2: Concise single-line text nav links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-400">
          <a
            href="#workspace"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 dark:hover:text-slate-100"
          >
            فضای کار
          </a>
          <a
            href="#export-settings"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 dark:hover:text-slate-100"
          >
            تنظیمات خروجی
          </a>
          <a
            href="#exports"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 dark:hover:text-slate-100"
          >
            خروجی‌های آماده
          </a>
          <a
            href="#guide"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 dark:hover:text-slate-100"
          >
            راهنما
          </a>
        </nav>

        {/* Zone 3: 1 Primary Action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={onPickFile}
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 cursor-pointer"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>{actionLabel}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
