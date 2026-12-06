// O jogo na tela: o urubu voa parado em z = 0 e a rua (grupo `world`) anda para +z; tudo que está à frente tem z
// negativo. A corrida em si (fileiras, colisão, peixinhos) é a Sim (src/sim.ts), em passos fixos de 1/60 s; aqui
// só se desenha o que ela decide, mais o cenário (que não mexe na corrida), a câmera, a hora do dia e a chuva.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Sound } from './audio';
import * as P from './props';
import { Rider } from './rider';
import type { Hint, Power } from './rules';
import type { Look } from './shop';
import { AHEAD, type Input, LANES, MAGNET_TIME, type RunStats, Sim, type SimObstacle, type SimPickup, STEP, Y_MID } from './sim';
import { asphalt } from './textures';
import { obstacleOf } from './fase';
import { THEMES, type Theme, type ThemeId } from './themes';
import { cel, col, mesh } from './toon';

export { LANES };
export type { RunStats as Stats };

/** Quanto da rua fica para trás: a câmera do menu olha para trás, então a rua continua até sumir na névoa. */
const BEHIND = 105;
const FOG_PLAY = { near: 55, far: AHEAD - 5 };
const FOG_MENU = { near: 22, far: BEHIND - 8 };

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);

// ---------- hora do dia ----------

export type TimeOfDay = 'dia' | 'entardecer' | 'noite';

interface Mood {
  /** Céu (fundo da página, atrás do canvas transparente) e névoa. */
  sky: string;
  fog: number;
  hemi: [number, number, number];
  sun: [number, number];
  env: number;
  /** Postes acesos e faróis brilhando. */
  lights: boolean;
  clouds: number;
}
const MOODS: Record<TimeOfDay, Mood> = {
  dia: { sky: 'linear-gradient(#6fb9e0 0%, #a9d8ec 45%, #dcecec 70%)', fog: 0xdcecec, hemi: [0xfff1dc, 0xb7c3d8, 1.25], sun: [0xfff0d0, 2.3], env: 0.12, lights: false, clouds: 1 },
  entardecer: { sky: 'linear-gradient(#5a6fb0 0%, #e8907a 45%, #f6c88a 70%)', fog: 0xf0c49a, hemi: [0xffd2b0, 0x8a7aa0, 1.1], sun: [0xffb070, 2.0], env: 0.1, lights: true, clouds: 1 },
  noite: { sky: 'linear-gradient(#0f1838 0%, #23305c 50%, #3a4570 75%)', fog: 0x2a3560, hemi: [0x8ea0d8, 0x30304a, 0.85], sun: [0xb8c8ff, 0.7], env: 0.06, lights: true, clouds: 0.25 },
};

/** Pela hora de Brasília: dia das 6h às 17h, entardecer até as 19h, depois noite. */
export function timeOfDayNow(): TimeOfDay {
  const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hourCycle: 'h23' }).format(Date.now()));
  return h >= 6 && h < 17 ? 'dia' : h >= 17 && h < 19 ? 'entardecer' : 'noite';
}

// ---------- o que está na rua ----------

interface Deco {
  obj: THREE.Object3D;
  /** z local da ponta mais perto do jogador. */
  near: number;
  sway?: THREE.Object3D[];
}
interface Obst extends Deco {
  sim: SimObstacle;
}
interface Pick {
  obj: THREE.Object3D;
  sim: SimPickup;
  taken: boolean;
  /** Animação depois de pego (0 → 1). */
  gone: number;
  phase: number;
}

export type Phase = 'menu' | 'play' | 'crash' | 'over';

export interface RunOptions {
  /** Semente do percurso (o servidor manda; o desafio do dia usa a mesma para todos). */
  seed: number;
  /** Primeira corrida: três fileiras que ensinam os gestos. */
  tutorial: boolean;
  /** Começa de capacete (da lojinha). */
  helmet?: boolean;
}

/** O que o servidor precisa para refazer a corrida. */
export interface RunRecord {
  seed: number;
  tutorial: boolean;
  steps: number;
  inputs: [number, Input][];
}

export interface GameHooks {
  onFish(total: number): void;
  /** Comando aceito (troca de faixa, sobe, rasante) ou barrado (não dá para ir para lá). */
  onMove(ok: boolean): void;
  onPower(kind: Power): void;
  onStumble(): void;
  /** Batida que acaba a corrida (o fim vem 1,3 s depois, em onOver). */
  onCrash(): void;
  onMagnet(left: number, total: number): void;
  /** Capacete pego (true) ou gasto (false). */
  onShield(on: boolean): void;
  /** O capacete aguentou uma batida. */
  onSaved(): void;
  /** Dica do tutorial chegando (ou null quando passou). */
  onHint(hint: Hint | null): void;
  /** Passou pelas fileiras do tutorial. */
  onTutorialDone(): void;
  onOver(stats: RunStats, record: RunRecord): void;
}

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(58, 1, 0.1, 400);
  private world = new THREE.Group();
  private statics = new THREE.Group();
  private rider: Rider;
  private hemi!: THREE.HemisphereLight;
  private sun!: THREE.DirectionalLight;
  private road!: THREE.Mesh;
  private walks: THREE.Mesh[] = [];
  private sky = new THREE.Group();
  private hills = new THREE.Group();
  private kites: THREE.Object3D[] = [];
  private clouds: THREE.Object3D[] = [];
  private shadowBlob!: THREE.Mesh;
  private magnetGlow = P.glow(0xffd27a, 2.6);
  private shieldGlow = P.glow(0x9fd4ff, 3.2);
  private rain: THREE.LineSegments | null = null;

  private sim: Sim | null = null;
  private seed = 0;
  private tutorial = false;
  paused = false;
  /** Menos tremida e sem piscar (preferência da pessoa ou do sistema). */
  reduceMotion = false;
  private theme: Theme = THEMES.bairro;
  private themeKey: ThemeId = 'bairro';
  private mood: Mood = MOODS.dia;
  private scroll = 0;
  /** Scroll de quando a corrida começou (a Sim conta a partir de 0). */
  private scroll0 = 0;
  private acc = 0;
  private prevTravel = 0;
  private menuSpeed = 8;
  private time = 0;
  private menuY = Y_MID;
  private shake = 0;
  /** 0 = câmera do menu (de frente), 1 = atrás do urubu. */
  private camBlend = 0;

  private decos: Deco[] = [];
  private obstacles: Obst[] = [];
  private pickups: Pick[] = [];
  private byPickup = new Map<SimPickup, Pick>();
  private sideCursor: Record<-1 | 1, number> = { [-1]: BEHIND, [1]: BEHIND } as Record<-1 | 1, number>;
  private poleCursor = BEHIND;
  private flagCursor = BEHIND - 30;

  constructor(
    container: HTMLElement,
    private sound: Sound,
    private hooks: GameHooks,
    look?: Look,
  ) {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NeutralToneMapping;
    const pmrem = new THREE.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.12;
    container.appendChild(r.domElement);
    this.scene.fog = new THREE.Fog(0xdcecec, FOG_MENU.near, FOG_MENU.far);

    this.buildLights();
    this.buildStreet();
    this.buildSky();
    this.scene.add(this.world, this.statics);
    this.rider = this.makeRider(look);

    new ResizeObserver(() => this.resize(container)).observe(container);
    this.resize(container);
    this.fillScenery();
  }

  get phase(): Phase {
    return this.sim ? this.sim.phase : 'menu';
  }

  get distance(): number {
    return this.sim ? Math.floor(this.sim.distance) : 0;
  }

  // ---------- montagem ----------

  private makeRider(look?: Look): Rider {
    const rider = new Rider(look);
    // o ouro reflete o céu com força total (o resto da cena usa o reflexo fraco da cena, environmentIntensity)
    rider.root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial && o.material.userData.metal) o.material.envMap = this.scene.environment;
    });
    this.scene.add(rider.root);
    this.magnetGlow.visible = false;
    rider.root.add(this.magnetGlow);
    this.magnetGlow.position.y = 0.4;
    this.shieldGlow.visible = false;
    rider.root.add(this.shieldGlow);
    this.shieldGlow.position.y = 0.45;
    rider.setHelmet(this.sim?.shield ?? false);
    return rider;
  }

  /** Troca o visual do gato e do urubu (lojinha). */
  setLook(look: Look) {
    this.scene.remove(this.rider.root);
    this.rider = this.makeRider(look);
  }

  private buildLights() {
    this.hemi = new THREE.HemisphereLight(0xfff1dc, 0xb7c3d8, 1.25);
    this.scene.add(this.hemi);
    const sun = (this.sun = new THREE.DirectionalLight(0xfff0d0, 2.3));
    sun.position.set(-9, 18, 6);
    sun.target.position.set(0, 0, -16);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -26;
    sc.right = 26;
    sc.top = 34;
    sc.bottom = -30;
    sc.near = 1;
    sc.far = 70;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun, sun.target);
  }

  private buildStreet() {
    const L = AHEAD + BEHIND + 40;
    const zc = -L / 2 + BEHIND + 10;
    const roadTex = asphalt();
    roadTex.repeat.set(1, L / 8);
    this.road = mesh(new THREE.PlaneGeometry(6.4, L), cel({ map: roadTex }), false);
    this.road.rotation.x = -Math.PI / 2;
    this.road.position.z = zc;
    this.scene.add(this.road);
    for (const s of [-1, 1]) {
      const curb = mesh(new THREE.BoxGeometry(0.22, 0.2, L), col(0xeae6dc), false);
      curb.position.set(s * 3.3, 0.09, zc);
      this.scene.add(curb);
    }
    // sombra redonda sob o urubu (ajuda a ler a altura)
    const blob = new THREE.Mesh(
      new THREE.CircleGeometry(0.7, 24),
      new THREE.MeshBasicMaterial({ color: 0x2a1e30, transparent: true, opacity: 0.22, depthWrite: false }),
    );
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.02;
    this.shadowBlob = blob;
    this.scene.add(blob);
    this.buildThemeStreet();
  }

  /** Calçadas, chão dos lados e as peças fixas do tema. */
  private buildThemeStreet() {
    const L = AHEAD + BEHIND + 40;
    const zc = -L / 2 + BEHIND + 10;
    this.statics.clear();
    this.walks = [];
    for (const s of [-1, 1] as const) {
      const t = this.theme.walk(s).clone();
      t.needsUpdate = true;
      t.repeat.set(1.4, L / 2);
      const w = mesh(new THREE.PlaneGeometry(2.8, L), cel({ map: t }), false);
      w.rotation.x = -Math.PI / 2;
      w.position.set(s * 4.8, 0.18, zc);
      this.statics.add(w);
      this.walks.push(w);
      const back = mesh(new THREE.PlaneGeometry(60, L), col(this.theme.ground(s)), false);
      back.rotation.x = -Math.PI / 2;
      back.position.set(s * 36, 0.17, zc);
      this.statics.add(back);
    }
    for (const o of this.theme.statics?.(L, zc) ?? []) this.statics.add(o);
  }

  private buildSky() {
    this.scene.add(this.sky);
    this.sky.add(this.hills);
    this.buildHills();
    for (let i = 0; i < 9; i++) {
      const c = P.cloud();
      c.position.set(rnd(-90, 90), rnd(26, 48), rnd(-200, -90));
      c.scale.setScalar(rnd(1.2, 2.4));
      this.sky.add(c);
      this.clouds.push(c);
    }
    for (let i = 0; i < 5; i++) {
      const k = P.kite();
      const s = i % 2 ? 1 : -1;
      k.position.set(s * rnd(8, 18), rnd(11, 19), rnd(-70, -35));
      k.userData.base = k.position.clone();
      k.userData.phase = Math.random() * 10;
      k.scale.setScalar(rnd(0.9, 1.3));
      this.sky.add(k);
      this.kites.push(k);
    }
  }

  private buildHills() {
    this.hills.clear();
    for (const [x, z, r, c] of this.theme.hills ?? []) {
      const h = P.hill(r, c);
      h.position.set(x, -2, z);
      this.hills.add(h);
    }
    for (const o of this.theme.backdrop?.() ?? []) this.hills.add(o);
  }

  /** Troca de fase (só no menu): refaz calçadas, chão, morros e os prédios dos lados. */
  setTheme(id: ThemeId) {
    if (this.themeKey === id) return;
    this.themeKey = id;
    this.theme = THEMES[id];
    this.theme.reset?.([]);
    for (const d of this.decos) this.world.remove(d.obj);
    this.decos = [];
    const from = BEHIND - this.scroll;
    this.sideCursor = { [-1]: from, [1]: from } as Record<-1 | 1, number>;
    this.poleCursor = from;
    this.flagCursor = from - 30;
    this.buildThemeStreet();
    this.buildHills();
    this.fillScenery();
  }

  get themeId(): ThemeId {
    return this.themeKey;
  }

  /** Hora do dia e chuva (só desenho: não mexe na corrida). */
  setAmbience(time: TimeOfDay, rain: boolean) {
    const m = (this.mood = MOODS[time]);
    document.documentElement.style.setProperty('--sky', m.sky);
    (this.scene.fog as THREE.Fog).color.setHex(m.fog);
    this.hemi.color.setHex(m.hemi[0]);
    this.hemi.groundColor.setHex(m.hemi[1]);
    this.hemi.intensity = m.hemi[2] * (rain ? 0.85 : 1);
    this.sun.color.setHex(m.sun[0]);
    this.sun.intensity = m.sun[1] * (rain ? 0.55 : 1);
    this.scene.environmentIntensity = m.env;
    for (const c of this.clouds) c.visible = Math.random() < m.clouds;
    for (const k of this.kites) k.visible = time === 'dia' && !rain;
    if (rain && !this.rain) this.rain = this.makeRain();
    if (this.rain) this.rain.visible = rain;
    // postes já na rua: acende ou apaga
    for (const d of this.decos) if (d.obj.userData.lamp) (d.obj.userData.lamp as THREE.Object3D).visible = m.lights;
    for (const d of this.decos) for (const n of (d.obj.userData.neon as THREE.Object3D[] | undefined) ?? []) n.visible = m.lights;
    for (const o of this.obstacles) if (o.obj.userData.lamp) (o.obj.userData.lamp as THREE.Object3D).visible = m.lights;
  }

  /** Pingos de chuva: um punhado de risquinhos que cai em volta da câmera (uma malha só). */
  private makeRain(): THREE.LineSegments {
    const N = 700;
    const pos = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) {
      const x = rnd(-14, 14),
        y = rnd(0, 16),
        z = rnd(-40, 8);
      pos.set([x, y, z, x + 0.05, y - 0.7, z + 0.3], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xd8e4f0, transparent: true, opacity: 0.45, fog: false }));
    rain.frustumCulled = false;
    this.scene.add(rain);
    return rain;
  }

  private resize(container: HTMLElement) {
    const w = container.clientWidth,
      h = container.clientHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    // no celular em pé, abre o ângulo para as três faixas caberem
    this.camera.fov = w / h < 0.8 ? 74 : w / h < 1.2 ? 64 : 56;
    this.camera.updateProjectionMatrix();
  }

  // ---------- cenário ----------

  private addDeco(obj: THREE.Object3D, x: number, z: number, near: number, sway?: THREE.Object3D[]) {
    obj.position.x = x;
    obj.position.z = z;
    // néon dos prédios (os de Miami): acende junto com os postes
    const neon = obj.children.filter((c) => c.userData.neon);
    if (neon.length) {
      const lights = this.mood.lights;
      for (const n of neon) n.visible = lights;
      obj.userData.neon = neon;
    }
    this.world.add(obj);
    this.decos.push({ obj, near, sway });
  }

  /** Luz amarela na ponta de um poste ou na frente de um carro (aparece no entardecer e à noite). */
  private lamp(obj: THREE.Object3D, x: number, y: number, z: number, size: number) {
    const g = P.glow(0xffd98a, size);
    g.position.set(x, y, z);
    g.visible = this.mood.lights;
    obj.add(g);
    obj.userData.lamp = g;
  }

  private fillScenery() {
    const limit = -AHEAD - this.scroll;
    for (const s of [-1, 1] as const) {
      while (this.sideCursor[s] > limit) {
        const z0 = this.sideCursor[s];
        const b = this.theme.block(s, z0, Math.min(this.sideCursor[-1], this.sideCursor[1]));
        for (const it of b.items) this.addDeco(it.obj, it.x, z0 - b.len / 2 + it.dz, z0);
        this.sideCursor[s] = z0 - b.len;
      }
    }
    const SPAN = 16;
    while (this.poleCursor > limit) {
      const z = this.poleCursor;
      if (this.theme.poles)
        for (const s of [-1, 1] as const) {
          const p = P.pooled.pole();
          p.rotation.y = s === 1 ? Math.PI : 0;
          this.lamp(p, 1.95, 7.05, 0, 2.6);
          this.addDeco(p, s * 3.75, z, z + 1);
          const w = P.pooled.wires(SPAN);
          this.addDeco(w, s * 3.75, z, z + 1);
          if (Math.random() < 0.12) {
            const sn = P.pooled.sneakers();
            sn.position.y = 7.05 - 0.5;
            this.addDeco(sn, s * 3.75 + 0.7, z - SPAN / 2, z - SPAN / 2 + 1);
          }
        }
      this.poleCursor -= SPAN;
    }
    while (this.flagCursor > limit) {
      if (this.theme.flags && Math.random() < 0.55) this.addDeco(P.pooled.flags(13), 0, this.flagCursor, this.flagCursor + 1);
      this.flagCursor -= rnd(50, 110);
    }
  }

  // ---------- corrida ----------

  /** z local de um ponto da corrida (s metros desde o começo). */
  private zOf(s: number) {
    return -this.scroll0 - s;
  }

  private spawnObstacle(o: SimObstacle) {
    const m = obstacleOf(this.themeKey, this.theme, o.kind);
    m.obj.position.set(LANES[o.lane], 0, this.zOf(o.s));
    // faróis acesos de quem vem na sua direção
    if (o.kind === 'kombi' || o.kind === 'onibus' || o.kind === 'carrosom' || o.kind === 'moto') this.lamp(m.obj, 0, 0.9, o.len / 2 + 0.2, o.kind === 'moto' ? 1.4 : 2.4);
    this.world.add(m.obj);
    this.obstacles.push({ obj: m.obj, near: this.zOf(o.s) + o.len / 2, sim: o, sway: m.sway });
  }

  private spawnPickup(p: SimPickup) {
    const obj = p.kind === 'fish' ? P.pooled.fish() : p.kind === 'lata' ? P.pooled.can() : P.pooled.helmet();
    obj.position.set(p.x, p.y, this.zOf(p.s));
    if (p.kind !== 'fish') obj.add(P.glow(p.kind === 'lata' ? 0xffe08a : 0xbfe2ff, 2.2));
    this.world.add(obj);
    const v: Pick = { obj, sim: p, taken: false, gone: 0, phase: Math.random() * 6 };
    this.pickups.push(v);
    this.byPickup.set(p, v);
  }

  private clearRun() {
    for (const o of this.obstacles) this.world.remove(o.obj);
    for (const p of this.pickups) this.world.remove(p.obj);
    this.obstacles = [];
    this.pickups = [];
    this.byPickup.clear();
  }

  /** Limpa a rua e começa uma corrida. */
  start(opts: RunOptions) {
    this.clearRun();
    // marcos da cidade: um de cada por corrida (os que ainda estão na tela não voltam)
    this.theme.reset?.(this.decos.map((d) => d.obj.userData.landmark as string).filter(Boolean));
    this.paused = false;
    this.seed = opts.seed;
    this.tutorial = opts.tutorial;
    this.scroll0 = this.scroll;
    this.acc = 0;
    this.prevTravel = 0;
    this.rider.root.rotation.set(0, 0, 0);
    this.magnetGlow.visible = this.shieldGlow.visible = false;
    this.rider.setHelmet(false);
    const h = this.hooks;
    this.sim = new Sim(opts, {
      obstacle: (o) => this.spawnObstacle(o),
      pickup: (p) => this.spawnPickup(p),
      take: (p) => {
        const v = this.byPickup.get(p);
        if (v) v.taken = true;
        this.byPickup.delete(p);
      },
      fish: (n) => {
        h.onFish(n);
        this.sound.fish();
      },
      power: (kind) => {
        this.sound.power();
        h.onPower(kind);
      },
      stumble: () => {
        this.shake = 0.35;
        this.sound.bump();
        h.onStumble();
      },
      saved: () => {
        this.shake = 0.4;
        this.sound.bump();
        h.onSaved();
      },
      shield: (on) => {
        this.shieldGlow.visible = on;
        this.rider.setHelmet(on);
        h.onShield(on);
      },
      crash: () => {
        this.shake = 0.6;
        this.sound.crash();
        h.onCrash();
      },
      hint: (x) => h.onHint(x),
      tutorialDone: () => h.onTutorialDone(),
      over: (stats) => h.onOver(stats, this.record()!),
    });
    h.onFish(0);
  }

  /** Semente e comandos da corrida de agora (para o servidor conferir). */
  record(): RunRecord | null {
    const s = this.sim;
    return s && { seed: this.seed, tutorial: this.tutorial, steps: s.steps, inputs: s.inputs.slice() };
  }

  toMenu() {
    this.sim = null;
    this.paused = false;
    this.clearRun();
    this.magnetGlow.visible = this.shieldGlow.visible = false;
    this.rider.setHelmet(false);
    this.rider.root.rotation.set(0, 0, 0);
  }

  private command(c: Input) {
    const s = this.sim;
    if (!s || s.phase !== 'play' || this.paused) return;
    if (s.blocked(c)) {
      this.shake = Math.max(this.shake, 0.08);
      this.hooks.onMove(false);
      return;
    }
    s.input(c);
    this.hooks.onMove(true);
    if (c === 'u') this.sound.up();
    else if (c === 'd') this.sound.down();
    else this.sound.whoosh();
  }

  move(dir: -1 | 1) {
    this.command(dir < 0 ? 'l' : 'r');
  }
  up() {
    this.command('u');
  }
  down() {
    this.command('d');
  }

  // ---------- quadro ----------

  frame(dtRaw: number) {
    const dt = Math.min(dtRaw, 0.1);
    this.time += dt;
    const sim = this.sim;
    let travel = 0;
    if (sim) {
      if (!this.paused && sim.phase !== 'over') {
        // passos fixos: a corrida anda igual em qualquer tela (e o servidor consegue refazer)
        this.acc += dt;
        let n = 0;
        while (this.acc >= STEP && n < 8) {
          this.prevTravel = sim.travel;
          sim.step();
          this.acc -= STEP;
          n++;
        }
        if (n === 8) this.acc = 0;
      }
      const a = sim.phase === 'over' ? 1 : this.acc / STEP;
      travel = this.prevTravel + (sim.travel - this.prevTravel) * a;
      this.scroll = this.scroll0 + travel;
    } else if (!this.paused) {
      this.menuSpeed += (8 - this.menuSpeed) * damp(2, dt);
      this.scroll += this.menuSpeed * dt;
    }
    this.world.position.z = this.scroll;
    (this.road.material as THREE.MeshStandardMaterial).map!.offset.y = (this.scroll / 8) % 1;
    for (const w of this.walks) (w.material as THREE.MeshStandardMaterial).map!.offset.y = (this.scroll / 2) % 1;

    this.fillScenery();
    this.recycle();
    this.updateRider(dt);
    this.updateObstacles();
    this.updatePickups(dt);
    this.animateSky(dt);
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
  }

  private recycle() {
    const gone = (near: number) => near + this.scroll > BEHIND;
    this.decos = this.decos.filter((d) => {
      if (!gone(d.near)) return true;
      this.world.remove(d.obj);
      return false;
    });
    this.obstacles = this.obstacles.filter((o) => {
      if (!gone(o.obj.position.z - o.sim.len / 2)) return true;
      this.world.remove(o.obj);
      return false;
    });
    this.pickups = this.pickups.filter((p) => {
      if (!gone(p.obj.position.z - 1) && p.gone < 1) return true;
      this.world.remove(p.obj);
      this.byPickup.delete(p.sim);
      return false;
    });
  }

  private updateRider(dt: number) {
    const s = this.sim;
    const r = this.rider;
    if (!s) {
      // menu: flutua devagar no meio
      this.menuY = Y_MID + Math.sin(this.time * 0.8) * 0.15;
      r.root.position.set(0, this.menuY, 0);
      r.update(dt, this.time, 1, 0, 0, Math.sin(this.time * 0.5) > 0.6);
      r.root.visible = true;
    } else {
      const vx = LANES[s.lane] - s.px;
      const vy = s.targetY - s.py;
      if (s.phase === 'play') {
        r.update(dt, this.time, vy > 0.3 ? 2 : 1, -vx * 0.28, THREE.MathUtils.clamp(vy * 0.18, -0.35, 0.3), vy < -0.3);
      } else {
        // tomba e cai
        r.root.rotation.z += dt * 6 * Math.max(0, 1 - s.crashT);
        r.root.rotation.x = Math.min(0.6, s.crashT);
        r.crashPose(Math.min(1, s.crashT * 3));
      }
      r.root.position.set(s.px, s.py, 0);
      // pisca enquanto está protegido depois de um esbarrão (sem piscar com o movimento reduzido)
      r.root.visible = s.invulT <= 0 || this.reduceMotion || Math.floor(this.time * 14) % 2 === 0;
      const magnet = s.magnetT > 0;
      this.hooks.onMagnet(Math.max(0, s.magnetT), MAGNET_TIME);
      this.magnetGlow.visible = magnet;
      if (magnet) this.magnetGlow.material.opacity = 0.45 + Math.sin(this.time * 8) * 0.15;
      if (this.shieldGlow.visible) this.shieldGlow.material.opacity = 0.3 + Math.sin(this.time * 3) * 0.08;
    }
    const py = r.root.position.y;
    this.shadowBlob.position.x = r.root.position.x;
    const k = THREE.MathUtils.clamp(1.2 - py / 6, 0.4, 1);
    this.shadowBlob.scale.setScalar(k);
    (this.shadowBlob.material as THREE.MeshBasicMaterial).opacity = 0.25 * k;
  }

  private updateObstacles() {
    for (const o of this.obstacles) {
      if (o.sim.vz) {
        o.obj.position.z = this.zOf(o.sim.s);
        o.near = o.obj.position.z + o.sim.len / 2;
      }
      if (o.sway) o.sway.forEach((s, i) => (s.rotation.x = Math.sin(this.time * 2.2 + i * 1.3 + o.sim.s) * 0.12));
    }
    for (const d of this.decos) if (d.sway) d.sway.forEach((s, i) => (s.rotation.x = Math.sin(this.time * 2 + i) * 0.1));
  }

  private updatePickups(dt: number) {
    const s = this.sim;
    for (const p of this.pickups) {
      p.phase += dt;
      if (p.taken) {
        // voa até o urubu e some
        p.gone += dt * 4;
        const k = damp(18, dt);
        const r = this.rider.root.position;
        p.obj.position.x += (r.x - p.obj.position.x) * k;
        p.obj.position.y += (r.y + 0.35 - p.obj.position.y) * k;
        p.obj.position.z += (-this.scroll - p.obj.position.z) * k;
        p.obj.scale.setScalar(Math.max(0.01, 1 - p.gone));
        continue;
      }
      p.obj.rotation.y = p.phase * (p.sim.kind === 'fish' ? 3 : 1.6);
      if (p.sim.kind !== 'fish') p.obj.rotation.x = Math.sin(p.phase * 2) * 0.3;
      // o ímã puxa (a posição vem da Sim)
      if (s && s.magnetT > 0) p.obj.position.set(p.sim.x, p.sim.y, this.zOf(p.sim.s));
    }
  }

  // ---------- câmera e céu ----------

  private camPos = new THREE.Vector3(3, 2.5, -5);
  private camLook = new THREE.Vector3(0, 2, 0);
  private tmpPos = new THREE.Vector3();
  private tmpLook = new THREE.Vector3();
  private tmpMid = new THREE.Vector3();

  private updateCamera(dt: number) {
    const target = this.sim ? 1 : 0;
    this.camBlend += (target - this.camBlend) * damp(2.6, dt);
    const b = this.camBlend;
    const fog = this.scene.fog as THREE.Fog;
    fog.near = THREE.MathUtils.lerp(FOG_MENU.near, FOG_PLAY.near, b);
    fog.far = THREE.MathUtils.lerp(FOG_MENU.far, FOG_PLAY.far, b);
    const r = this.rider.root.position;
    const portrait = this.camera.aspect < 0.9;
    const orbit = Math.sin(this.time * 0.25) * 0.5;
    // menu: de frente, um pouco de lado (na tela larga o cartão fica à esquerda; no celular em pé, embaixo)
    const menuOff = portrait ? [2.2 + orbit, 0.6, -6.4] : [2.9 + orbit, 0.8, -5.2];
    // (em pé o cupom ocupa o meio e a parte de baixo: a câmera olha mais para baixo para o urubu subir na tela)
    const menuLook = portrait ? new THREE.Vector3(0, r.y - 2.1, 0) : new THREE.Vector3(2.1, r.y + 0.35, 0);
    // jogo: atrás e acima, perto da altura do voo (o que vem à frente aparece na altura do urubu)
    const playOff = [r.x * 0.55 - r.x, 2.75 + r.y * 0.45 - r.y, 6.6];
    const playLook = new THREE.Vector3(r.x * 0.7, 1.95 + r.y * 0.3, -10);
    // a passagem do menu para o jogo dá a volta por fora em volta do urubu (em linha reta a câmera atravessava
    // o urubu e os prédios): ângulo, distância e altura interpolados, com um arco para cima no meio
    const az0 = Math.atan2(menuOff[0], menuOff[2]),
      az1 = Math.atan2(playOff[0], playOff[2]);
    let dAz = az1 - az0;
    if (dAz > Math.PI) dAz -= Math.PI * 2;
    if (dAz < -Math.PI) dAz += Math.PI * 2;
    const az = az0 + dAz * b;
    // no meio da volta, mais perto (senão a câmera encosta nos prédios da calçada)
    const rad = THREE.MathUtils.lerp(Math.hypot(menuOff[0], menuOff[2]), Math.hypot(playOff[0], playOff[2]), b) - Math.sin(Math.PI * b) * 2.4;
    const h = THREE.MathUtils.lerp(menuOff[1], playOff[1], b) + Math.sin(Math.PI * b) * 2.2;
    const pos = this.tmpPos.set(r.x + Math.sin(az) * rad, r.y + h, Math.cos(az) * rad);
    // o olhar vai do alvo do menu para o próprio urubu (enquanto a câmera ainda está na frente dele) e só
    // depois para a rua lá na frente: assim ele nunca sai do quadro na volta
    const mid = this.tmpMid.set(r.x, r.y + 0.3, 0);
    const look = b < 0.5 ? this.tmpLook.copy(menuLook).lerp(mid, b * 2) : this.tmpLook.copy(mid).lerp(playLook, (b - 0.5) * 2);
    this.camPos.lerp(pos, damp(10, dt));
    this.camLook.lerp(look, damp(10, dt));
    this.camera.position.copy(this.camPos);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.5);
      const s = this.shake * (this.reduceMotion ? 0.08 : 0.5);
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
    }
    this.camera.lookAt(this.camLook);
    if (this.rain?.visible) {
      this.rain.position.x = this.camPos.x;
      this.rain.position.z = this.camPos.z;
    }
  }

  private animateSky(dt: number) {
    for (const c of this.clouds) {
      c.position.x += dt * 0.8;
      if (c.position.x > 110) c.position.x = -110;
    }
    for (const k of this.kites) {
      const b = k.userData.base as THREE.Vector3;
      const ph = this.time * 1.1 + k.userData.phase;
      k.position.set(b.x + Math.sin(ph * 0.7) * 1.5, b.y + Math.sin(ph) * 0.8, b.z);
      k.rotation.z = Math.sin(ph * 1.3) * 0.35;
    }
    if (this.rain?.visible) {
      // a malha toda desce e volta (os pingos estão espalhados por 16 m de altura, o laço é de 8: não se nota)
      this.rain.position.y = -((this.time * 22) % 8);
    }
  }
}
