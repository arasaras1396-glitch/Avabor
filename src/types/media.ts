export type OutputFormat = 'mp3' | 'wav' | 'webm-video';

export type AudioChannelMode = 'stereo' | 'mono';

export type SampleRateOption = 'original' | 48000 | 44100 | 22050;

export type BitrateOption = 128 | 192 | 320;

export type FadeOption = 0 | 0.5 | 1 | 2;

export interface AudioExportOptions {
  format: OutputFormat;
  bitrateKbps: BitrateOption;
  sampleRate: SampleRateOption;
  channels: AudioChannelMode;
  fadeSeconds: FadeOption;
  normalize: boolean;
  gainPercent: number;
  clipName: string;
}

export interface ExportedClip {
  id: string;
  title: string;
  format: OutputFormat;
  mediaKind: 'audio' | 'video';
  url: string;
  blob: Blob;
  sizeBytes: number;
  duration: number;
  startTime: number;
  endTime: number;
  sampleRate?: number;
  channels?: number;
  bitrateKbps?: number;
  createdAt: number;
}

export interface VideoFileInfo {
  file: File;
  url: string;
  name: string;
  sizeBytes: number;
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
  audioBuffer: AudioBuffer | null;
  waveformPeaks: number[];
  decodeFallbackUsed: boolean;
}

export type StudioMode = 'trim-extract' | 'photo-clip';

export type SlideTransition = 'crossfade' | 'ken-burns' | 'slide' | 'cut';

export type AspectRatioPreset = '16:9' | '9:16' | '1:1';

export type ImageFitMode = 'contain-blur' | 'cover';

export interface PhotoSlideItem {
  id: string;
  file: File;
  url: string;
  name: string;
  width: number;
  height: number;
  imageElement: HTMLImageElement;
}

export interface PhotoClipAudioTrack {
  name: string;
  url: string;
  duration: number;
  audioBuffer: AudioBuffer | null;
}

export interface PhotoClipOptions {
  aspectRatio: AspectRatioPreset;
  secondsPerSlide: number;
  syncToAudio: boolean;
  transition: SlideTransition;
  fitMode: ImageFitMode;
  audioStartOffset: number;
  audioGainPercent: number;
  fadeAudio: boolean;
  overlayText: string;
  clipName: string;
}

