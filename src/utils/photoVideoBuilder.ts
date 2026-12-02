import type {
  AspectRatioPreset,
  ImageFitMode,
  PhotoClipAudioTrack,
  PhotoClipOptions,
  PhotoSlideItem,
  SlideTransition,
} from '../types/media';

export function getDimensionsForAspect(ratio: AspectRatioPreset): {width: number; height: number} {
  if (ratio === '9:16') return {width: 720, height: 1280};
  if (ratio === '1:1') return {width: 1080, height: 1080};
  return {width: 1280, height: 720};
}

export function computeSlideDuration(
  slideCount: number,
  options: PhotoClipOptions,
  audioTrack: PhotoClipAudioTrack | null,
): number {
  if (slideCount <= 0) return 0;
  if (options.syncToAudio && audioTrack && audioTrack.duration > 0) {
    const usableAudio = Math.max(1, audioTrack.duration - options.audioStartOffset);
    return Math.max(1, usableAudio / slideCount);
  }
  return Math.max(1, options.secondsPerSlide);
}

export function drawSlideImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  canvasW: number,
  canvasH: number,
  fitMode: ImageFitMode,
  zoomScale = 1,
  offsetX = 0,
  alpha = 1,
): void {
  if (!img.complete || img.naturalWidth === 0 || img.naturalHeight === 0) return;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.beginPath();
  ctx.rect(offsetX, 0, canvasW, canvasH);
  ctx.clip();

  const imgRatio = img.naturalWidth / img.naturalHeight;
  const canvasRatio = canvasW / canvasH;

  if (fitMode === 'contain-blur') {
    // Soft blurred background cover layer
    let bgW = canvasW;
    let bgH = canvasH;
    if (imgRatio > canvasRatio) {
      bgH = canvasH * 1.08;
      bgW = bgH * imgRatio;
    } else {
      bgW = canvasW * 1.08;
      bgH = bgW / imgRatio;
    }
    const bgX = offsetX + (canvasW - bgW) / 2;
    const bgY = (canvasH - bgH) / 2;
    ctx.save();
    ctx.filter = 'blur(26px) brightness(0.45)';
    ctx.drawImage(img, bgX, bgY, bgW, bgH);
    ctx.restore();

    // Foreground sharp contain image with optional zoom
    let fgW = canvasW;
    let fgH = canvasH;
    if (imgRatio > canvasRatio) {
      fgW = canvasW * zoomScale;
      fgH = fgW / imgRatio;
    } else {
      fgH = canvasH * zoomScale;
      fgW = fgH * imgRatio;
    }
    const fgX = offsetX + (canvasW - fgW) / 2;
    const fgY = (canvasH - fgH) / 2;
    ctx.drawImage(img, fgX, fgY, fgW, fgH);
  } else {
    // Cover mode
    let drawW = canvasW;
    let drawH = canvasH;
    if (imgRatio > canvasRatio) {
      drawH = canvasH * zoomScale;
      drawW = drawH * imgRatio;
    } else {
      drawW = canvasW * zoomScale;
      drawH = drawW / imgRatio;
    }
    const drawX = offsetX + (canvasW - drawW) / 2;
    const drawY = (canvasH - drawH) / 2;
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
  }

  ctx.restore();
}

export function renderSlideshowFrame(
  ctx: CanvasRenderingContext2D,
  slides: PhotoSlideItem[],
  elapsedSec: number,
  perSlideSec: number,
  transition: SlideTransition,
  fitMode: ImageFitMode,
  overlayText: string,
  canvasW: number,
  canvasH: number,
): void {
  ctx.fillStyle = '#0B0E14';
  ctx.fillRect(0, 0, canvasW, canvasH);

  if (slides.length === 0) return;

  const totalDuration = slides.length * perSlideSec;
  const clampedTime = Math.max(0, Math.min(elapsedSec, totalDuration - 0.0001));
  const currentIndex = Math.min(slides.length - 1, Math.floor(clampedTime / perSlideSec));
  const timeInSlide = clampedTime - currentIndex * perSlideSec;
  const slideProgress = Math.max(0, Math.min(1, timeInSlide / perSlideSec));

  const transDuration = Math.min(0.75, perSlideSec * 0.3);
  const nextIndex = currentIndex + 1 < slides.length ? currentIndex + 1 : -1;

  const currentSlide = slides[currentIndex];
  const zoomFactor = transition === 'ken-burns' ? 1 + slideProgress * 0.09 : 1;

  if (
    nextIndex !== -1 &&
    transition !== 'cut' &&
    timeInSlide >= perSlideSec - transDuration
  ) {
    const transProgress = (timeInSlide - (perSlideSec - transDuration)) / transDuration;
    const eased = transProgress * transProgress * (3 - 2 * transProgress);

    if (transition === 'slide') {
      const shift = eased * canvasW;
      drawSlideImage(ctx, currentSlide.imageElement, canvasW, canvasH, fitMode, 1, -shift, 1);
      drawSlideImage(
        ctx,
        slides[nextIndex].imageElement,
        canvasW,
        canvasH,
        fitMode,
        1,
        canvasW - shift,
        1,
      );
    } else {
      // Crossfade or Ken Burns crossfade
      drawSlideImage(
        ctx,
        currentSlide.imageElement,
        canvasW,
        canvasH,
        fitMode,
        zoomFactor,
        0,
        1 - eased,
      );
      drawSlideImage(
        ctx,
        slides[nextIndex].imageElement,
        canvasW,
        canvasH,
        fitMode,
        1,
        0,
        eased,
      );
    }
  } else {
    drawSlideImage(
      ctx,
      currentSlide.imageElement,
      canvasW,
      canvasH,
      fitMode,
      zoomFactor,
      0,
      1,
    );
  }

  // Optional bottom title overlay with contrast scrim
  const trimmedOverlay = overlayText.trim();
  if (trimmedOverlay) {
    const scrimH = Math.round(canvasH * 0.24);
    const grad = ctx.createLinearGradient(0, canvasH - scrimH, 0, canvasH);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.78)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, canvasH - scrimH, canvasW, scrimH);

    const fontSize = Math.max(24, Math.round(Math.min(canvasW, canvasH) * 0.044));
    ctx.font = `600 ${fontSize}px Vazirmatn, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(trimmedOverlay, canvasW / 2, canvasH - Math.round(canvasH * 0.055), canvasW * 0.86);
  }
}

export async function exportPhotoSlideshowVideo(
  slides: PhotoSlideItem[],
  audioTrack: PhotoClipAudioTrack | null,
  options: PhotoClipOptions,
  onProgress: (pct: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  if (slides.length === 0) {
    throw new Error('حداقل یک عکس برای ساخت کلیپ اضافه کنید.');
  }

  const {width, height} = getDimensionsForAspect(options.aspectRatio);
  const perSlideSec = computeSlideDuration(slides.length, options, audioTrack);
  const totalDuration = slides.length * perSlideSec;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx2d = canvas.getContext('2d');
  if (!ctx2d) {
    throw new Error('عدم پشتیبانی مرورگر از Canvas برای رندر ویدیو');
  }

  // Draw initial frame before starting recorder
  renderSlideshowFrame(
    ctx2d,
    slides,
    0,
    perSlideSec,
    options.transition,
    options.fitMode,
    options.overlayText,
    width,
    height,
  );

  const canvasStream = canvas.captureStream(30);
  const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

  let audioCtx: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;

  if (audioTrack?.audioBuffer) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
    audioCtx = new AudioCtx();
    const dest = audioCtx.createMediaStreamDestination();
    audioSource = audioCtx.createBufferSource();
    audioSource.buffer = audioTrack.audioBuffer;
    audioSource.loop = true;

    const gainNode = audioCtx.createGain();
    const baseGain = Math.max(0.1, Math.min(2.5, options.audioGainPercent / 100));
    const startAt = audioCtx.currentTime;

    if (options.fadeAudio) {
      const fadeDur = Math.min(1.5, totalDuration * 0.25);
      gainNode.gain.setValueAtTime(0.001, startAt);
      gainNode.gain.linearRampToValueAtTime(baseGain, startAt + fadeDur);
      gainNode.gain.setValueAtTime(baseGain, startAt + Math.max(fadeDur, totalDuration - fadeDur));
      gainNode.gain.linearRampToValueAtTime(0.001, startAt + totalDuration);
    } else {
      gainNode.gain.setValueAtTime(baseGain, startAt);
    }

    audioSource.connect(gainNode);
    gainNode.connect(dest);

    const safeOffset = Math.max(
      0,
      Math.min(options.audioStartOffset, Math.max(0, audioTrack.audioBuffer.duration - 0.1)),
    );
    audioSource.start(startAt, safeOffset);
    tracks.push(...dest.stream.getAudioTracks());
  }

  const stream = new MediaStream(tracks);
  const mimeCandidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 3_000_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  return new Promise<Blob>((resolve, reject) => {
    let rafId = 0;
    const startMs = performance.now();

    const cleanup = () => {
      cancelAnimationFrame(rafId);
      try {
        audioSource?.stop();
      } catch {
        // Ignore stop errors
      }
      tracks.forEach((tr) => tr.stop());
      audioCtx?.close().catch(() => undefined);
    };

    const onAbort = () => {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      cleanup();
      reject(new DOMException('Cancelled', 'AbortError'));
    };

    signal?.addEventListener('abort', onAbort, {once: true});

    recorder.onstop = () => {
      signal?.removeEventListener('abort', onAbort);
      cleanup();
      onProgress(100);
      resolve(new Blob(chunks, {type: mimeType}));
    };

    recorder.onerror = () => {
      signal?.removeEventListener('abort', onAbort);
      cleanup();
      reject(new Error('خطا در تولید فایل ویدیویی'));
    };

    recorder.start(100);

    const tick = () => {
      if (signal?.aborted) return;

      const elapsedSec = (performance.now() - startMs) / 1000;
      renderSlideshowFrame(
        ctx2d,
        slides,
        elapsedSec,
        perSlideSec,
        options.transition,
        options.fitMode,
        options.overlayText,
        width,
        height,
      );

      onProgress(Math.min(99, Math.round((elapsedSec / totalDuration) * 100)));

      if (elapsedSec >= totalDuration) {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  });
}

export async function loadPhotoFile(file: File): Promise<PhotoSlideItem> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error(`خطا در خواندن تصویر ${file.name}`));
  });
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    file,
    url,
    name: file.name,
    width: img.naturalWidth,
    height: img.naturalHeight,
    imageElement: img,
  };
}

export async function generateSamplePhotoFiles(): Promise<File[]> {
  const scenes = [
    {
      name: 'scene-dawn.png',
      bg1: '#0F172A',
      bg2: '#B45309',
      accent: '#F59E0B',
      label: 'فریم ۰۱ · طلوع استودیو',
    },
    {
      name: 'scene-midday.png',
      bg1: '#1E293B',
      bg2: '#0F766E',
      accent: '#34D399',
      label: 'فریم ۰۲ · موج و ریتم',
    },
    {
      name: 'scene-dusk.png',
      bg1: '#111827',
      bg2: '#9F1239',
      accent: '#FB7185',
      label: 'فریم ۰۳ · نمای پایانی',
    },
  ];

  const files: File[] = [];
  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i];
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, 1280, 720);
    grad.addColorStop(0, s.bg1);
    grad.addColorStop(1, s.bg2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1280, 720);

    // Architectural concentric arcs
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 2;
    for (let r = 120; r <= 420; r += 75) {
      ctx.beginPath();
      ctx.arc(640 + (i - 1) * 140, 340, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Accent focal disc
    ctx.fillStyle = s.accent;
    ctx.beginPath();
    ctx.arc(640 + (i - 1) * 140, 340, 48, 0, Math.PI * 2);
    ctx.fill();

    // Clean editorial caption
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '600 28px Vazirmatn, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(s.label, 640, 620);

    const blob = await new Promise<Blob>((resolve) => {
      canvas.toBlob((b) => resolve(b!), 'image/png');
    });
    files.push(new File([blob], s.name, {type: 'image/png'}));
  }

  return files;
}

export async function generateSampleMusicBuffer(): Promise<{
  buffer: AudioBuffer;
  blob: Blob;
  name: string;
}> {
  const duration = 9;
  const sampleRate = 44100;
  const offline = new OfflineAudioContext(2, duration * sampleRate, sampleRate);

  const chords = [
    [261.63, 329.63, 392.0, 493.88], // Cmaj7
    [220.0, 261.63, 329.63, 392.0], // Am7
    [174.61, 220.0, 261.63, 349.23], // Fmaj7
    [196.0, 246.94, 293.66, 392.0], // G6
  ];

  chords.forEach((freqs, idx) => {
    const start = idx * 2.25;
    const end = start + 2.2;
    freqs.forEach((f, nIdx) => {
      const osc = offline.createOscillator();
      const gain = offline.createGain();
      osc.type = nIdx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(nIdx === 0 ? 0.16 : 0.08, start + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(gain);
      gain.connect(offline.destination);
      osc.start(start);
      osc.stop(end + 0.02);
    });
  });

  const buffer = await offline.startRendering();
  // Encode quick WAV so we also have a playable URL
  const numFrames = buffer.length;
  const wavBuffer = new ArrayBuffer(44 + numFrames * 4);
  const view = new DataView(wavBuffer);
  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numFrames * 4, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numFrames * 4, true);

  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.getChannelData(1);
  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    const s0 = Math.max(-1, Math.min(1, ch0[i]));
    const s1 = Math.max(-1, Math.min(1, ch1[i]));
    view.setInt16(offset, s0 < 0 ? s0 * 0x8000 : s0 * 0x7fff, true);
    view.setInt16(offset + 2, s1 < 0 ? s1 * 0x8000 : s1 * 0x7fff, true);
    offset += 4;
  }

  return {
    buffer,
    blob: new Blob([wavBuffer], {type: 'audio/wav'}),
    name: 'ambient-studio-sample.wav',
  };
}
