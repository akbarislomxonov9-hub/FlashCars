export class RacingAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;
  private screechGain: GainNode | null = null;
  private nitroGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private volume = 0.45;
  private initialized = false;

  public unlock() {
    if (this.initialized) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);

      // Build shared white/pink noise buffer
      const bufSize = this.ctx.sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      let b0 = 0;
      for (let i = 0; i < bufSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99 * b0 + white * 0.04;
        data[i] = white * 0.55 + b0 * 0.45;
      }

      // Dual-oscillator sport engine synthesis
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 320;
      this.engineFilter.Q.value = 2.6;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 65;

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 130;

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc1.start();
      this.engineOsc2.start();

      // Turbo whine
      this.turboOsc = this.ctx.createOscillator();
      this.turboOsc.type = 'sine';
      this.turboOsc.frequency.value = 700;
      this.turboGain = this.ctx.createGain();
      this.turboGain.gain.value = 0;
      this.turboOsc.connect(this.turboGain);
      this.turboGain.connect(this.masterGain);
      this.turboOsc.start();

      // Tire screech loop
      const screechSrc = this.ctx.createBufferSource();
      screechSrc.buffer = this.noiseBuffer;
      screechSrc.loop = true;
      const screechBand = this.ctx.createBiquadFilter();
      screechBand.type = 'bandpass';
      screechBand.frequency.value = 1650;
      screechBand.Q.value = 6.5;
      this.screechGain = this.ctx.createGain();
      this.screechGain.gain.value = 0;
      screechSrc.connect(screechBand);
      screechBand.connect(this.screechGain);
      this.screechGain.connect(this.masterGain);
      screechSrc.start();

      // Nitro whoosh loop
      const nitroSrc = this.ctx.createBufferSource();
      nitroSrc.buffer = this.noiseBuffer;
      nitroSrc.loop = true;
      const nitroLP = this.ctx.createBiquadFilter();
      nitroLP.type = 'lowpass';
      nitroLP.frequency.value = 950;
      this.nitroGain = this.ctx.createGain();
      this.nitroGain.gain.value = 0;
      nitroSrc.connect(nitroLP);
      nitroLP.connect(this.nitroGain);
      this.nitroGain.connect(this.masterGain);
      nitroSrc.start();

      // Rain ambience loop
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = this.noiseBuffer;
      rainSrc.loop = true;
      const rainHP = this.ctx.createBiquadFilter();
      rainHP.type = 'highpass';
      rainHP.frequency.value = 1100;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      rainSrc.connect(rainHP);
      rainHP.connect(this.rainGain);
      this.rainGain.connect(this.masterGain);
      rainSrc.start();

      this.initialized = true;
    } catch {
      // AudioContext blocked or unavailable
    }
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
  }

  public updateDriving(
    active: boolean,
    speedRatio: number,
    throttle: number,
    driftAmount: number,
    nitroActive: boolean,
    raining: boolean,
  ) {
    if (!this.initialized || !this.ctx) return;
    const t = this.ctx.currentTime;

    if (!active) {
      this.engineGain?.gain.setTargetAtTime(0, t, 0.12);
      this.turboGain?.gain.setTargetAtTime(0, t, 0.12);
      this.screechGain?.gain.setTargetAtTime(0, t, 0.1);
      this.nitroGain?.gain.setTargetAtTime(0, t, 0.1);
      this.rainGain?.gain.setTargetAtTime(raining ? 0.03 : 0, t, 0.3);
      return;
    }

    // Virtual 6-speed gear RPM curve
    const gearFloat = Math.min(5.99, speedRatio * 5.6);
    const gearFrac = gearFloat - Math.floor(gearFloat);
    const rpmNorm = 0.25 + gearFrac * 0.75 * (0.65 + speedRatio * 0.35);

    const baseFreq = 58 + rpmNorm * 145 + (nitroActive ? 28 : 0);
    this.engineOsc1?.frequency.setTargetAtTime(baseFreq, t, 0.04);
    this.engineOsc2?.frequency.setTargetAtTime(baseFreq * 1.98, t, 0.04);
    this.engineFilter?.frequency.setTargetAtTime(280 + rpmNorm * 950 + throttle * 420, t, 0.06);
    this.engineGain?.gain.setTargetAtTime(0.08 + throttle * 0.08 + speedRatio * 0.06, t, 0.06);

    this.turboOsc?.frequency.setTargetAtTime(650 + speedRatio * 1350 + (nitroActive ? 550 : 0), t, 0.08);
    this.turboGain?.gain.setTargetAtTime(throttle * speedRatio * 0.025 + (nitroActive ? 0.035 : 0), t, 0.08);

    this.screechGain?.gain.setTargetAtTime(Math.min(0.14, driftAmount * 0.13), t, 0.05);
    this.nitroGain?.gain.setTargetAtTime(nitroActive ? 0.16 : 0, t, 0.08);
    this.rainGain?.gain.setTargetAtTime(raining ? 0.055 : 0, t, 0.3);
  }

  public playTone(freq: number, duration = 0.14, type: OscillatorType = 'triangle', gainVal = 0.14) {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  public playCountdown(go: boolean) {
    this.playTone(go ? 880 : 440, go ? 0.35 : 0.18, 'triangle', 0.2);
  }

  public playImpact(strength = 0.7) {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.18);
    g.gain.setValueAtTime(Math.min(0.26, 0.1 + strength * 0.15), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.22);
  }

  public playCrash(intensity = 1) {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const clamped = Math.max(0.35, Math.min(1.4, intensity));

    // Heavy sub-bass chassis boom
    const boom = this.ctx.createOscillator();
    const boomGain = this.ctx.createGain();
    boom.type = 'sawtooth';
    boom.frequency.setValueAtTime(95, t);
    boom.frequency.exponentialRampToValueAtTime(22, t + 0.42);
    boomGain.gain.setValueAtTime(0.32 * clamped, t);
    boomGain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    boom.connect(boomGain);
    boomGain.connect(this.masterGain);
    boom.start(t);
    boom.stop(t + 0.48);

    // Metallic crunch / glass & panel noise burst
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(920, t);
      bp.frequency.exponentialRampToValueAtTime(280, t + 0.55);
      bp.Q.value = 1.4;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.36 * clamped, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.masterGain);
      noise.start(t);
      noise.stop(t + 0.62);

      // Delayed high-frequency scraping / debris rattle
      const rattle = this.ctx.createBufferSource();
      rattle.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2100, t + 0.08);
      const rGain = this.ctx.createGain();
      rGain.gain.setValueAtTime(0.001, t);
      rGain.gain.linearRampToValueAtTime(0.18 * clamped, t + 0.09);
      rGain.gain.exponentialRampToValueAtTime(0.001, t + 0.52);
      rattle.connect(hp);
      hp.connect(rGain);
      rGain.connect(this.masterGain);
      rattle.start(t + 0.06);
      rattle.stop(t + 0.56);
    }

    // Brief metallic clang harmonic
    const clang = this.ctx.createOscillator();
    const clangGain = this.ctx.createGain();
    clang.type = 'square';
    clang.frequency.setValueAtTime(310 + Math.random() * 90, t);
    clang.frequency.exponentialRampToValueAtTime(118, t + 0.24);
    clangGain.gain.setValueAtTime(0.1 * clamped, t);
    clangGain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    clang.connect(clangGain);
    clangGain.connect(this.masterGain);
    clang.start(t);
    clang.stop(t + 0.28);
  }

  public playCoin() {
    this.playTone(740, 0.09, 'sine', 0.12);
    setTimeout(() => this.playTone(987, 0.16, 'sine', 0.12), 75);
  }

  public playVictory() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      setTimeout(() => this.playTone(f, 0.28, 'triangle', 0.15), i * 115);
    });
  }

  public dispose() {
    try {
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.initialized = false;
  }
}
