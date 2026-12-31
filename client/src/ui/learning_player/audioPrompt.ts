import { getStoredLocale } from '@shared/i18n/index.js';
import { voiceKey } from './voice/voiceKey.js';
import { VOICE_CLIP_KEYS } from './voice/voiceManifest.js';

export interface SpeakPromptOptions {
  /** Volume from 0 to 1, or 0 to 100 (automatically normalized). Defaults to 1. */
  volume?: number;
  lang?: string;
  /** Speed of the browser voice */
  rate?: number;
  /** Speed of a recorded clip. Recordings are slow and clear; 1 plays them as recorded. */
  clipRate?: number;
  voiceName?: string;
  onWordBoundary?: (charIndex: number, charLength?: number) => void;
  onEnd?: () => void;
  onError?: (errorReason: string) => void;
}

export interface SpeakPromptResult {
  started: boolean;
  reason?: 'disabled' | 'empty' | 'unsupported' | 'playback_error';
}

interface SpeechJob {
  text: string;
  options?: SpeakPromptOptions;
  cancelled: boolean;
}

/** Some browsers never report the end of speech; do not hold the next line for ever. */
const QUEUE_TIMEOUT_MS = 12000;
/** Exact padding applied by client/scripts/generate-voice.mts (adelay=40, apad=0.12). */
const CLIP_LEAD_PAD_SEC = 0.04;
const CLIP_TRAIL_PAD_SEC = 0.12;

export interface ClipWordTiming {
  word: string;
  charIndex: number;
  charLength: number;
  /** Normalized start within the spoken window [0, 1]. */
  startFrac: number;
  /** Normalized end within the spoken window [0, 1] (including trailing pause hold). */
  endFrac: number;
}

const FAST_FUNCTION_WORDS = new Set([
  'a',
  'an',
  'the',
  'to',
  'of',
  'in',
  'on',
  'at',
  'by',
  'for',
  'or',
  'is',
  'it',
  'be',
  'as',
  'we',
  'you',
  'and',
]);

const SPOKEN_ABBREVIATION_WEIGHTS: Record<string, number> = {
  min: 2.2,
  mins: 2.3,
  hr: 2.0,
  hrs: 2.1,
  sec: 2.1,
  secs: 2.2,
  cm: 3.1,
  km: 3.4,
  kg: 3.2,
  ml: 3.4,
  rm: 2.1,
  am: 2.0,
  pm: 2.0,
};

function countWordSyllables(rawWord: string): number {
  const lower = rawWord.toLowerCase().replace(/[^a-z]/g, '');
  if (!lower) return 1;
  if (lower.length <= 2) return 1;
  const trimmed = lower.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const groups = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

function estimateNumericWeight(numStr: string): number {
  const clean = numStr.replace(/,/g, '');
  if (/^\d{1,2}:\d{2}$/.test(clean)) return 3.8; // e.g. "07:30"
  if (/^\d+\.\d+$/.test(clean)) {
    const [whole, frac] = clean.split('.');
    return estimateNumericWeight(whole) + 1.2 + frac.length * 1.1;
  }
  const n = Number(clean);
  if (!Number.isFinite(n)) return Math.max(1.2, clean.length * 1.1);
  if (n < 10) return 1.25;
  if (n < 20) return 1.7;
  if (n < 100) return 2.3;
  if (n < 1000) return 3.3;
  return 4.2;
}

function estimateTokenSpokenWeight(token: string): { spoken: number; pauseAfter: number } {
  // Strip surrounding quotation marks / brackets while preserving inner content & trailing punctuation
  const stripped = token.replace(/^["“”'‘’([{]+/, '');
  const trailingPunctMatch = stripped.match(/([.,!?;:"“”'‘’)\]}]+)$/);
  const trailingPunct = trailingPunctMatch ? trailingPunctMatch[1] : '';
  const core = stripped.replace(/[.,!?;:"“”'‘’)\]}]+$/, '');

  // Pure separator / punctuation tokens (e.g. "-", "—", "|", "/") are pauses, not spoken words
  if (!core || /^[-–—|•·/]+$/.test(core)) {
    const isDashSep = /^[-–—|]+$/.test(token);
    return { spoken: 0, pauseAfter: isDashSep ? 2.6 : 1.0 };
  }

  let pauseAfter = 0;
  if (/[.!?]/.test(trailingPunct)) pauseAfter = 3.6;
  else if (/[:;]/.test(trailingPunct)) pauseAfter = 2.6;
  else if (/,/.test(trailingPunct)) pauseAfter = 1.7;

  // Math / symbol tokens spoken as words in generate-voice.mts
  if (core === '+') return { spoken: 1.35, pauseAfter };
  if (core === '=') return { spoken: 2.0, pauseAfter };
  if (core === '%') return { spoken: 2.0, pauseAfter };
  if (core === '×' || core === '*') return { spoken: 1.4, pauseAfter };
  if (core === '÷') return { spoken: 2.6, pauseAfter };

  // Malaysian currency like "RM10" or "RM12.50" -> spoken as "<amount> ringgit"
  const rmMatch = /^RM(\d+(?:\.\d{1,2})?)$/i.exec(core);
  if (rmMatch) {
    return { spoken: estimateNumericWeight(rmMatch[1]) + 2.1, pauseAfter };
  }

  // Unit-attached numbers like "5cm", "10%"
  const pctMatch = /^(\d+(?:\.\d+)?)%$/.exec(core);
  if (pctMatch) {
    return { spoken: estimateNumericWeight(pctMatch[1]) + 2.0, pauseAfter };
  }
  const unitMatch = /^(\d+(?:\.\d+)?)(cm|km|kg|ml|min|mins|hr|hrs)$/i.exec(core);
  if (unitMatch) {
    const unitWeight = SPOKEN_ABBREVIATION_WEIGHTS[unitMatch[2].toLowerCase()] ?? 2.0;
    return { spoken: estimateNumericWeight(unitMatch[1]) + unitWeight, pauseAfter };
  }

  // Pure numbers or clock times
  if (/^\d[\d,.:]*$/.test(core)) {
    return { spoken: estimateNumericWeight(core), pauseAfter };
  }

  // Alphanumeric transit/bus codes like "T601" -> letter + individual digits ("T six zero one")
  const codeMatch = /^([A-Za-z]{1,2})(\d+)$/.exec(core);
  if (codeMatch) {
    const letters = codeMatch[1].length * 1.15;
    const digits = codeMatch[2].length * 1.25;
    return { spoken: letters + digits, pauseAfter };
  }

  // Known abbreviations
  const lowerCore = core.toLowerCase();
  if (lowerCore in SPOKEN_ABBREVIATION_WEIGHTS) {
    return { spoken: SPOKEN_ABBREVIATION_WEIGHTS[lowerCore], pauseAfter };
  }

  // Short ALL-CAPS acronyms like "CH" or "USM" -> spelled letter-by-letter
  if (/^[A-Z]{2,4}$/.test(core)) {
    return { spoken: core.length * 1.25, pauseAfter };
  }

  // Hyphenated words like "step-by-step"
  if (core.includes('-')) {
    const parts = core.split('-').filter(Boolean);
    const weight = parts.reduce((sum, part) => sum + 0.35 + countWordSyllables(part), 0);
    return { spoken: Math.max(1.2, weight), pauseAfter };
  }

  // Fast function words vs normal English words
  if (FAST_FUNCTION_WORDS.has(lowerCore)) {
    return { spoken: 0.9, pauseAfter };
  }

  const syllables = countWordSyllables(core);
  return { spoken: 0.4 + syllables * 1.0, pauseAfter };
}

/**
 * Estimates a realistic word-by-word timeline over [0, 1] for a pre-recorded voice clip,
 * accounting for syllables, spoken expansions (T601, RM10, 5 min), and punctuation pauses.
 */
export function buildClipWordTimeline(text: string): ClipWordTiming[] {
  const entries: Array<{
    word: string;
    charIndex: number;
    charLength: number;
    spoken: number;
    pauseAfter: number;
  }> = [];

  const regex = /\S+/g;
  let match: RegExpExecArray | null = regex.exec(text);
  while (match !== null) {
    const word = match[0];
    const { spoken, pauseAfter } = estimateTokenSpokenWeight(word);
    if (spoken > 0) {
      entries.push({
        word,
        charIndex: match.index,
        charLength: word.length,
        spoken,
        pauseAfter,
      });
    } else if (entries.length > 0) {
      // Attach separator pauses (like " - ") onto the preceding spoken word's hold window
      entries[entries.length - 1].pauseAfter += pauseAfter;
    }
    match = regex.exec(text);
  }

  if (entries.length === 0) return [];
  // Do not add a trailing pause after the final word (handled by CLIP_TRAIL_PAD_SEC)
  entries[entries.length - 1].pauseAfter = 0;

  const totalWeight = entries.reduce((sum, e) => sum + e.spoken + e.pauseAfter, 0);
  if (totalWeight <= 0) return [];

  let cursor = 0;
  return entries.map((e, i) => {
    const startFrac = cursor / totalWeight;
    cursor += e.spoken + e.pauseAfter;
    const endFrac = i === entries.length - 1 ? 1 : cursor / totalWeight;
    return {
      word: e.word,
      charIndex: e.charIndex,
      charLength: e.charLength,
      startFrac,
      endFrac,
    };
  });
}

/** Maps a clip's current playback timestamp to the active word's character index, or -1 during lead-in silence. */
export function resolveTimelineCharIndex(
  timeline: ClipWordTiming[],
  currentTimeSec: number,
  durationSec: number,
): { charIndex: number; charLength: number } | null {
  if (timeline.length === 0 || !Number.isFinite(durationSec) || durationSec <= 0) return null;
  if (!Number.isFinite(currentTimeSec) || currentTimeSec < 0) return null;

  const leadPad = Math.min(CLIP_LEAD_PAD_SEC, durationSec * 0.08);
  const trailPad = Math.min(CLIP_TRAIL_PAD_SEC, durationSec * 0.15);
  const spokenDuration = Math.max(0.05, durationSec - leadPad - trailPad);
  if (currentTimeSec < leadPad * 0.5) return null;

  const progress = Math.max(0, Math.min(0.999999, (currentTimeSec - leadPad) / spokenDuration));
  for (let i = 0; i < timeline.length; i += 1) {
    const entry = timeline[i];
    if (progress < entry.endFrac || i === timeline.length - 1) {
      return { charIndex: entry.charIndex, charLength: entry.charLength };
    }
  }
  return null;
}

let currentJob: SpeechJob | null = null;
let queuedJobs: SpeechJob[] = [];
let queueTimer: number | undefined;
let clipPlayer: HTMLAudioElement | null = null;
let clipRafId: number | undefined;
let clipTimeUpdateHandler: (() => void) | null = null;
const clipUrls = new Map<string, Promise<string>>();

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

function getClipPlayer(): HTMLAudioElement | null {
  if (clipPlayer) return clipPlayer;
  if (typeof Audio === 'undefined') return null;
  const player = new Audio();
  if (!player.canPlayType('audio/mpeg')) return null;
  clipPlayer = player;
  return player;
}

/** True when this exact line has a recorded human-like voice clip that this browser can play. */
export function hasVoiceClip(text: string): boolean {
  return VOICE_CLIP_KEYS.has(voiceKey(text)) && getClipPlayer() !== null;
}

/**
 * Fetched as a whole file rather than streamed, so the service worker can keep it for
 * offline lessons.
 */
function loadClip(text: string): Promise<string> {
  const key = voiceKey(text);
  let url = clipUrls.get(key);
  if (!url) {
    url = fetch(`/voice/en/${key}.mp3`).then(async (res) => {
      if (!res.ok || !res.headers.get('content-type')?.startsWith('audio/')) {
        throw new Error('Voice clip missing');
      }
      return URL.createObjectURL(await res.blob());
    });
    url.catch(() => clipUrls.delete(key));
    clipUrls.set(key, url);
  }
  return url;
}

/** Fetch lines ahead of time so there is no gap before they are spoken. */
export function preloadVoiceClips(lines: string[]): void {
  for (const line of lines) {
    if (hasVoiceClip(line)) loadClip(line).catch(() => undefined);
  }
}

function normalizeVolume(rawVolume: number | undefined): number {
  if (typeof rawVolume !== 'number' || Number.isNaN(rawVolume)) return 1;
  if (rawVolume > 1) {
    return Math.max(0, Math.min(1, rawVolume / 100));
  }
  return Math.max(0, Math.min(1, rawVolume));
}

/** Newer neural voices sound human; the older offline ones are the robotic default. */
function scoreVoice(voice: SpeechSynthesisVoice, lang: string): number {
  const name = voice.name.toLowerCase();
  let score = 0;
  if (/natural|neural/.test(name)) score += 100;
  else if (/premium|enhanced|siri/.test(name)) score += 80;
  else if (/google/.test(name)) score += 60;
  if (/desktop|espeak|compact/.test(name)) score -= 40;
  if (/female|aria|jenny|ava|emma|sonia|yasmin|samantha|libby|luna/.test(name)) score += 10;
  if (voice.lang.toLowerCase().replace('_', '-') === lang) score += 5;
  return score;
}

export function selectPreferredVoice(
  voices: SpeechSynthesisVoice[],
  lang: string,
  voiceName?: string,
): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;
  const exact = voiceName ? voices.find((v) => v.name === voiceName) : undefined;
  if (exact) return exact;
  const lowerLang = lang.toLowerCase();
  const prefix = lowerLang.split('-')[0];
  // Few devices have a Malay voice; Indonesian is far closer to it than English is
  const languages = prefix === 'ms' ? ['ms', 'id', 'en'] : [prefix, 'en'];
  for (const language of languages) {
    const matches = voices.filter((v) => v.lang.toLowerCase().startsWith(language));
    if (matches.length > 0) {
      return matches.reduce((best, voice) =>
        scoreVoice(voice, lowerLang) > scoreVoice(best, lowerLang) ? voice : best,
      );
    }
  }
  return voices[0];
}

function clearClipSync(): void {
  if (clipRafId !== undefined && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(clipRafId);
  }
  clipRafId = undefined;
  if (clipPlayer && clipTimeUpdateHandler) {
    clipPlayer.removeEventListener('timeupdate', clipTimeUpdateHandler);
  }
  clipTimeUpdateHandler = null;
}

function finishJob(job: SpeechJob, errorReason?: string): void {
  if (job.cancelled) return;
  job.cancelled = true;
  clearClipSync();
  if (currentJob === job) currentJob = null;
  if (errorReason) job.options?.onError?.(errorReason);
  else job.options?.onEnd?.();
  playNextQueued();
}

function playNextQueued(): void {
  if (currentJob) return;
  window.clearTimeout(queueTimer);
  const next = queuedJobs.shift();
  if (next) startJob(next);
}

function startJob(job: SpeechJob): SpeakPromptResult {
  currentJob = job;
  if (hasVoiceClip(job.text)) {
    void playClip(job);
    return { started: true };
  }
  return speakWithBrowserVoice(job);
}

async function playClip(job: SpeechJob): Promise<void> {
  const player = getClipPlayer();
  try {
    const url = await loadClip(job.text);
    if (job.cancelled || !player) return;
    clearClipSync();
    player.pause();
    player.onended = null;
    player.onerror = null;

    let clipMetadataReady = false;
    const onMetadata = () => {
      if (!job.cancelled) clipMetadataReady = true;
    };
    player.addEventListener('loadedmetadata', onMetadata, { once: true });
    player.addEventListener('playing', onMetadata, { once: true });

    player.src = url;
    try {
      player.currentTime = 0;
    } catch {
      // Ignore if seekable range is not ready yet
    }
    player.volume = normalizeVolume(job.options?.volume);
    player.playbackRate = job.options?.clipRate ?? 1;
    player.onended = () => finishJob(job);
    player.onerror = () => {
      clearClipSync();
      if (!job.cancelled) speakWithBrowserVoice(job);
    };

    const timeline = job.options?.onWordBoundary ? buildClipWordTimeline(job.text) : [];
    let lastEmittedCharIndex = -1;

    const syncHighlight = () => {
      if (job.cancelled || !job.options?.onWordBoundary) return;
      if (
        !clipMetadataReady ||
        player.paused ||
        player.readyState < 2 ||
        !Number.isFinite(player.duration) ||
        player.duration <= 0
      ) {
        return;
      }
      const resolved = resolveTimelineCharIndex(timeline, player.currentTime, player.duration);
      if (resolved && resolved.charIndex !== lastEmittedCharIndex) {
        lastEmittedCharIndex = resolved.charIndex;
        job.options.onWordBoundary(resolved.charIndex, resolved.charLength);
      }
    };

    await player.play();
    if (job.cancelled) return;
    clipMetadataReady = true;

    if (job.options?.onWordBoundary && timeline.length > 0) {
      clipTimeUpdateHandler = syncHighlight;
      player.addEventListener('timeupdate', syncHighlight);
      const tick = () => {
        if (job.cancelled) return;
        syncHighlight();
        if (typeof requestAnimationFrame === 'function') {
          clipRafId = requestAnimationFrame(tick);
        }
      };
      tick();
    }
  } catch {
    clearClipSync();
    if (!job.cancelled) speakWithBrowserVoice(job);
  }
}

function speakWithBrowserVoice(job: SpeechJob): SpeakPromptResult {
  const { text, options } = job;
  if (!isSpeechSynthesisSupported()) {
    finishJob(job, 'Speech playback is not supported in this browser.');
    return { started: false, reason: 'unsupported' };
  }
  try {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = options?.rate ?? 0.9;
    utterance.pitch = 1;
    utterance.volume = normalizeVolume(options?.volume);
    const resolvedLang = options?.lang ?? (getStoredLocale() === 'ms' ? 'ms-MY' : 'en-MY');
    utterance.lang = resolvedLang;

    try {
      const voices = window.speechSynthesis.getVoices?.() ?? [];
      const chosen = selectPreferredVoice(voices, resolvedLang, options?.voiceName);
      if (chosen) {
        utterance.voice = chosen;
      }
    } catch {
      // Fall back safely to default platform voice
    }

    utterance.onboundary = (event: SpeechSynthesisEvent) => {
      if (job.cancelled) return;
      // Ignore sentence boundaries (iPadOS Safari emits both 'sentence' and 'word')
      if (event.name && event.name !== 'word') return;
      if (typeof event.charIndex === 'number' && event.charIndex >= 0) {
        options?.onWordBoundary?.(event.charIndex, event.charLength);
      }
    };
    utterance.onend = () => finishJob(job);
    utterance.onerror = (event: SpeechSynthesisErrorEvent) => {
      const errCode = event?.error || 'unknown';
      if (errCode === 'canceled' || errCode === 'interrupted') return;
      finishJob(job, `Audio playback could not finish (${errCode}).`);
    };

    window.speechSynthesis.speak(utterance);
    return { started: true };
  } catch {
    finishJob(job, 'Unable to start spoken audio playback.');
    return { started: false, reason: 'playback_error' };
  }
}

/**
 * Says a line with its recorded human-like clip when there is one, otherwise with the most
 * natural voice the browser offers. With `interrupt` false the line waits for the current one.
 */
export function speakPrompt(
  text: string,
  audioEnabled: boolean,
  interrupt = true,
  options?: SpeakPromptOptions,
): SpeakPromptResult {
  if (!audioEnabled) return { started: false, reason: 'disabled' };
  const trimmed = text.trim();
  if (!trimmed) return { started: false, reason: 'empty' };

  const job: SpeechJob = { text: trimmed, options, cancelled: false };
  if (interrupt) stopSpeech();
  if (currentJob) {
    const blocking = currentJob;
    queuedJobs.push(job);
    window.clearTimeout(queueTimer);
    queueTimer = window.setTimeout(() => finishJob(blocking), QUEUE_TIMEOUT_MS);
    return { started: true };
  }
  return startJob(job);
}

export function stopSpeech(): void {
  if (currentJob) currentJob.cancelled = true;
  queuedJobs.forEach((job) => {
    job.cancelled = true;
  });
  currentJob = null;
  queuedJobs = [];
  if (typeof window === 'undefined') return;
  window.clearTimeout(queueTimer);
  clearClipSync();
  if (clipPlayer) {
    clipPlayer.onended = null;
    clipPlayer.onerror = null;
    clipPlayer.pause();
  }
  if (!('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore errors in headless/sandbox environments
  }
}
