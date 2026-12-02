import {Mp3Encoder} from '@breezystack/lamejs';
import type {AudioChannelMode, FadeOption, SampleRateOption} from '../types/media';

function createAudioContext(): AudioContext {
  const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
  return new AudioCtx();
}

export async function decodeAudioFromFile(file: File): Promise<AudioBuffer | null> {
  const ctx = createAudioContext();
  try {
    const arrayBuffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    return decoded;
  } catch {
    return null;
  } finally {
    try {
      await ctx.close();
    } catch {
      // Ignore context close errors
    }
  }
}

export function extractWaveformPeaks(buffer: AudioBuffer, barCount = 180): number[] {
  const channels = buffer.numberOfChannels;
  const totalSamples = buffer.length;
  if (totalSamples === 0 || channels === 0) {
    return new Array(barCount).fill(0.08);
  }

  const blockSize = Math.max(1, Math.floor(totalSamples / barCount));
  const peaks = new Array<number>(barCount).fill(0);

  const channelData: Float32Array[] = [];
  for (let c = 0; c < channels; c++) {
    channelData.push(buffer.getChannelData(c));
  }

  let globalMax = 0;
  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    const end = Math.min(totalSamples, start + blockSize);
    const step = Math.max(1, Math.floor((end - start) / 64));

    let peak = 0;
    for (let s = start; s < end; s += step) {
      let sum = 0;
      for (let c = 0; c < channels; c++) {
        sum += Math.abs(channelData[c][s]);
      }
      const avg = sum / channels;
      if (avg > peak) peak = avg;
    }
    peaks[i] = peak;
    if (peak > globalMax) globalMax = peak;
  }

  if (globalMax <= 0.0001) {
    return new Array(barCount).fill(0.08);
  }

  return peaks.map((p) => Math.max(0.06, Math.min(1, p / globalMax)));
}

export interface RenderAudioParams {
  sourceBuffer: AudioBuffer;
  startTime: number;
  endTime: number;
  channels: AudioChannelMode;
  sampleRate: SampleRateOption;
  fadeSeconds: FadeOption;
  normalize: boolean;
  gainPercent: number;
}

export async function renderTrimmedAudioBuffer(params: RenderAudioParams): Promise<AudioBuffer> {
  const {
    sourceBuffer,
    startTime,
    endTime,
    channels,
    sampleRate,
    fadeSeconds,
    normalize,
    gainPercent,
  } = params;

  const safeStart = Math.max(0, Math.min(startTime, sourceBuffer.duration));
  const safeEnd = Math.max(safeStart + 0.05, Math.min(endTime, sourceBuffer.duration));
  const duration = safeEnd - safeStart;

  const targetSampleRate = sampleRate === 'original' ? sourceBuffer.sampleRate : sampleRate;
  const targetChannels = channels === 'mono' ? 1 : Math.min(2, Math.max(1, sourceBuffer.numberOfChannels));
  const frameLength = Math.max(1, Math.ceil(duration * targetSampleRate));

  const offlineCtx = new OfflineAudioContext(targetChannels, frameLength, targetSampleRate);
  const source = offlineCtx.createBufferSource();
  source.buffer = sourceBuffer;

  const gainNode = offlineCtx.createGain();
  const baseGain = Math.max(0.1, Math.min(3, gainPercent / 100));
  const safeFade = Math.min(fadeSeconds, duration * 0.45);

  if (safeFade > 0.01) {
    gainNode.gain.setValueAtTime(0.0001, 0);
    gainNode.gain.linearRampToValueAtTime(baseGain, safeFade);
    gainNode.gain.setValueAtTime(baseGain, Math.max(safeFade, duration - safeFade));
    gainNode.gain.linearRampToValueAtTime(0.0001, duration);
  } else {
    gainNode.gain.setValueAtTime(baseGain, 0);
  }

  source.connect(gainNode);
  gainNode.connect(offlineCtx.destination);
  source.start(0, safeStart, duration);

  const rendered = await offlineCtx.startRendering();

  if (normalize) {
    normalizeAudioBuffer(rendered, 0.95);
  }

  return rendered;
}

function normalizeAudioBuffer(buffer: AudioBuffer, targetPeak = 0.95): void {
  let maxPeak = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) {
      const abs = Math.abs(data[i]);
      if (abs > maxPeak) maxPeak = abs;
    }
  }
  if (maxPeak > 0.0001) {
    const multiplier = targetPeak / maxPeak;
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.max(-1, Math.min(1, data[i] * multiplier));
      }
    }
  }
}

export function encodeWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numFrames * blockAlign;

  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // 16-bit
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      const intSample = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      view.setInt16(offset, intSample, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], {type: 'audio/wav'});
}

function writeString(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

function floatToInt16(floatData: Float32Array): Int16Array {
  const out = new Int16Array(floatData.length);
  for (let i = 0; i < floatData.length; i++) {
    const s = Math.max(-1, Math.min(1, floatData[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

export async function encodeMp3Blob(
  buffer: AudioBuffer,
  kbps: number,
  onProgress?: (progress: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  const numChannels = Math.min(2, Math.max(1, buffer.numberOfChannels));
  const sampleRate = buffer.sampleRate;
  const encoder = new Mp3Encoder(numChannels, sampleRate, kbps);

  const left = floatToInt16(buffer.getChannelData(0));
  const right = numChannels > 1 ? floatToInt16(buffer.getChannelData(1)) : undefined;

  const chunkSize = 1152 * 40;
  const mp3Parts: BlobPart[] = [];
  const total = left.length;

  for (let i = 0; i < total; i += chunkSize) {
    if (signal?.aborted) {
      throw new DOMException('Cancelled', 'AbortError');
    }

    const leftChunk = left.subarray(i, i + chunkSize);
    const rightChunk = right ? right.subarray(i, i + chunkSize) : undefined;
    const encoded = encoder.encodeBuffer(leftChunk, rightChunk);
    if (encoded.length > 0) {
      mp3Parts.push(new Uint8Array(encoded));
    }

    if (onProgress) {
      onProgress(Math.min(95, Math.round(((i + chunkSize) / total) * 95)));
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    mp3Parts.push(new Uint8Array(flushed));
  }
  onProgress?.(100);

  return new Blob(mp3Parts, {type: 'audio/mp3'});
}

/**
 * Fallback real-time capture if decodeAudioData cannot directly decode an exotic video audio codec.
 */
export async function captureTrimmedAudioFallback(
  videoUrl: string,
  startTime: number,
  endTime: number,
  gainPercent: number,
  onProgress: (progress: number) => void,
  signal?: AbortSignal,
): Promise<{blob: Blob; mimeType: string}> {
  const video = document.createElement('video');
  video.src = videoUrl;
  video.crossOrigin = 'anonymous';
  video.playsInline = true;
  video.preload = 'auto';

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error('خطا در بارگذاری ویدیو برای استخراج صدا'));
  });

  const ctx = createAudioContext();
  const source = ctx.createMediaElementSource(video);
  const gainNode = ctx.createGain();
  gainNode.gain.value = Math.max(0.1, Math.min(3, gainPercent / 100));
  const dest = ctx.createMediaStreamDestination();
  source.connect(gainNode);
  gainNode.connect(dest);

  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
  const mimeType = candidates.find((type) => MediaRecorder.isTypeSupported(type)) || '';
  const recorder = mimeType ? new MediaRecorder(dest.stream, {mimeType}) : new MediaRecorder(dest.stream);
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  video.currentTime = startTime;
  await new Promise<void>((resolve) => {
    video.onseeked = () => resolve();
  });

  const duration = Math.max(0.1, endTime - startTime);

  return new Promise<{blob: Blob; mimeType: string}>((resolve, reject) => {
    let rafId = 0;

    const cleanup = () => {
      cancelAnimationFrame(rafId);
      video.pause();
      video.src = '';
      ctx.close().catch(() => undefined);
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
      const outMime = recorder.mimeType || mimeType || 'audio/webm';
      cleanup();
      onProgress(100);
      resolve({blob: new Blob(chunks, {type: outMime}), mimeType: outMime});
    };

    recorder.onerror = () => {
      signal?.removeEventListener('abort', onAbort);
      cleanup();
      reject(new Error('خطا در ضبط جریان صوتی ویدیو'));
    };

    recorder.start(100);
    video.play().catch((err) => {
      cleanup();
      reject(err);
    });

    const tick = () => {
      if (signal?.aborted) return;
      const elapsed = Math.max(0, video.currentTime - startTime);
      onProgress(Math.min(99, Math.round((elapsed / duration) * 100)));
      if (video.currentTime >= endTime || video.ended) {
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
