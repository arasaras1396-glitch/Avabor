import {useEffect, useRef, useState} from 'react';
import {ImagePlus, Moon, Scissors, Sun} from 'lucide-react';
import {ExportsList} from './components/ExportsList';
import {OfflineIndicator} from './components/OfflineIndicator';
import {PhotoClipWorkspace} from './components/PhotoClipWorkspace';
import {PWAInstallButton} from './components/PWAInstallButton';
import {StudioGuide} from './components/StudioGuide';
import {TopBar} from './components/TopBar';
import {VideoWorkspace} from './components/VideoWorkspace';
import type {
  ExportedClip,
  PhotoClipAudioTrack,
  PhotoSlideItem,
  StudioMode,
  VideoFileInfo,
} from './types/media';
import {decodeAudioFromFile} from './utils/audioProcessor';

export default function App() {
  const [isDark, setIsDark] = useState(true);
  const [mode, setMode] = useState<StudioMode>('trim-extract');
  const [videoPickTrigger, setVideoPickTrigger] = useState(0);

  const [videoInfo, setVideoInfo] = useState<VideoFileInfo | null>(null);
  const [photoSlides, setPhotoSlides] = useState<PhotoSlideItem[]>([]);
  const [photoAudioTrack, setPhotoAudioTrack] = useState<PhotoClipAudioTrack | null>(null);
  const [exportedClips, setExportedClips] = useState<ExportedClip[]>([]);

  const clipsRef = useRef<ExportedClip[]>([]);
  clipsRef.current = exportedClips;

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDark]);

  // Revoke object URLs on unmount
  useEffect(() => {
    return () => {
      clipsRef.current.forEach((c) => URL.revokeObjectURL(c.url));
    };
  }, []);

  const handleClipExported = (clip: ExportedClip) => {
    setExportedClips((prev) => [clip, ...prev]);
  };

  const handleDeleteClip = (id: string) => {
    setExportedClips((prev) => {
      const target = prev.find((c) => c.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((c) => c.id !== id);
    });
  };

  const handleClearAll = () => {
    exportedClips.forEach((c) => URL.revokeObjectURL(c.url));
    setExportedClips([]);
  };

  const handleUseAudioInPhotoClip = async (clip: ExportedClip) => {
    const fileExt = clip.format === 'mp3' ? 'mp3' : 'wav';
    const file = new File([clip.blob], `${clip.title}.${fileExt}`, {type: clip.blob.type});
    const decoded = await decodeAudioFromFile(file);
    if (photoAudioTrack?.url) {
      URL.revokeObjectURL(photoAudioTrack.url);
    }
    const url = URL.createObjectURL(clip.blob);
    setPhotoAudioTrack({
      name: `${clip.title}.${fileExt}`,
      url,
      duration: decoded?.duration ?? clip.duration,
      audioBuffer: decoded,
    });
    setMode('photo-clip');
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const handleTopBarPick = () => {
    if (mode !== 'trim-extract') {
      setMode('trim-extract');
    }
    setVideoPickTrigger((n) => n + 1);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B0E14] dark:text-slate-100">
      <TopBar
        onPickFile={handleTopBarPick}
        actionLabel={videoInfo ? 'تغییر فایل ویدیو' : 'انتخاب فایل ویدیو'}
      />

      <main id="workspace" className="mx-auto max-w-[1400px] space-y-8 px-4 py-6 sm:px-6 lg:px-8">
        {/* Workspace Mode Toolbar (kept below header per Top Bar Contract) */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800/80">
          <div
            role="tablist"
            aria-label="ابزارهای استودیو"
            className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/75 p-1 dark:bg-[#131720]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'trim-extract'}
              onClick={() => setMode('trim-extract')}
              className={`inline-flex items-center gap-2 whitespace-nowrap rounded-md px-4 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                mode === 'trim-extract'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-[#1E2432] dark:text-amber-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Scissors className="h-4 w-4" aria-hidden="true" />
              <span>برش ویدیو و تبدیل به صوت</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={mode === 'photo-clip'}
              onClick={() => setMode('photo-clip')}
              className={`inline-flex items-center gap-2 whitespace-nowrap rounded-md px-4 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                mode === 'photo-clip'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-[#1E2432] dark:text-amber-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <ImagePlus className="h-4 w-4" aria-hidden="true" />
              <span>ساخت کلیپ از عکس و آهنگ</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <PWAInstallButton />

            <button
              type="button"
              onClick={() => setIsDark((prev) => !prev)}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-[#131720] dark:text-slate-300 dark:hover:bg-[#1C2230] cursor-pointer"
            >
              {isDark ? (
                <>
                  <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
                  <span>حالت روشن</span>
                </>
              ) : (
                <>
                  <Moon className="h-4 w-4 text-slate-600" aria-hidden="true" />
                  <span>حالت تاریک</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Active Studio Workspace */}
        {mode === 'trim-extract' ? (
          <VideoWorkspace
            videoInfo={videoInfo}
            onVideoLoaded={setVideoInfo}
            onClipExported={handleClipExported}
            isDark={isDark}
            externalPickTrigger={videoPickTrigger}
          />
        ) : (
          <PhotoClipWorkspace
            slides={photoSlides}
            onSlidesChange={setPhotoSlides}
            audioTrack={photoAudioTrack}
            onAudioTrackChange={setPhotoAudioTrack}
            onClipExported={handleClipExported}
          />
        )}

        {/* Shared Exported Clips Section */}
        <ExportsList
          clips={exportedClips}
          onDelete={handleDeleteClip}
          onClearAll={handleClearAll}
          onUseInPhotoClip={handleUseAudioInPhotoClip}
        />

        {/* Editorial Guide */}
        <StudioGuide />
      </main>

      <OfflineIndicator />
    </div>
  );
}
