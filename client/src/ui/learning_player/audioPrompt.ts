import { getStoredLocale } from '@shared/i18n/index.js';

export interface SpeakPromptOptions {
  /** Volume from 0 to 1, or 0 to 100 (automatically normalized). Defaults to 1. */
  volume?: number;
  lang?: string;
  rate?: number;
  voiceName?: string;
  onWordBoundary?: (charIndex: number, charLength?: number) => void;
  onEnd?: () => void;
  onError?: (errorReason: string) => void;
}

export interface SpeakPromptResult {
  started: boolean;
  reason?: 'disabled' | 'empty' | 'unsupported' | 'playback_error';
}

let activeSpeechGeneration = 0;

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

function normalizeVolume(rawVolume: number | undefined): number {
  if (typeof rawVolume !== 'number' || Number.isNaN(rawVolume)) return 1;
  if (rawVolume > 1) {
    return Math.max(0, Math.min(1, rawVolume / 100));
  }
  return Math.max(0, Math.min(1, rawVolume));
}

function selectPreferredVoice(
  voices: SpeechSynthesisVoice[],
  lang?: string,
  voiceName?: string,
): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;
  if (voiceName) {
    const exact = voices.find((v) => v.name === voiceName);
    if (exact) return exact;
  }
  if (lang) {
    const lowerLang = lang.toLowerCase();
    const byExactLang = voices.find((v) => v.lang.toLowerCase() === lowerLang);
    if (byExactLang) return byExactLang;
    const prefix = lowerLang.split('-')[0];
    const byPrefix = voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
    if (byPrefix) return byPrefix;
  }
  return (
    voices.find((v) => v.lang.toLowerCase().startsWith('en') && v.localService) ??
    voices.find((v) => v.lang.toLowerCase().startsWith('en')) ??
    voices[0]
  );
}

export function speakPrompt(
  text: string,
  audioEnabled: boolean,
  interrupt = true,
  options?: SpeakPromptOptions,
): SpeakPromptResult {
  if (!audioEnabled) return { started: false, reason: 'disabled' };
  const trimmed = text.trim();
  if (!trimmed) return { started: false, reason: 'empty' };
  if (!isSpeechSynthesisSupported()) {
    options?.onError?.('Speech playback is not supported in this browser.');
    return { started: false, reason: 'unsupported' };
  }

  const generation = ++activeSpeechGeneration;

  try {
    if (interrupt) {
      window.speechSynthesis.cancel();
    }
    const utterance = new SpeechSynthesisUtterance(trimmed);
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
      if (generation !== activeSpeechGeneration) return;
      if (typeof event.charIndex === 'number' && event.charIndex >= 0) {
        options?.onWordBoundary?.(event.charIndex, event.charLength);
      }
    };

    utterance.onend = () => {
      if (generation !== activeSpeechGeneration) return;
      options?.onEnd?.();
    };

    utterance.onerror = (event: SpeechSynthesisErrorEvent) => {
      if (generation !== activeSpeechGeneration) return;
      const errCode = event?.error || 'unknown';
      if (errCode === 'canceled' || errCode === 'interrupted') return;
      options?.onError?.(`Audio playback could not finish (${errCode}).`);
    };

    window.speechSynthesis.speak(utterance);
    return { started: true };
  } catch {
    options?.onError?.('Unable to start spoken audio playback.');
    return { started: false, reason: 'playback_error' };
  }
}

export function stopSpeech(): void {
  activeSpeechGeneration += 1;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore errors in headless/sandbox environments
  }
}
