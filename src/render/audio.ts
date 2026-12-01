import type { CollisionEvent } from '../sim/types';

class SpaceAudio {
  private ctx: AudioContext | null = null;
  enabled = true;

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  playImpact(ev: CollisionEvent): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Log-scaled intensity from kinetic energy (1e22 .. 1e35 J)
    const energyLog = Math.log10(Math.max(ev.kineticEnergy, 1e18));
    const intensity = Math.min(1, Math.max(0.2, (energyLog - 20) / 14));

    // Sub-bass seismic boom
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = ev.regime === 'tidal_shred' ? 'triangle' : 'sine';
    const baseFreq = ev.regime === 'supercatastrophic' ? 58 : 75;
    osc.frequency.setValueAtTime(baseFreq + intensity * 40, now);
    osc.frequency.exponentialRampToValueAtTime(22, now + 0.9 + intensity * 0.7);

    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(0.28 * intensity, now + 0.02);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 1.1 + intensity * 0.7);

    osc.connect(oscGain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 1.9);

    // Filtered debris noise burst
    const len = Math.floor(ctx.sampleRate * (0.45 + intensity * 0.55));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.32));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(ev.regime === 'tidal_shred' ? 1800 : 850 + intensity * 900, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 0.7);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.18 * intensity, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);

    noise.connect(filter).connect(nGain).connect(ctx.destination);
    noise.start(now);
  }
}

export const spaceAudio = new SpaceAudio();
