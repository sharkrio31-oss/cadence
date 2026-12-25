import type { KeyboardSoundProfile } from '@/types';

/**
 * Original procedural Web Audio tactile keyboard sound synthesizer.
 * Zero third-party samples or licensing issues.
 */
class KeyboardSoundSynth {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      // Pre-generate 80ms white noise burst once
      const len = Math.floor(this.ctx.sampleRate * 0.08);
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  play(profile: KeyboardSoundProfile, volume: number) {
    if (profile === 'off' || volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuf) return;

    const now = ctx.currentTime;
    const gainMaster = Math.min(1, Math.max(0, volume));

    if (profile === 'office') {
      // Soft dampened membrane/tactile thock
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'triangle';
      const pitch = 135 + Math.random() * 28;
      osc.frequency.setValueAtTime(pitch, now);
      osc.frequency.exponentialRampToValueAtTime(62, now + 0.032);
      oscGain.gain.setValueAtTime(0.22 * gainMaster, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      osc.connect(oscGain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.05);

      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400 + Math.random() * 450, now);
      filter.Q.setValueAtTime(2.2, now);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.09 * gainMaster, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
      noise.connect(filter).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.032);
    } else if (profile === 'retro') {
      // Crisp mechanical click-clack (buckling spring inspired)
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(920 + Math.random() * 240, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.018);
      og.gain.setValueAtTime(0.11 * gainMaster, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
      osc.connect(og).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.026);

      const thump = ctx.createOscillator();
      const tg = ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(170 + Math.random() * 20, now);
      thump.frequency.exponentialRampToValueAtTime(75, now + 0.038);
      tg.gain.setValueAtTime(0.2 * gainMaster, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      thump.connect(tg).connect(ctx.destination);
      thump.start(now);
      thump.stop(now + 0.05);

      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(2200 + Math.random() * 700, now);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.16 * gainMaster, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
      noise.connect(filter).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.026);
    }
  }
}

export const soundSynth = new KeyboardSoundSynth();
