/**
 * Sensory-safe Web Audio API chime synthesizer for PPDK learners.
 * Uses warm sine + soft triangle overtones on a major pentatonic scale without harsh transients.
 * Strictly silent when Calm Mode is active or celebration sounds are disabled.
 */
class SensorySafeSoundSynthesizer {
  private ctx: AudioContext | null = null;

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    return this.ctx;
  }

  /** Unlock and resume Web Audio inside a user gesture (essential for Safari / iOS / Chrome autoplay policy). */
  unlock(): void {
    try {
      const ctx = this.getContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
    } catch {
      // Ignore audio errors in headless test environments
    }
  }

  private scheduleNote(
    ctx: AudioContext,
    freq: number,
    startTimeOffset: number,
    duration: number,
    peakGain: number,
    withHarmonic = false,
  ): void {
    const now = ctx.currentTime + startTimeOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    // Gentle attack and smooth exponential decay to avoid startle reflex
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.03);

    if (withHarmonic) {
      const harmonic = ctx.createOscillator();
      const hGain = ctx.createGain();
      harmonic.type = 'triangle';
      harmonic.frequency.setValueAtTime(freq * 2, now);
      hGain.gain.setValueAtTime(0.0001, now);
      hGain.gain.exponentialRampToValueAtTime(peakGain * 0.22, now + 0.025);
      hGain.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.72);
      harmonic.connect(hGain);
      hGain.connect(ctx.destination);
      harmonic.start(now);
      harmonic.stop(now + duration * 0.75 + 0.02);
    }
  }

  private playSequence(
    notes: Array<{
      freq: number;
      offset: number;
      duration: number;
      gain: number;
      harmonic?: boolean;
    }>,
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const trigger = () => {
      for (const n of notes) {
        this.scheduleNote(ctx, n.freq, n.offset, n.duration, n.gain, Boolean(n.harmonic));
      }
    };

    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(trigger)
        .catch(() => {});
      return;
    }

    trigger();
  }

  /** Warm ascending celebration chime for completing an activity (C5 -> E5 -> G5 -> C6 chord) */
  playCelebrationChime(enabled: boolean): void {
    if (!enabled) return;
    try {
      this.playSequence([
        { freq: 523.25, offset: 0, duration: 0.36, gain: 0.17, harmonic: true }, // C5
        { freq: 659.25, offset: 0.1, duration: 0.38, gain: 0.17, harmonic: true }, // E5
        { freq: 783.99, offset: 0.2, duration: 0.44, gain: 0.18, harmonic: true }, // G5
        { freq: 1046.5, offset: 0.31, duration: 0.62, gain: 0.2, harmonic: true }, // C6
        { freq: 523.25, offset: 0.31, duration: 0.58, gain: 0.09 }, // Warm C5 pad
      ]);
    } catch {
      // Ignore audio errors in headless test environments
    }
  }

  /** Soft ascending pentatonic chime for star rewards and correct answers (C5 -> E5 -> G5) */
  playStarChime(enabled: boolean): void {
    if (!enabled) return;
    try {
      this.playSequence([
        { freq: 523.25, offset: 0, duration: 0.32, gain: 0.15, harmonic: true }, // C5
        { freq: 659.25, offset: 0.1, duration: 0.35, gain: 0.16, harmonic: true }, // E5
        { freq: 783.99, offset: 0.2, duration: 0.45, gain: 0.17, harmonic: true }, // G5
      ]);
    } catch {
      // Ignore audio errors in headless test environments
    }
  }

  /** Warm celebration chord when a new sticker is unlocked */
  playStickerUnlockChime(enabled: boolean): void {
    if (!enabled) return;
    try {
      this.playSequence([
        { freq: 523.25, offset: 0, duration: 0.38, gain: 0.16, harmonic: true }, // C5
        { freq: 659.25, offset: 0.09, duration: 0.4, gain: 0.17, harmonic: true }, // E5
        { freq: 783.99, offset: 0.18, duration: 0.46, gain: 0.18, harmonic: true }, // G5
        { freq: 1046.5, offset: 0.28, duration: 0.65, gain: 0.2, harmonic: true }, // C6
        { freq: 659.25, offset: 0.28, duration: 0.55, gain: 0.09 }, // E5 chord warmth
      ]);
    } catch {
      // Ignore audio errors in headless test environments
    }
  }

  /** Gentle single bell tap when interacting with a sticker or star */
  playGentleTap(enabled: boolean): void {
    if (!enabled) return;
    try {
      this.playSequence([{ freq: 659.25, offset: 0, duration: 0.28, gain: 0.13, harmonic: true }]);
    } catch {
      // Ignore audio errors in headless test environments
    }
  }
}

export const sensorySound = new SensorySafeSoundSynthesizer();
