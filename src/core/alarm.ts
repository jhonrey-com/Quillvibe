import { loadCustomAlarmAudio, readSystemAlarmSoundDataUrl } from './bridge';
import type { AlarmRingtoneId, BuiltinAlarmRingtoneId } from './types';

export type AlarmRingtoneCategory = 'Acoustic Instruments' | 'Bells & Sanctuary' | 'Classic Clocks';

export interface AlarmRingtoneSpec {
  id: Exclude<BuiltinAlarmRingtoneId, 'custom-device-audio'>;
  label: string;
  category: AlarmRingtoneCategory;
  description: string;
  loopIntervalMs: number;
}

export const ALARM_RINGTONES: readonly AlarmRingtoneSpec[] = [
  {
    id: 'warm-chime',
    label: 'Studio Vibraphone',
    category: 'Acoustic Instruments',
    description: 'Motorized aluminum bars with soft felt mallet onset and 4.5Hz stereo shimmer.',
    loopIntervalMs: 4600,
  },
  {
    id: 'wood-marimba',
    label: 'Rosewood Marimba',
    category: 'Acoustic Instruments',
    description: 'Four-bar rosewood resonator sequence using tuned quadratic harmonic partials.',
    loopIntervalMs: 4200,
  },
  {
    id: 'rhodes-dawn',
    label: 'Vintage Tine Piano',
    category: 'Acoustic Instruments',
    description: 'Warm electric tine chord with subtle pickup bloom and gentle tremolo pan.',
    loopIntervalMs: 4800,
  },
  {
    id: 'kalimba-sun',
    label: 'Mahogany Kalimba',
    category: 'Acoustic Instruments',
    description: 'Plucked spring-steel thumb tines with sparkling inharmonic attack overtones.',
    loopIntervalMs: 4200,
  },
  {
    id: 'acoustic-arp',
    label: 'Concert Nylon Harp',
    category: 'Acoustic Instruments',
    description: 'Warm ascending plucked harp chord resonating in a wooden studio hall.',
    loopIntervalMs: 4600,
  },
  {
    id: 'grand-piano',
    label: 'Felt Upright Piano',
    category: 'Acoustic Instruments',
    description: 'Intimate muted felt-hammer triad with natural string-board decay.',
    loopIntervalMs: 4800,
  },
  {
    id: 'celesta-musicbox',
    label: 'Mechanical Music Box',
    category: 'Acoustic Instruments',
    description: 'Plucked tempered-steel comb melody with crisp bell overtones.',
    loopIntervalMs: 4400,
  },
  {
    id: 'brass-bell',
    label: 'Desk Brass Bell',
    category: 'Bells & Sanctuary',
    description: 'Weighted bronze desk bell double strike with minor-tierce metallic partials.',
    loopIntervalMs: 4600,
  },
  {
    id: 'harbor-gong',
    label: 'Tibetan Singing Bowl',
    category: 'Bells & Sanctuary',
    description: 'Cast bronze bowl with paired interference beating and long harmonic sustain.',
    loopIntervalMs: 5200,
  },
  {
    id: 'radial-chime',
    label: 'Radial Crystal Chime',
    category: 'Bells & Sanctuary',
    description: 'High-clarity quartz tube chime with airy metallic upper partials.',
    loopIntervalMs: 4800,
  },
  {
    id: 'westminster-bells',
    label: 'Westminster Carillon',
    category: 'Bells & Sanctuary',
    description: 'Traditional four-bell architectural quarter cadence.',
    loopIntervalMs: 4800,
  },
  {
    id: 'zen-windchime',
    label: 'Kyoto Brass Furin',
    category: 'Bells & Sanctuary',
    description: 'Breezy clustered brass bell chimes with natural staggered onset.',
    loopIntervalMs: 4600,
  },
  {
    id: 'braun-quartz',
    label: 'Braun Quartz Four-Pulse',
    category: 'Classic Clocks',
    description: 'Crisp four-pulse quartz piezo alert at 2730Hz modeled on classic Dieter Rams clocks.',
    loopIntervalMs: 3600,
  },
  {
    id: 'chrono-watch',
    label: 'Chronograph Double-Pip',
    category: 'Classic Clocks',
    description: 'Clean twin wrist-chronograph alarm signal with soft speaker roll-off.',
    loopIntervalMs: 3400,
  },
];

export interface AlarmSnapshot {
  armed: boolean;
  ringing: boolean;
  mode: 'clock' | 'countdown';
  label: string;
  targetTimestamp: number | null;
  remainingSeconds: number;
  ringtone: AlarmRingtoneId;
}

interface ModalPartial {
  ratio: number;
  gain: number;
  dampingExp: number;
  beatHz?: number;
}

interface AcousticNoteSpec {
  freq: number;
  delay: number;
  duration: number;
  gain: number;
  pan?: number;
  malletHardness: number; // 0 = felt/warm, 1 = bright brass/crystal
  malletLevel: number;
  partials: readonly ModalPartial[];
  lfoHz?: number;
  lfoDepth?: number;
  wave?: OscillatorType;
}

const MODAL_MODELS = {
  vibraphone: [
    { ratio: 1.0, gain: 0.78, dampingExp: 0.55 },
    { ratio: 4.0, gain: 0.24, dampingExp: 0.9 },
    { ratio: 9.2, gain: 0.06, dampingExp: 1.45 },
  ],
  marimba: [
    { ratio: 1.0, gain: 0.85, dampingExp: 0.5 },
    { ratio: 4.02, gain: 0.32, dampingExp: 1.15 },
    { ratio: 10.1, gain: 0.09, dampingExp: 1.65 },
  ],
  rhodes: [
    { ratio: 1.0, gain: 0.78, dampingExp: 0.5, beatHz: 0.6 },
    { ratio: 2.0, gain: 0.22, dampingExp: 0.8 },
    { ratio: 3.02, gain: 0.14, dampingExp: 1.3 },
    { ratio: 7.0, gain: 0.04, dampingExp: 1.85 },
  ],
  kalimba: [
    { ratio: 1.0, gain: 0.8, dampingExp: 0.55 },
    { ratio: 2.76, gain: 0.42, dampingExp: 1.05 },
    { ratio: 5.4, gain: 0.18, dampingExp: 1.45 },
    { ratio: 8.93, gain: 0.06, dampingExp: 1.8 },
  ],
  harp: [
    { ratio: 1.0, gain: 0.74, dampingExp: 0.55 },
    { ratio: 2.0, gain: 0.38, dampingExp: 0.78 },
    { ratio: 3.0, gain: 0.22, dampingExp: 1.02 },
    { ratio: 4.0, gain: 0.11, dampingExp: 1.35 },
    { ratio: 5.0, gain: 0.05, dampingExp: 1.7 },
  ],
  feltPiano: [
    { ratio: 1.0, gain: 0.82, dampingExp: 0.52, beatHz: 0.35 },
    { ratio: 2.001, gain: 0.32, dampingExp: 0.88 },
    { ratio: 3.003, gain: 0.14, dampingExp: 1.28 },
    { ratio: 4.006, gain: 0.05, dampingExp: 1.75 },
  ],
  musicBox: [
    { ratio: 1.0, gain: 0.78, dampingExp: 0.65 },
    { ratio: 2.0, gain: 0.34, dampingExp: 1.1 },
    { ratio: 5.2, gain: 0.18, dampingExp: 1.55 },
    { ratio: 9.8, gain: 0.08, dampingExp: 1.9 },
  ],
  brassBell: [
    { ratio: 1.0, gain: 0.75, dampingExp: 0.55, beatHz: 1.1 },
    { ratio: 1.19, gain: 0.48, dampingExp: 0.72 },
    { ratio: 1.56, gain: 0.36, dampingExp: 0.88 },
    { ratio: 2.38, gain: 0.26, dampingExp: 1.1 },
    { ratio: 2.88, gain: 0.16, dampingExp: 1.32 },
    { ratio: 4.23, gain: 0.08, dampingExp: 1.65 },
  ],
  singingBowl: [
    { ratio: 1.0, gain: 0.8, dampingExp: 0.45, beatHz: 0.9 },
    { ratio: 2.78, gain: 0.44, dampingExp: 0.7, beatHz: 1.6 },
    { ratio: 5.2, gain: 0.22, dampingExp: 1.0 },
    { ratio: 8.15, gain: 0.1, dampingExp: 1.35 },
  ],
  crystalChime: [
    { ratio: 1.0, gain: 0.74, dampingExp: 0.55 },
    { ratio: 2.76, gain: 0.55, dampingExp: 0.8 },
    { ratio: 5.4, gain: 0.32, dampingExp: 1.1 },
    { ratio: 8.93, gain: 0.14, dampingExp: 1.45 },
    { ratio: 13.34, gain: 0.06, dampingExp: 1.8 },
  ],
  quartz: [
    { ratio: 1.0, gain: 0.85, dampingExp: 0.2 },
    { ratio: 2.0, gain: 0.16, dampingExp: 0.3 },
    { ratio: 3.0, gain: 0.12, dampingExp: 0.35 },
  ],
} as const;

const ACOUSTIC_PATTERNS: Record<Exclude<BuiltinAlarmRingtoneId, 'custom-device-audio'>, AcousticNoteSpec[]> = {
  'warm-chime': [
    { freq: 523.25, delay: 0.0, duration: 1.4, gain: 0.32, pan: -0.22, malletHardness: 0.22, malletLevel: 0.16, partials: MODAL_MODELS.vibraphone, lfoHz: 4.5, lfoDepth: 0.14 },
    { freq: 659.25, delay: 0.22, duration: 1.4, gain: 0.3, pan: 0.18, malletHardness: 0.24, malletLevel: 0.15, partials: MODAL_MODELS.vibraphone, lfoHz: 4.5, lfoDepth: 0.14 },
    { freq: 783.99, delay: 0.44, duration: 1.6, gain: 0.31, pan: -0.1, malletHardness: 0.25, malletLevel: 0.15, partials: MODAL_MODELS.vibraphone, lfoHz: 4.5, lfoDepth: 0.15 },
    { freq: 1046.5, delay: 0.68, duration: 2.1, gain: 0.26, pan: 0.12, malletHardness: 0.28, malletLevel: 0.14, partials: MODAL_MODELS.vibraphone, lfoHz: 4.2, lfoDepth: 0.16 },
  ],
  'wood-marimba': [
    { freq: 392.0, delay: 0.0, duration: 0.65, gain: 0.36, pan: -0.3, malletHardness: 0.35, malletLevel: 0.22, partials: MODAL_MODELS.marimba },
    { freq: 493.88, delay: 0.16, duration: 0.65, gain: 0.34, pan: -0.1, malletHardness: 0.35, malletLevel: 0.21, partials: MODAL_MODELS.marimba },
    { freq: 587.33, delay: 0.32, duration: 0.7, gain: 0.34, pan: 0.12, malletHardness: 0.38, malletLevel: 0.21, partials: MODAL_MODELS.marimba },
    { freq: 783.99, delay: 0.48, duration: 0.9, gain: 0.32, pan: 0.3, malletHardness: 0.4, malletLevel: 0.2, partials: MODAL_MODELS.marimba },
    { freq: 587.33, delay: 0.72, duration: 0.85, gain: 0.26, pan: 0.05, malletHardness: 0.32, malletLevel: 0.16, partials: MODAL_MODELS.marimba },
  ],
  'rhodes-dawn': [
    { freq: 261.63, delay: 0.0, duration: 2.2, gain: 0.26, pan: -0.25, malletHardness: 0.2, malletLevel: 0.1, partials: MODAL_MODELS.rhodes, lfoHz: 3.6, lfoDepth: 0.1 },
    { freq: 329.63, delay: 0.09, duration: 2.1, gain: 0.24, pan: 0.2, malletHardness: 0.22, malletLevel: 0.1, partials: MODAL_MODELS.rhodes, lfoHz: 3.6, lfoDepth: 0.1 },
    { freq: 392.0, delay: 0.18, duration: 2.1, gain: 0.24, pan: -0.12, malletHardness: 0.22, malletLevel: 0.1, partials: MODAL_MODELS.rhodes, lfoHz: 3.6, lfoDepth: 0.1 },
    { freq: 493.88, delay: 0.27, duration: 2.3, gain: 0.22, pan: 0.25, malletHardness: 0.25, malletLevel: 0.1, partials: MODAL_MODELS.rhodes, lfoHz: 3.6, lfoDepth: 0.12 },
  ],
  'kalimba-sun': [
    { freq: 523.25, delay: 0.0, duration: 1.05, gain: 0.3, pan: -0.24, malletHardness: 0.62, malletLevel: 0.22, partials: MODAL_MODELS.kalimba },
    { freq: 587.33, delay: 0.15, duration: 1.05, gain: 0.29, pan: 0.22, malletHardness: 0.62, malletLevel: 0.22, partials: MODAL_MODELS.kalimba },
    { freq: 659.25, delay: 0.3, duration: 1.15, gain: 0.3, pan: -0.15, malletHardness: 0.64, malletLevel: 0.22, partials: MODAL_MODELS.kalimba },
    { freq: 783.99, delay: 0.45, duration: 1.35, gain: 0.28, pan: 0.18, malletHardness: 0.65, malletLevel: 0.22, partials: MODAL_MODELS.kalimba },
    { freq: 1046.5, delay: 0.64, duration: 1.5, gain: 0.25, pan: 0, malletHardness: 0.68, malletLevel: 0.2, partials: MODAL_MODELS.kalimba },
  ],
  'acoustic-arp': [
    { freq: 293.66, delay: 0.0, duration: 1.5, gain: 0.28, pan: -0.35, malletHardness: 0.42, malletLevel: 0.14, partials: MODAL_MODELS.harp },
    { freq: 440.0, delay: 0.17, duration: 1.45, gain: 0.27, pan: -0.15, malletHardness: 0.44, malletLevel: 0.14, partials: MODAL_MODELS.harp },
    { freq: 554.37, delay: 0.34, duration: 1.5, gain: 0.26, pan: 0.15, malletHardness: 0.45, malletLevel: 0.14, partials: MODAL_MODELS.harp },
    { freq: 659.25, delay: 0.51, duration: 1.75, gain: 0.26, pan: 0.35, malletHardness: 0.46, malletLevel: 0.14, partials: MODAL_MODELS.harp },
    { freq: 880.0, delay: 0.72, duration: 2.0, gain: 0.22, pan: 0, malletHardness: 0.48, malletLevel: 0.12, partials: MODAL_MODELS.harp },
  ],
  'grand-piano': [
    { freq: 261.63, delay: 0.0, duration: 2.0, gain: 0.28, pan: -0.25, malletHardness: 0.14, malletLevel: 0.09, partials: MODAL_MODELS.feltPiano },
    { freq: 392.0, delay: 0.2, duration: 1.9, gain: 0.25, pan: 0.0, malletHardness: 0.15, malletLevel: 0.08, partials: MODAL_MODELS.feltPiano },
    { freq: 440.0, delay: 0.4, duration: 1.9, gain: 0.24, pan: 0.18, malletHardness: 0.16, malletLevel: 0.08, partials: MODAL_MODELS.feltPiano },
    { freq: 493.88, delay: 0.64, duration: 2.2, gain: 0.23, pan: 0.28, malletHardness: 0.16, malletLevel: 0.08, partials: MODAL_MODELS.feltPiano },
  ],
  'celesta-musicbox': [
    { freq: 1046.5, delay: 0.0, duration: 1.1, gain: 0.22, pan: -0.2, malletHardness: 0.74, malletLevel: 0.18, partials: MODAL_MODELS.musicBox },
    { freq: 987.77, delay: 0.18, duration: 1.0, gain: 0.21, pan: 0.15, malletHardness: 0.74, malletLevel: 0.18, partials: MODAL_MODELS.musicBox },
    { freq: 1046.5, delay: 0.36, duration: 1.1, gain: 0.22, pan: -0.1, malletHardness: 0.74, malletLevel: 0.18, partials: MODAL_MODELS.musicBox },
    { freq: 783.99, delay: 0.56, duration: 1.45, gain: 0.24, pan: 0.12, malletHardness: 0.7, malletLevel: 0.16, partials: MODAL_MODELS.musicBox },
    { freq: 659.25, delay: 0.8, duration: 1.65, gain: 0.23, pan: 0, malletHardness: 0.68, malletLevel: 0.15, partials: MODAL_MODELS.musicBox },
  ],
  'brass-bell': [
    { freq: 698.46, delay: 0.0, duration: 1.6, gain: 0.32, pan: -0.06, malletHardness: 0.82, malletLevel: 0.28, partials: MODAL_MODELS.brassBell },
    { freq: 698.46, delay: 0.52, duration: 1.9, gain: 0.3, pan: 0.06, malletHardness: 0.82, malletLevel: 0.26, partials: MODAL_MODELS.brassBell },
  ],
  'harbor-gong': [
    { freq: 220.0, delay: 0.0, duration: 3.1, gain: 0.34, pan: -0.12, malletHardness: 0.18, malletLevel: 0.12, partials: MODAL_MODELS.singingBowl },
    { freq: 329.63, delay: 0.12, duration: 2.7, gain: 0.22, pan: 0.14, malletHardness: 0.22, malletLevel: 0.08, partials: MODAL_MODELS.singingBowl },
  ],
  'radial-chime': [
    { freq: 783.99, delay: 0.0, duration: 1.9, gain: 0.24, pan: -0.25, malletHardness: 0.78, malletLevel: 0.2, partials: MODAL_MODELS.crystalChime },
    { freq: 1174.66, delay: 0.26, duration: 2.1, gain: 0.22, pan: 0.25, malletHardness: 0.8, malletLevel: 0.18, partials: MODAL_MODELS.crystalChime },
    { freq: 1567.98, delay: 0.54, duration: 2.3, gain: 0.18, pan: 0, malletHardness: 0.82, malletLevel: 0.16, partials: MODAL_MODELS.crystalChime },
  ],
  'westminster-bells': [
    { freq: 440.0, delay: 0.0, duration: 1.15, gain: 0.28, pan: -0.25, malletHardness: 0.6, malletLevel: 0.2, partials: MODAL_MODELS.brassBell },
    { freq: 392.0, delay: 0.42, duration: 1.15, gain: 0.28, pan: -0.08, malletHardness: 0.6, malletLevel: 0.2, partials: MODAL_MODELS.brassBell },
    { freq: 329.63, delay: 0.84, duration: 1.15, gain: 0.28, pan: 0.08, malletHardness: 0.6, malletLevel: 0.2, partials: MODAL_MODELS.brassBell },
    { freq: 220.0, delay: 1.26, duration: 2.0, gain: 0.34, pan: 0.25, malletHardness: 0.55, malletLevel: 0.22, partials: MODAL_MODELS.brassBell },
  ],
  'zen-windchime': [
    { freq: 1046.5, delay: 0.0, duration: 1.35, gain: 0.2, pan: -0.35, malletHardness: 0.76, malletLevel: 0.18, partials: MODAL_MODELS.crystalChime },
    { freq: 1318.51, delay: 0.13, duration: 1.45, gain: 0.18, pan: 0.3, malletHardness: 0.78, malletLevel: 0.17, partials: MODAL_MODELS.crystalChime },
    { freq: 1567.98, delay: 0.31, duration: 1.55, gain: 0.16, pan: -0.1, malletHardness: 0.8, malletLevel: 0.16, partials: MODAL_MODELS.crystalChime },
    { freq: 1975.53, delay: 0.58, duration: 1.7, gain: 0.14, pan: 0.2, malletHardness: 0.82, malletLevel: 0.15, partials: MODAL_MODELS.crystalChime },
  ],
  'braun-quartz': [
    { freq: 2730, delay: 0.0, duration: 0.08, gain: 0.28, pan: 0, malletHardness: 0.9, malletLevel: 0.06, partials: MODAL_MODELS.quartz },
    { freq: 2730, delay: 0.13, duration: 0.08, gain: 0.28, pan: 0, malletHardness: 0.9, malletLevel: 0.06, partials: MODAL_MODELS.quartz },
    { freq: 2730, delay: 0.26, duration: 0.08, gain: 0.28, pan: 0, malletHardness: 0.9, malletLevel: 0.06, partials: MODAL_MODELS.quartz },
    { freq: 2730, delay: 0.39, duration: 0.09, gain: 0.3, pan: 0, malletHardness: 0.9, malletLevel: 0.06, partials: MODAL_MODELS.quartz },
  ],
  'chrono-watch': [
    { freq: 2093, delay: 0.0, duration: 0.075, gain: 0.28, pan: 0, malletHardness: 0.85, malletLevel: 0.05, partials: MODAL_MODELS.quartz },
    { freq: 2093, delay: 0.125, duration: 0.075, gain: 0.28, pan: 0, malletHardness: 0.85, malletLevel: 0.05, partials: MODAL_MODELS.quartz },
    { freq: 2093, delay: 0.45, duration: 0.075, gain: 0.28, pan: 0, malletHardness: 0.85, malletLevel: 0.05, partials: MODAL_MODELS.quartz },
    { freq: 2093, delay: 0.575, duration: 0.075, gain: 0.28, pan: 0, malletHardness: 0.85, malletLevel: 0.05, partials: MODAL_MODELS.quartz },
  ],
};

let sharedAudioCtx: AudioContext | null = null;
let sharedDryBus: GainNode | null = null;
let sharedWetBus: GainNode | null = null;
const activeGainNodes = new Set<GainNode>();
const activeAudioElements = new Set<HTMLAudioElement>();
const osAudioCache = new Map<string, string>();
let cachedCustomAudioUrl: string | null = null;
let cachedNoiseBuffer: AudioBuffer | null = null;

export function setCustomAlarmAudioCache(dataUrl: string | null): void {
  cachedCustomAudioUrl = dataUrl && dataUrl.startsWith('data:audio/') ? dataUrl : null;
}

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new Ctor();
    sharedDryBus = null;
    sharedWetBus = null;
    cachedNoiseBuffer = null;
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => undefined);
  }
  return sharedAudioCtx;
}

function createStudioRoomImpulse(ctx: AudioContext): AudioBuffer {
  const durationSec = 1.35;
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * durationSec);
  const buf = ctx.createBuffer(2, len, sr);
  let seed = 0x517cc1b7;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };
  for (let ch = 0; ch < 2; ch += 1) {
    const data = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i += 1) {
      const t = i / sr;
      const env = Math.exp(-t * 3.8);
      lp = lp * 0.58 + rand() * 0.42;
      data[i] = lp * env * 0.42;
    }
    const earlyMs = ch === 0 ? [11, 21, 33] : [13, 24, 37];
    earlyMs.forEach((ms, idx) => {
      const sIdx = Math.floor((ms / 1000) * sr);
      if (sIdx < len) data[sIdx] += 0.28 / (idx + 1);
    });
  }
  return buf;
}

function getStudioAudioBuses(ctx: AudioContext): { dry: GainNode; wet: GainNode } | null {
  if (sharedDryBus && sharedWetBus) {
    return { dry: sharedDryBus, wet: sharedWetBus };
  }
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-6, ctx.currentTime);
  compressor.knee.setValueAtTime(14, ctx.currentTime);
  compressor.ratio.setValueAtTime(5.5, ctx.currentTime);
  compressor.attack.setValueAtTime(0.003, ctx.currentTime);
  compressor.release.setValueAtTime(0.16, ctx.currentTime);

  const highShelf = ctx.createBiquadFilter();
  highShelf.type = 'highshelf';
  highShelf.frequency.setValueAtTime(6500, ctx.currentTime);
  highShelf.gain.setValueAtTime(-2.2, ctx.currentTime);

  highShelf.connect(compressor);
  compressor.connect(ctx.destination);

  const dry = ctx.createGain();
  dry.gain.setValueAtTime(0.9, ctx.currentTime);
  dry.connect(highShelf);

  const wet = ctx.createGain();
  wet.gain.setValueAtTime(0.24, ctx.currentTime);
  try {
    const convolver = ctx.createConvolver();
    convolver.buffer = createStudioRoomImpulse(ctx);
    wet.connect(convolver);
    convolver.connect(highShelf);
  } catch {
    wet.connect(highShelf);
  }

  sharedDryBus = dry;
  sharedWetBus = wet;
  return { dry, wet };
}

function getShortNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return cachedNoiseBuffer;
  }
  const len = Math.max(256, Math.floor(ctx.sampleRate * 0.04));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let seed = 0x2f6e2b1;
  for (let i = 0; i < len; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  cachedNoiseBuffer = buf;
  return buf;
}

function triggerStrikeImpulse(
  ctx: AudioContext,
  dest: AudioNode,
  start: number,
  hardness: number,
  level: number,
  vol: number,
): void {
  if (level <= 0.001) return;
  try {
    const src = ctx.createBufferSource();
    src.buffer = getShortNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(750 + hardness * 3400, start);
    filter.Q.setValueAtTime(1.2 + hardness * 1.4, start);

    const g = ctx.createGain();
    const peak = Math.max(0.001, level * vol * 0.35);
    const lenSec = 0.008 + (1 - hardness) * 0.014;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(peak, start + 0.0015);
    g.gain.exponentialRampToValueAtTime(0.0001, start + lenSec);

    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(start);
    src.stop(start + lenSec + 0.02);
  } catch {
    // Ignore transient failure on unsupported buffers
  }
}

function triggerModalVoice(
  ctx: AudioContext,
  dryDest: AudioNode,
  wetDest: AudioNode,
  note: AcousticNoteSpec,
  baseTime: number,
  vol: number,
): void {
  const start = baseTime + note.delay;
  const masterVoiceGain = ctx.createGain();
  masterVoiceGain.gain.setValueAtTime(1, start);
  activeGainNodes.add(masterVoiceGain);

  let panDest: AudioNode = masterVoiceGain;
  if (typeof ctx.createStereoPanner === 'function' && note.pan) {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, note.pan)), start);
    panner.connect(masterVoiceGain);
    panDest = panner;
  }

  let outDest: AudioNode = panDest;
  let lfoOsc: OscillatorNode | null = null;
  if (note.lfoHz && note.lfoDepth) {
    const tremGain = ctx.createGain();
    tremGain.gain.setValueAtTime(1 - note.lfoDepth * 0.5, start);
    const lfo = ctx.createOscillator();
    const lfoAmp = ctx.createGain();
    lfo.frequency.setValueAtTime(note.lfoHz, start);
    lfoAmp.gain.setValueAtTime(note.lfoDepth * 0.5, start);
    lfo.connect(lfoAmp);
    lfoAmp.connect(tremGain.gain);
    tremGain.connect(panDest);
    lfo.start(start);
    lfo.stop(start + note.duration + 0.25);
    lfoOsc = lfo;
    outDest = tremGain;
  }

  masterVoiceGain.connect(dryDest);
  masterVoiceGain.connect(wetDest);

  triggerStrikeImpulse(ctx, outDest, start, note.malletHardness, note.malletLevel, vol);

  const partialSum = note.partials.reduce((acc, p) => acc + p.gain, 0) || 1;
  let longestEnd = start + note.duration;

  note.partials.forEach((p, idx) => {
    const partialDur = Math.max(0.05, note.duration / Math.pow(Math.max(1, p.ratio), p.dampingExp * 0.6));
    const end = start + partialDur;
    if (end > longestEnd) longestEnd = end;

    const amp = Math.max(0.0005, (p.gain / partialSum) * note.gain * vol);
    const attackSec = note.malletHardness > 0.7 ? 0.003 : 0.008;

    const spawnOsc = (freqHz: number, gainScale: number) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 && note.wave ? note.wave : 'sine';
      osc.frequency.setValueAtTime(freqHz, start);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(amp * gainScale, start + attackSec);
      g.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(g);
      g.connect(outDest);
      osc.start(start);
      osc.stop(end + 0.06);
      if (idx === 0) {
        osc.onended = () => {
          activeGainNodes.delete(masterVoiceGain);
          try {
            masterVoiceGain.disconnect();
            lfoOsc?.disconnect();
          } catch {
            // Ignore already disconnected nodes
          }
        };
      }
    };

    if (p.beatHz && p.beatHz > 0) {
      spawnOsc(note.freq * p.ratio, 0.56);
      spawnOsc(note.freq * p.ratio + p.beatHz, 0.5);
    } else {
      spawnOsc(note.freq * p.ratio, 1);
    }
  });
}

function playDataUrlAudio(dataUrl: string, volume: number, onFailFallback: () => void): void {
  if (typeof Audio === 'undefined') {
    onFailFallback();
    return;
  }
  try {
    const el = new Audio(dataUrl);
    el.volume = Math.max(0.05, Math.min(1, volume));
    activeAudioElements.add(el);
    const cleanup = () => {
      activeAudioElements.delete(el);
    };
    el.addEventListener('ended', cleanup, { once: true });
    el.addEventListener(
      'error',
      () => {
        cleanup();
        onFailFallback();
      },
      { once: true },
    );
    void el.play().catch(() => {
      cleanup();
      onFailFallback();
    });
  } catch {
    onFailFallback();
  }
}

export function stopActiveRingtone(): void {
  for (const audioEl of [...activeAudioElements]) {
    try {
      audioEl.pause();
      audioEl.currentTime = 0;
    } catch {
      // Ignore already torn down audio elements
    }
    activeAudioElements.delete(audioEl);
  }
  if (!sharedAudioCtx) return;
  const now = sharedAudioCtx.currentTime;
  for (const gain of activeGainNodes) {
    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0.0001, now, 0.035);
    } catch {
      // Ignore already stopped nodes
    }
  }
  activeGainNodes.clear();
}

function playSynthPattern(id: Exclude<BuiltinAlarmRingtoneId, 'custom-device-audio'>, volume: number): void {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;
  const buses = getStudioAudioBuses(ctx);
  if (!buses) return;

  const vol = Math.max(0.05, Math.min(1, volume));
  const pattern = ACOUSTIC_PATTERNS[id] ?? ACOUSTIC_PATTERNS['warm-chime'];
  const baseTime = ctx.currentTime + 0.02;

  for (const note of pattern) {
    triggerModalVoice(ctx, buses.dry, buses.wet, note, baseTime, vol);
  }
}

export function playRingtonePreview(id: AlarmRingtoneId, volume = 0.65): void {
  stopActiveRingtone();
  const vol = Math.max(0.05, Math.min(1, volume));

  if (id === 'custom-device-audio') {
    if (cachedCustomAudioUrl) {
      playDataUrlAudio(cachedCustomAudioUrl, vol, () => playSynthPattern('warm-chime', vol));
      return;
    }
    void loadCustomAlarmAudio().then((rec) => {
      if (rec?.dataUrl) {
        cachedCustomAudioUrl = rec.dataUrl;
        playDataUrlAudio(rec.dataUrl, vol, () => playSynthPattern('warm-chime', vol));
      } else {
        playSynthPattern('warm-chime', vol);
      }
    });
    return;
  }

  if (id.startsWith('os:')) {
    const cached = osAudioCache.get(id);
    if (cached) {
      playDataUrlAudio(cached, vol, () => playSynthPattern('warm-chime', vol));
      return;
    }
    void readSystemAlarmSoundDataUrl(id).then((url) => {
      if (url) {
        osAudioCache.set(id, url);
        playDataUrlAudio(url, vol, () => playSynthPattern('warm-chime', vol));
      } else {
        playSynthPattern('warm-chime', vol);
      }
    });
    return;
  }

  playSynthPattern(id as Exclude<BuiltinAlarmRingtoneId, 'custom-device-audio'>, vol);
}

export async function requestAlarmNotificationPermission(): Promise<void> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  if (Notification.permission === 'default') {
    try {
      await Notification.requestPermission();
    } catch {
      // Ignore denied or restricted permission prompts
    }
  }
}

export function dispatchSystemAlarmNotification(label: string): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([220, 100, 220, 100, 360]);
    } catch {
      // Ignore vibration API restrictions
    }
  }
  if (typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;
  try {
    const note = new Notification('Quillvibe Alarm', {
      body: label || 'Scheduled writing alarm reached.',
      tag: 'quillvibe-writing-alarm',
    });
    note.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore
      }
      note.close();
    };
  } catch {
    // Ignore restricted WebView notification contexts
  }
}

export function formatRemainingClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export class AlarmController {
  private armed = false;
  private ringing = false;
  private mode: 'clock' | 'countdown' = 'countdown';
  private label = 'Writing Break';
  private targetTimestamp: number | null = null;
  private tickTimer: number | null = null;
  private chimeLoopTimer: number | null = null;
  private readonly listeners = new Set<(snap: AlarmSnapshot) => void>();
  private readonly getConfig: () => {
    ringtone: AlarmRingtoneId;
    volume: number;
    systemNotification?: boolean;
  };
  private readonly onTrigger: (snap: AlarmSnapshot) => void;

  constructor(options: {
    getConfig: () => { ringtone: AlarmRingtoneId; volume: number; systemNotification?: boolean };
    onTrigger: (snap: AlarmSnapshot) => void;
  }) {
    this.getConfig = options.getConfig;
    this.onTrigger = options.onTrigger;
  }

  subscribe(fn: (snap: AlarmSnapshot) => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) {
      fn(snap);
    }
  }

  getSnapshot(): AlarmSnapshot {
    const cfg = this.getConfig();
    const now = Date.now();
    const remSec =
      this.armed && this.targetTimestamp !== null
        ? Math.max(0, Math.ceil((this.targetTimestamp - now) / 1000))
        : 0;
    return {
      armed: this.armed,
      ringing: this.ringing,
      mode: this.mode,
      label: this.label,
      targetTimestamp: this.targetTimestamp,
      remainingSeconds: remSec,
      ringtone: cfg.ringtone,
    };
  }

  setCountdownAlarm(minutes: number, label = 'Writing Session Complete'): void {
    const cleanMins = Math.max(1, Math.min(720, Math.round(minutes)));
    this.stopLoops();
    this.armed = true;
    this.ringing = false;
    this.mode = 'countdown';
    this.label = label.trim() || 'Writing Session Complete';
    this.targetTimestamp = Date.now() + cleanMins * 60 * 1000;
    if (this.getConfig().systemNotification !== false) {
      void requestAlarmNotificationPermission();
    }
    this.startTick();
    this.emit();
  }

  setClockAlarm(hhmm: string, label = 'Scheduled Writing Alarm'): boolean {
    const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
    if (!match) return false;
    const hours = Number(match[1]);
    const mins = Number(match[2]);
    if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return false;

    const now = new Date();
    const target = new Date(now);
    target.setHours(hours, mins, 0, 0);
    if (target.getTime() <= now.getTime()) {
      target.setDate(target.getDate() + 1);
    }

    this.stopLoops();
    this.armed = true;
    this.ringing = false;
    this.mode = 'clock';
    this.label = label.trim() || 'Scheduled Writing Alarm';
    this.targetTimestamp = target.getTime();
    if (this.getConfig().systemNotification !== false) {
      void requestAlarmNotificationPermission();
    }
    this.startTick();
    this.emit();
    return true;
  }

  snooze(minutes = 5): void {
    const prevLabel = this.label;
    this.dismiss();
    this.setCountdownAlarm(minutes, `${prevLabel} (Snoozed)`);
  }

  dismiss(): void {
    this.stopLoops();
    this.armed = false;
    this.ringing = false;
    this.targetTimestamp = null;
    stopActiveRingtone();
    this.emit();
  }

  destroy(): void {
    this.stopLoops();
    stopActiveRingtone();
    this.listeners.clear();
  }

  private startTick(): void {
    if (typeof window === 'undefined') return;
    if (this.tickTimer !== null) window.clearInterval(this.tickTimer);
    this.tickTimer = window.setInterval(() => {
      if (!this.armed || this.targetTimestamp === null) return;
      if (Date.now() >= this.targetTimestamp) {
        this.triggerNow();
        return;
      }
      this.emit();
    }, 1000);
  }

  private triggerNow(): void {
    if (this.tickTimer !== null) {
      window.clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    this.armed = false;
    this.ringing = true;
    const snap = this.getSnapshot();
    const cfgAtTrigger = this.getConfig();
    if (cfgAtTrigger.systemNotification !== false) {
      dispatchSystemAlarmNotification(snap.label);
    }
    const playOnce = () => {
      if (!this.ringing) return;
      const cfg = this.getConfig();
      playRingtonePreview(cfg.ringtone, cfg.volume);
    };
    playOnce();
    if (typeof window !== 'undefined') {
      if (this.chimeLoopTimer !== null) window.clearInterval(this.chimeLoopTimer);
      const spec = ALARM_RINGTONES.find((r) => r.id === cfgAtTrigger.ringtone);
      const intervalMs = spec?.loopIntervalMs ?? 4800;
      this.chimeLoopTimer = window.setInterval(playOnce, intervalMs);
    }
    this.emit();
    this.onTrigger(snap);
  }

  private stopLoops(): void {
    if (typeof window === 'undefined') return;
    if (this.tickTimer !== null) {
      window.clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.chimeLoopTimer !== null) {
      window.clearInterval(this.chimeLoopTimer);
      this.chimeLoopTimer = null;
    }
  }
}
