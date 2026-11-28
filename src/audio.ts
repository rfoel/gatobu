// Som feito na hora com Web Audio: efeitos (peixinho, troca de faixa, batida) e um batuque de samba de fundo
// (surdo, tamborim, ganzá e um baixinho). Nada de arquivo de áudio.

const KEY = 'gatobu:mute';

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private noise!: AudioBuffer;
  private nextStep = 0;
  private step = 0;
  private playing = false;
  private timer: number | null = null;
  muted = (() => {
    try {
      return localStorage.getItem(KEY) === '1';
    } catch {
      return false;
    }
  })();

  /** Precisa de um gesto do usuário (clique, toque, tecla). */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.32;
    this.musicBus.connect(this.master);
    const len = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  setMuted(m: boolean) {
    this.muted = m;
    try {
      localStorage.setItem(KEY, m ? '1' : '0');
    } catch {
      /* sem armazenamento: só não lembra */
    }
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, at = 0, slideTo?: number, dest?: AudioNode) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest ?? this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private hiss(dur: number, vol: number, filter: BiquadFilterType, freq: number, at = 0, sweepTo?: number, dest?: AudioNode, q = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + at;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(freq, t);
    f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(dest ?? this.master);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  }

  private fishCombo = 0;
  private fishAt = 0;
  fish() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.fishCombo = now - this.fishAt < 0.5 ? Math.min(this.fishCombo + 1, 7) : 0;
    this.fishAt = now;
    const base = 880 * Math.pow(2, [0, 2, 4, 5, 7, 9, 11, 12][this.fishCombo] / 12);
    this.tone(base, 0.09, 'triangle', 0.18);
    this.tone(base * 1.5, 0.12, 'sine', 0.12, 0.05);
  }
  whoosh() {
    this.hiss(0.18, 0.12, 'bandpass', 600, 0, 2400, undefined, 1.5);
  }
  up() {
    this.hiss(0.25, 0.1, 'bandpass', 500, 0, 1800, undefined, 2);
    this.tone(220, 0.2, 'sine', 0.08, 0, 330);
  }
  down() {
    this.hiss(0.25, 0.1, 'bandpass', 1800, 0, 400, undefined, 2);
  }
  bump() {
    this.tone(140, 0.18, 'square', 0.12, 0, 70);
    this.hiss(0.12, 0.2, 'lowpass', 900);
  }
  crash() {
    this.tone(180, 0.5, 'sawtooth', 0.14, 0, 40);
    this.hiss(0.5, 0.35, 'lowpass', 1500, 0, 200);
    // "miau!"
    this.tone(700, 0.3, 'triangle', 0.12, 0.12, 1050);
    this.tone(1050, 0.25, 'triangle', 0.1, 0.4, 600);
  }
  power() {
    [0, 4, 7, 12].forEach((n, i) => this.tone(660 * Math.pow(2, n / 12), 0.14, 'triangle', 0.15, i * 0.07));
  }
  start() {
    [0, 7, 12].forEach((n, i) => this.tone(440 * Math.pow(2, n / 12), 0.12, 'square', 0.06, i * 0.08));
  }

  // ---------- batuque ----------

  private readonly bpm = 104;
  startMusic() {
    if (!this.ctx || this.playing) return;
    this.playing = true;
    this.nextStep = this.ctx.currentTime + 0.1;
    this.step = 0;
    this.musicBus.gain.setTargetAtTime(0.32, this.ctx.currentTime, 0.2);
    const tick = () => {
      if (!this.ctx || !this.playing) return;
      const sixteenth = 60 / this.bpm / 4;
      while (this.nextStep < this.ctx.currentTime + 0.15) {
        this.beat(this.step, this.nextStep - this.ctx.currentTime);
        this.nextStep += sixteenth * (this.step % 2 ? 0.92 : 1.08); // um pouco de suingue
        this.step = (this.step + 1) % 64;
      }
      this.timer = window.setTimeout(tick, 40);
    };
    tick();
  }
  stopMusic() {
    this.playing = false;
    if (this.timer) clearTimeout(this.timer);
    if (this.ctx) this.musicBus.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.15);
  }

  private beat(i: number, at: number) {
    const bus = this.musicBus;
    const s = i % 16;
    // surdo: marcação no 2 (forte) e resposta no 1
    if (s === 8) this.tone(70, 0.35, 'sine', 0.55, at, 48, bus);
    if (s === 0) this.tone(82, 0.22, 'sine', 0.3, at, 60, bus);
    // ganzá: todas as semicolcheias, acento nas pares
    this.hiss(0.05, s % 4 === 0 ? 0.09 : 0.045, 'highpass', 6000, at, undefined, bus);
    // tamborim: teleco-teco
    const tam = [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0];
    if (tam[s]) this.tone(1250, 0.05, 'square', 0.035, at, 900, bus);
    // baixo: I – V de cavaquinho imaginário
    const bar = Math.floor(i / 16) % 4;
    const root = [55, 55 * 1.5, 55 * 1.335, 55 * 1.5][bar];
    if (s === 0 || s === 6 || s === 10) this.tone(root * (s === 6 ? 1.5 : 1), 0.22, 'triangle', 0.16, at, undefined, bus);
    // acorde picado (cavaco) no contratempo
    if (s === 2 || s === 7 || s === 11 || s === 14) {
      for (const k of [2, 2.52, 3])
        this.tone(root * 4 * k * 0.5, 0.07, 'triangle', 0.025, at, undefined, bus);
    }
  }
}
