export interface TrimVideoOptions {
  fadeSeconds: number;
  gainPercent: number;
}

export async function exportTrimmedVideoClip(
  videoUrl: string,
  startTime: number,
  endTime: number,
  options: TrimVideoOptions,
  onProgress: (progress: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  const video = document.createElement('video');
  video.src = videoUrl;
  video.crossOrigin = 'anonymous';
  video.playsInline = true;
  video.preload = 'auto';

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error('امکان خواندن فایل تصویری وجود ندارد.'));
  });

  const maxWidth = 1280;
  const srcWidth = video.videoWidth || 1280;
  const srcHeight = video.videoHeight || 720;
  const scale = srcWidth > maxWidth ? maxWidth / srcWidth : 1;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(2, Math.round(srcWidth * scale));
  canvas.height = Math.max(2, Math.round(srcHeight * scale));
  const ctx2d = canvas.getContext('2d');
  if (!ctx2d) {
    throw new Error('عدم پشتیبانی مرورگر از پردازش گرافیکی Canvas');
  }

  const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const source = audioCtx.createMediaElementSource(video);
  const gainNode = audioCtx.createGain();
  const dest = audioCtx.createMediaStreamDestination();

  const duration = Math.max(0.1, endTime - startTime);
  const baseGain = Math.max(0.1, Math.min(3, options.gainPercent / 100));
  const safeFade = Math.min(options.fadeSeconds, duration * 0.45);

  gainNode.gain.value = baseGain;
  source.connect(gainNode);
  gainNode.connect(dest);

  const canvasStream = canvas.captureStream(30);
  const combinedTracks: MediaStreamTrack[] = [
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ];
  const combinedStream = new MediaStream(combinedTracks);

  const mimeCandidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  const mimeType = mimeCandidates.find((type) => MediaRecorder.isTypeSupported(type)) || 'video/webm';
  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: 2_500_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  video.currentTime = startTime;
  await new Promise<void>((resolve) => {
    video.onseeked = () => resolve();
  });

  ctx2d.drawImage(video, 0, 0, canvas.width, canvas.height);

  return new Promise<Blob>((resolve, reject) => {
    let rafId = 0;

    const cleanup = () => {
      cancelAnimationFrame(rafId);
      video.pause();
      video.src = '';
      combinedTracks.forEach((track) => track.stop());
      audioCtx.close().catch(() => undefined);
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
      reject(new Error('خطا در ذخیره فایل ویدیوی برش‌خورده'));
    };

    if (safeFade > 0.01) {
      const now = audioCtx.currentTime;
      gainNode.gain.setValueAtTime(0.0001, now);
      gainNode.gain.linearRampToValueAtTime(baseGain, now + safeFade);
      gainNode.gain.setValueAtTime(baseGain, now + Math.max(safeFade, duration - safeFade));
      gainNode.gain.linearRampToValueAtTime(0.0001, now + duration);
    }

    recorder.start(100);
    video.play().catch((err) => {
      cleanup();
      reject(err);
    });

    const renderFrame = () => {
      if (signal?.aborted) return;

      ctx2d.drawImage(video, 0, 0, canvas.width, canvas.height);
      const elapsed = Math.max(0, video.currentTime - startTime);
      onProgress(Math.min(99, Math.round((elapsed / duration) * 100)));

      if (video.currentTime >= endTime || video.ended) {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
        return;
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
  });
}
