/**
 * Sensory-safe Web Audio API chime synthesizer for PPDK learners.
 * Uses warm low-frequency sine waves (pentatonic scale) without harsh high transients.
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
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(freq: number, startTimeOffset: number, duration: number, peakGain = 0.12): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + startTimeOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    // Gentle attack and smooth decay to avoid startle reflex
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** Soft ascending pentatonic chime for star rewards (C5 -> E5 -> G5) */
  playStarChime(enabled: boolean): void {
    if (!enabled) return;
    try {
      this.playTone(523.25, 0, 0.35, 0.11); // C5
      this.playTone(659.25, 0.11, 0.38, 0.11); // E5
      this.playTone(783.99, 0.22, 0.45, 0.12); // G5
    } catch {
      // Ignore audio errors in headless test environments
    }
  }

  /** Warm celebration chord when a new sticker is unlocked */
  playStickerUnlockChime(enabled: boolean): void {
    if (!enabled) return;
    try {
      this.playTone(523.25, 0, 0.4, 0.1); // C5
      this.playTone(659.25, 0.09, 0.4, 0.1); // E5
      this.playTone(783.99, 0.18, 0.45, 0.11); // G5
      this.playTone(1046.5, 0.28, 0.55, 0.12); // C6
    } catch {
      // Ignore audio errors in headless test environments
    }
  }

  /** Gentle single bell tap when interacting with a sticker or star */
  playGentleTap(enabled: boolean): void {
    if (!enabled) return;
    try {
      this.playTone(659.25, 0, 0.28, 0.09); // E5
    } catch {
      // Ignore audio errors in headless test environments
    }
  }
}

export const sensorySound = new SensorySafeSoundSynthesizer();
