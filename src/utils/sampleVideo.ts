export async function generateSampleStudioVideo(onProgress?: (pct: number) => void): Promise<File> {
  const durationSec = 8;
  const width = 960;
  const height = 540;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('عدم پشتیبانی مرورگر از Canvas');
  }

  const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const dest = audioCtx.createMediaStreamDestination();
  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 64;

  const masterGain = audioCtx.createGain();
  masterGain.gain.value = 0.4;
  masterGain.connect(analyser);
  analyser.connect(dest);

  // Schedule a pleasant 8-second harmonic synth progression
  const notes = [
    {time: 0.0, freqs: [220, 277.18, 329.63, 440]}, // A minor/major blend
    {time: 2.0, freqs: [196, 246.94, 293.66, 392]}, // G
    {time: 4.0, freqs: [174.61, 220, 261.63, 349.23]}, // F
    {time: 6.0, freqs: [164.81, 207.65, 246.94, 329.63]}, // E
  ];

  const baseTime = audioCtx.currentTime + 0.05;
  notes.forEach(({time, freqs}) => {
    freqs.forEach((freq, idx) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, baseTime + time);

      const start = baseTime + time;
      const end = start + 1.92;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(idx === 0 ? 0.28 : 0.14, start + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, end);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(start);
      osc.stop(end + 0.02);
    });
  });

  // Gentle rhythmic pulse every 0.5s
  for (let t = 0; t < durationSec; t += 0.5) {
    const pulseOsc = audioCtx.createOscillator();
    const pulseGain = audioCtx.createGain();
    pulseOsc.type = 'sine';
    pulseOsc.frequency.setValueAtTime(t % 2 === 0 ? 110 : 165, baseTime + t);
    pulseOsc.frequency.exponentialRampToValueAtTime(55, baseTime + t + 0.12);

    pulseGain.gain.setValueAtTime(0.24, baseTime + t);
    pulseGain.gain.exponentialRampToValueAtTime(0.001, baseTime + t + 0.15);

    pulseOsc.connect(pulseGain);
    pulseGain.connect(masterGain);
    pulseOsc.start(baseTime + t);
    pulseOsc.stop(baseTime + t + 0.16);
  }

  const canvasStream = canvas.captureStream(30);
  const stream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const mimeCandidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
  const recorder = new MediaRecorder(stream, {mimeType, videoBitsPerSecond: 1_800_000});
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const freqData = new Uint8Array(analyser.frequencyBinCount);
  const startMs = performance.now();

  return new Promise<File>((resolve, reject) => {
    let rafId = 0;

    recorder.onstop = () => {
      cancelAnimationFrame(rafId);
      stream.getTracks().forEach((tr) => tr.stop());
      audioCtx.close().catch(() => undefined);
      onProgress?.(100);
      const blob = new Blob(chunks, {type: mimeType});
      resolve(new File([blob], 'sample-studio-clip.webm', {type: mimeType}));
    };

    recorder.onerror = () => {
      cancelAnimationFrame(rafId);
      audioCtx.close().catch(() => undefined);
      reject(new Error('خطا در ساخت ویدیوی نمونه'));
    };

    recorder.start(100);

    const draw = () => {
      const elapsedSec = (performance.now() - startMs) / 1000;
      const progress = Math.min(1, elapsedSec / durationSec);
      onProgress?.(Math.round(progress * 96));

      analyser.getByteFrequencyData(freqData);

      // Studio slate backdrop
      ctx.fillStyle = '#0F141C';
      ctx.fillRect(0, 0, width, height);

      // Subtle architectural grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      for (let x = 0; x < width; x += 60) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = 0; y < height; y += 60) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // Dynamic center ring
      const energy = freqData.reduce((acc, v) => acc + v, 0) / (freqData.length * 255);
      const radius = 92 + energy * 48;

      ctx.beginPath();
      ctx.arc(width / 2, height / 2 - 20, radius, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(width / 2, height / 2 - 20, radius * 0.65, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Spectrum bars
      const barCount = 28;
      const barWidth = 10;
      const gap = 8;
      const totalBarW = barCount * barWidth + (barCount - 1) * gap;
      const startX = (width - totalBarW) / 2;

      for (let i = 0; i < barCount; i++) {
        const val = freqData[i % freqData.length] / 255;
        const barH = 12 + val * 110;
        const x = startX + i * (barWidth + gap);
        const y = height - 95 - barH;
        ctx.fillStyle = i % 4 === 0 ? '#F59E0B' : 'rgba(226, 232, 240, 0.72)';
        ctx.fillRect(x, y, barWidth, barH);
      }

      // Crisp timecode label
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '600 22px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`00:0${Math.min(7, Math.floor(elapsedSec))}.${String(Math.floor((elapsedSec % 1) * 100)).padStart(2, '0')} / 00:08.00`, width / 2, 68);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 15px sans-serif';
      ctx.fillText('SAMPLE STUDIO CLIP · A-G-F-E SYNTH PROGRESSION', width / 2, 100);

      if (elapsedSec >= durationSec) {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
        return;
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
  });
}
