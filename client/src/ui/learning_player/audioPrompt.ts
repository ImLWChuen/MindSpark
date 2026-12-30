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

let currentJob: SpeechJob | null = null;
let queuedJobs: SpeechJob[] = [];
let queueTimer: number | undefined;
let clipPlayer: HTMLAudioElement | null = null;
let clipTicker: number | undefined;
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

function finishJob(job: SpeechJob, errorReason?: string): void {
  if (job.cancelled) return;
  job.cancelled = true;
  window.clearInterval(clipTicker);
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
    player.src = url;
    player.volume = normalizeVolume(job.options?.volume);
    player.playbackRate = job.options?.clipRate ?? 1;
    player.onended = () => finishJob(job);
    player.onerror = () => {
      if (!job.cancelled) speakWithBrowserVoice(job);
    };
    if (job.options?.onWordBoundary) {
      // Recordings carry no word timings, so follow along by how much has been played
      window.clearInterval(clipTicker);
      clipTicker = window.setInterval(() => {
        if (job.cancelled || !(player.duration > 0)) return;
        const progress = Math.min(1, player.currentTime / player.duration);
        job.options?.onWordBoundary?.(
          Math.min(job.text.length - 1, Math.floor(progress * job.text.length)),
        );
      }, 80);
    }
    await player.play();
  } catch {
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
  window.clearInterval(clipTicker);
  clipPlayer?.pause();
  if (!('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore errors in headless/sandbox environments
  }
}
