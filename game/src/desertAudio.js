// All sound is synthesised: basin wind, runner hum, sail snap, and brass chimes for mirrors and shrines.
export class DesertAudio {
  constructor() { this.context = null; this.muted = false; }

  /** Browsers only allow sound after a gesture; until then every call below is a quiet no-op. */
  unlock() {
    if (this.context) { if (this.context.state === 'suspended') this.context.resume().catch(() => {}); return; }
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    try { this.context = new Context(); } catch { return; }
    this.master = this.context.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.context.destination);
    this.noise = this.context.createBuffer(1, this.context.sampleRate * 2, this.context.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.windBed = this.loop('bandpass', 420, 0.7);
    this.runners = this.loop('lowpass', 210, 1.4);
    this.hum = this.context.createOscillator();
    this.humGain = this.context.createGain();
    this.hum.type = 'triangle';
    this.humGain.gain.value = 0;
    this.hum.connect(this.humGain).connect(this.master);
    this.hum.start();
  }

  loop(type, frequency, q) {
    const source = this.context.createBufferSource(), filter = this.context.createBiquadFilter(), gain = this.context.createGain();
    source.buffer = this.noise; source.loop = true;
    filter.type = type; filter.frequency.value = frequency; filter.Q.value = q;
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(this.master);
    source.start();
    return { filter, gain };
  }

  toggleMute() { this.muted = !this.muted; if (this.context) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.context.currentTime, 0.05); return this.muted; }

  update(time, speed, mounted, drifting) {
    if (!this.context) return;
    const now = this.context.currentTime, set = (param, value) => param.setTargetAtTime(value, now, 0.12);
    set(this.windBed.gain.gain, 0.055 + 0.03 * Math.sin(time * 0.6) + Math.min(0.12, speed * 0.004));
    set(this.windBed.filter.frequency, 380 + 160 * Math.sin(time * 0.37) + speed * 16);
    set(this.runners.gain.gain, mounted ? Math.min(0.3, speed * 0.011) * (drifting ? 1.7 : 1) : 0);
    set(this.runners.filter.frequency, 160 + speed * 14 + (drifting ? 500 : 0));
    set(this.humGain.gain, mounted ? Math.min(0.05, speed * 0.002) : 0);
    set(this.hum.frequency, 58 + speed * 3.2);
  }

  burst(frequency, length, volume) {
    if (!this.context) return;
    const now = this.context.currentTime, source = this.context.createBufferSource(), filter = this.context.createBiquadFilter(), gain = this.context.createGain();
    source.buffer = this.noise;
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(frequency, now);
    filter.frequency.exponentialRampToValueAtTime(frequency * 0.35, now + length);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + length);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(now, 0, length);
  }

  chime(root, volume = 0.16, steps = [1, 1.5, 2, 2.67]) {
    if (!this.context) return;
    steps.forEach((step, i) => [1, 2.76, 5.4].forEach((partial, k) => {
      const at = this.context.currentTime + i * 0.13, tone = this.context.createOscillator(), gain = this.context.createGain(), length = 2.6 / (k + 1);
      tone.frequency.value = root * step * partial;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(volume / (k * 2 + 1), at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
      tone.connect(gain).connect(this.master);
      tone.start(at); tone.stop(at + length);
    }));
  }

  sailSnap() { this.burst(1500, 0.22, 0.5); }
  impact() { this.burst(240, 0.3, 0.7); }
  mark(kind) {
    if (kind === 'mirror') this.chime(196, 0.2);
    else if (kind === 'shrine') this.chime(294, 0.14, [1, 1.2, 1.5, 1.8]);
    else if (kind === 'cairn') this.chime(392, 0.1, [1, 1.5]);
    else if (kind === 'thermal') this.burst(700, 0.7, 0.35);
    else if (kind === 'fall') this.burst(120, 0.8, 0.9);
    else this.chime(523, 0.05, [1]);
  }
}
