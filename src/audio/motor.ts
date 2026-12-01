import { midiHz, notasNoPasso, stepSeconds, TRILHA, type Nota } from './sequenciador';

/**
 * Áudio do Z++: tudo sintetizado com a Web Audio API, sem arquivos.
 * O contexto só nasce no primeiro gesto do jogador (regra dos navegadores).
 */
export class Motor {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private noise!: AudioBuffer;
  private wall: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private hum: { gain: GainNode; osc: OscillatorNode; osc2: OscillatorNode } | null = null;
  private ball: { gain: GainNode; osc: OscillatorNode } | null = null;
  private nextStepTime = 0;
  private step = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  intensidade = 0;
  sfxOn = true;
  musicOn = true;

  get now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  get ready(): boolean {
    return this.ctx !== null;
  }

  /** Chamar num gesto do jogador (tecla). Idempotente. */
  start(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(comp);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = this.sfxOn ? 0.7 : 0;
    this.sfxBus.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.musicOn ? 0.32 : 0;
    this.musicBus.connect(this.master);

    // Um segundo de ruído branco, reaproveitado por todos os sons de ruído.
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    let s = 12345;
    for (let i = 0; i < data.length; i++) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      data[i] = (s / 0x3fffffff) - 1;
    }
    this.setupLoops();
    this.nextStepTime = ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 25);
  }

  /** A aba perdeu o foco: tudo para; volta quando ela volta. */
  setPaused(paused: boolean): void {
    if (!this.ctx) return;
    if (paused) void this.ctx.suspend();
    else {
      void this.ctx.resume();
      this.nextStepTime = this.ctx.currentTime + 0.1;
    }
  }

  toggleSfx(): boolean {
    this.sfxOn = !this.sfxOn;
    if (this.ctx) this.sfxBus.gain.setTargetAtTime(this.sfxOn ? 0.7 : 0, this.ctx.currentTime, 0.02);
    return this.sfxOn;
  }

  toggleMusic(): boolean {
    this.musicOn = !this.musicOn;
    if (this.ctx) this.musicBus.gain.setTargetAtTime(this.musicOn ? 0.32 : 0, this.ctx.currentTime, 0.05);
    return this.musicOn;
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    void this.ctx?.close();
    this.ctx = null;
  }

  // ---------- blocos de som ----------

  /** Tom com envelope curto; `to` desliza a frequência. */
  tone(freq: number, dur: number, o: { type?: OscillatorType; vol?: number; to?: number; at?: number; bus?: 'sfx' | 'music'; attack?: number } = {}): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = o.at ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = o.type ?? 'square';
    osc.frequency.setValueAtTime(freq, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    const vol = o.vol ?? 0.2;
    const atk = o.attack ?? 0.004;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(o.bus === 'music' ? this.musicBus : this.sfxBus);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /** Rajada de ruído filtrado. */
  burst(dur: number, freq: number, o: { vol?: number; q?: number; type?: BiquadFilterType; to?: number; at?: number; bus?: 'sfx' | 'music' } = {}): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = o.at ?? ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = o.type ?? 'lowpass';
    f.frequency.setValueAtTime(freq, t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    f.Q.value = o.q ?? 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(o.vol ?? 0.3, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(o.bus === 'music' ? this.musicBus : this.sfxBus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  private setupLoops(): void {
    const ctx = this.ctx!;
    // Deslize na parede: ruído contínuo, volume pela velocidade.
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1800;
    filter.Q.value = 1.2;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.sfxBus);
    src.start();
    this.wall = { gain, filter };

    // Zumbido dos drones: duas serras levemente desafinadas, abafadas.
    const hg = ctx.createGain();
    hg.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 600;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc.type = osc2.type = 'sawtooth';
    osc.frequency.value = 110;
    osc2.frequency.value = 111.5;
    osc.connect(lp);
    osc2.connect(lp);
    lp.connect(hg).connect(this.sfxBus);
    osc.start();
    osc2.start();
    this.hum = { gain: hg, osc, osc2 };

    // Death ball: um grave que oscila.
    const bg = ctx.createGain();
    bg.gain.value = 0;
    const bo = ctx.createOscillator();
    bo.type = 'triangle';
    bo.frequency.value = 70;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 12;
    lfo.connect(lfoGain).connect(bo.frequency);
    bo.connect(bg).connect(this.sfxBus);
    bo.start();
    lfo.start();
    this.ball = { gain: bg, osc: bo };
  }

  /** Sons contínuos, atualizados a cada passo. */
  setLoops(o: { wall: number; drone: number; droneSpeed: number; ball: number }): void {
    const ctx = this.ctx;
    if (!ctx || !this.wall || !this.hum || !this.ball) return;
    const t = ctx.currentTime;
    this.wall.gain.gain.setTargetAtTime(o.wall * 0.22, t, 0.03);
    this.wall.filter.frequency.setTargetAtTime(1200 + o.wall * 1600, t, 0.05);
    this.hum.gain.gain.setTargetAtTime(o.drone * 0.07, t, 0.08);
    this.hum.osc.frequency.setTargetAtTime(100 + o.droneSpeed * 40, t, 0.1);
    this.hum.osc2.frequency.setTargetAtTime(101.5 + o.droneSpeed * 40, t, 0.1);
    this.ball.gain.gain.setTargetAtTime(o.ball * 0.12, t, 0.08);
  }

  // ---------- música ----------

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const dt = stepSeconds(TRILHA);
    while (this.nextStepTime < ctx.currentTime + 0.12) {
      for (const n of notasNoPasso(TRILHA, this.step, this.intensidade)) this.playNote(n, this.nextStepTime, dt);
      this.nextStepTime += dt;
      this.step++;
    }
  }

  private playNote(n: Nota, at: number, dt: number): void {
    const dur = n.passos * dt;
    switch (n.voz) {
      case 'pad':
        this.tone(midiHz(n.midi), dur * 0.98, { type: 'triangle', vol: 0.05 * n.vel, at, bus: 'music', attack: 0.4 });
        break;
      case 'baixo':
        this.tone(midiHz(n.midi), dur * 0.9, { type: 'triangle', vol: 0.32 * n.vel, at, bus: 'music', attack: 0.01 });
        break;
      case 'arpejo':
        this.tone(midiHz(n.midi), dur * 1.6, { type: 'square', vol: 0.045 * n.vel, at, bus: 'music' });
        break;
      case 'chimbal':
        this.burst(0.05, 7000, { type: 'highpass', vol: 0.09 * n.vel, at, bus: 'music' });
        break;
      case 'bumbo':
        this.tone(120, 0.18, { type: 'sine', vol: 0.5, to: 40, at, bus: 'music' });
        break;
    }
  }
}
