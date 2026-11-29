// O jogo: o urubu voa parado em z = 0 e o bairro (grupo `world`) anda para +z. Tudo que está à frente tem z
// negativo. Três faixas (esquerda, meio, direita) e três alturas: normal, lá em cima (por cima de kombi, barraca,
// caçamba) e rasante (por baixo de varal e faixa). Ônibus só desviando de faixa.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Rider } from './rider';
import * as P from './props';
import { asphalt, sidewalk } from './textures';
import { cel, col, mesh } from './toon';
import type { Sound } from './audio';
import { Course, type Hint, makeRng, OVER, type Power, speedAt, timeAt, TUTORIAL_ROWS, UNDER } from './rules';

export const LANES = [-2, 0, 2] as const;
/** Voo normal: abaixo da lona da barraca e do teto da kombi, para ficar claro que bate. */
const Y_MID = 1.5;
const Y_UP = 3.4;
const Y_DOWN = 0.45;
/** Caixa de colisão em volta do centro do urubu (o gato vai em cima). */
const HB = { bottom: -0.35, top: 1.1, half: 0.5, front: -0.75, back: 0.5 };
const OBST_HALF = 0.9;
/**
 * Até onde o bairro já existe à frente e quanto fica para trás: a câmera do menu olha para trás, então a rua
 * continua até sumir na névoa (o que fica atrás na corrida sai do quadro e quase não custa nada).
 */
const AHEAD = 160;
const BEHIND = 105;
/** Névoa: na corrida, longe à frente; no menu, mais perto, para a rua de trás sumir no céu. */
const FOG_PLAY = { near: 55, far: AHEAD - 5 };
const FOG_MENU = { near: 22, far: BEHIND - 8 };
const AIR_TIME = 0.78;
const MAGNET_TIME = 10;

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);

interface Deco {
  obj: THREE.Object3D;
  /** z local da ponta mais perto do jogador. */
  near: number;
  sway?: THREE.Object3D[];
}
interface Obst extends Deco {
  m: P.ObstacleModel;
  lane: number;
  /** z local do centro. */
  z: number;
  /** velocidade própria vindo na sua direção (ônibus e kombis andando). */
  vz: number;
  hit: boolean;
}
interface Pickup {
  obj: THREE.Object3D;
  kind: 'fish' | Power;
  taken: boolean;
  /** Animação depois de pego (0 → 1). */
  gone: number;
  phase: number;
}

export type Phase = 'menu' | 'play' | 'crash' | 'over';

export interface Stats {
  distance: number;
  fish: number;
  /** Segundos de corrida (sem contar a pausa). */
  seconds: number;
  /** O obstáculo da batida que acabou a corrida (kombi, onibus, varal…). */
  obstacle: string;
  /** Onde estava na batida: faixa e altura (o que a pessoa tentava fazer). */
  lane: 'esquerda' | 'meio' | 'direita';
  height: 'alto' | 'normal' | 'rasante';
}

export interface RunOptions {
  /** Semente do percurso (o desafio do dia usa a mesma para todos). */
  seed: number;
  /** Primeira corrida: três fileiras que ensinam os gestos. */
  tutorial: boolean;
}

export interface GameHooks {
  onFish(total: number): void;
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
  onOver(stats: Stats): void;
}

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(58, 1, 0.1, 400);
  private world = new THREE.Group();
  private rider = new Rider();
  private sun!: THREE.DirectionalLight;
  private road!: THREE.Mesh;
  private walks: THREE.Mesh[] = [];
  private sky = new THREE.Group();
  private kites: THREE.Object3D[] = [];
  private clouds: THREE.Object3D[] = [];
  private shadowBlob!: THREE.Mesh;
  private magnetGlow = P.glow(0xffd27a, 2.6);
  private shieldGlow = P.glow(0x9fd4ff, 3.2);

  phase: Phase = 'menu';
  paused = false;
  private scroll = 0;
  private speed = 8;
  private time = 0;
  private runTime = 0;
  private lane = 1;
  private prevLane = 1;
  private px = 0;
  private py = Y_MID;
  private targetY = Y_MID;
  private airT = 0;
  private stumbleT = 0;
  private invulT = 0;
  private magnetT = 0;
  private crashT = 0;
  private crashedInto = '';
  private shake = 0;
  /** 0 = câmera do menu (de frente), 1 = atrás do urubu. */
  private camBlend = 0;
  private fishCount = 0;
  private shield = false;
  private course = new Course(Math.random);
  /** z local de onde a corrida começou (para saber a quantos metros do começo fica cada fileira). */
  private startZ = 0;
  /** Fileiras com dica do tutorial ainda pela frente (z local da frente). */
  private hints: { z: number; hint: Hint; shown: boolean; done: boolean; last: boolean }[] = [];
  /** Câmera lenta do tutorial: a dica espera o gesto. */
  private timeScale = 1;
  private hintCount = 0;
  private tmp = new THREE.Vector3();
  private playerLocal = new THREE.Vector3();

  private decos: Deco[] = [];
  private obstacles: Obst[] = [];
  private pickups: Pickup[] = [];
  private sideCursor: Record<-1 | 1, number> = { [-1]: BEHIND, [1]: BEHIND } as Record<-1 | 1, number>;
  private poleCursor = BEHIND;
  private lastPole: Record<-1 | 1, boolean> = { [-1]: false, [1]: false } as Record<-1 | 1, boolean>;
  private flagCursor = BEHIND - 30;
  private rowCursor = -Infinity;

  constructor(
    container: HTMLElement,
    private sound: Sound,
    private hooks: GameHooks,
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
    this.scene.add(this.world);
    this.scene.add(this.rider.root);
    this.magnetGlow.visible = false;
    this.rider.root.add(this.magnetGlow);
    this.magnetGlow.position.y = 0.4;
    this.shieldGlow.visible = false;
    this.rider.root.add(this.shieldGlow);
    this.shieldGlow.position.y = 0.45;

    new ResizeObserver(() => this.resize(container)).observe(container);
    this.resize(container);
    this.fillScenery();
  }

  // ---------- montagem ----------

  private buildLights() {
    this.scene.add(new THREE.HemisphereLight(0xfff1dc, 0xb7c3d8, 1.25));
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
      const t = sidewalk();
      t.repeat.set(1.4, L / 2);
      const w = mesh(new THREE.PlaneGeometry(2.8, L), cel({ map: t }), false);
      w.rotation.x = -Math.PI / 2;
      w.position.set(s * 4.8, 0.18, zc);
      this.scene.add(w);
      this.walks.push(w);
      const curb = mesh(new THREE.BoxGeometry(0.22, 0.2, L), col(0xeae6dc), false);
      curb.position.set(s * 3.3, 0.09, zc);
      this.scene.add(curb);
      const back = mesh(new THREE.PlaneGeometry(60, L), col(0xb9a88e), false);
      back.rotation.x = -Math.PI / 2;
      back.position.set(s * 36, 0.17, zc);
      this.scene.add(back);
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
  }

  private buildSky() {
    this.scene.add(this.sky);
    const hills: [number, number, number, number][] = [
      [-60, -215, 34, 0x8fbf9a],
      [10, -235, 44, 0x9cc7a2],
      [75, -210, 30, 0x86b894],
      [-120, -240, 40, 0xa3ccaa],
    ];
    for (const [x, z, r, c] of hills) {
      const h = P.hill(r, c);
      h.position.set(x, -2, z);
      this.sky.add(h);
    }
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

  private resize(container: HTMLElement) {
    const w = container.clientWidth,
      h = container.clientHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    // no celular em pé, abre o ângulo para as três faixas caberem
    this.camera.fov = w / h < 0.8 ? 74 : w / h < 1.2 ? 64 : 56;
    this.camera.updateProjectionMatrix();
  }

  // ---------- geração do bairro ----------

  private addDeco(obj: THREE.Object3D, x: number, z: number, near: number, sway?: THREE.Object3D[]) {
    obj.position.x = x;
    obj.position.z = z;
    this.world.add(obj);
    this.decos.push({ obj, near, sway });
  }

  private fillScenery() {
    const limit = -AHEAD - this.scroll;
    for (const s of [-1, 1] as const) {
      while (this.sideCursor[s] > limit) {
        const z0 = this.sideCursor[s];
        const b = Math.random() < 0.12 ? P.pooled.wallLot(s) : P.pooled.building(s);
        const zc = z0 - b.len / 2;
        this.addDeco(b.obj, s * 9.2, zc, z0);
        // calçada na frente
        const shop = b.obj.userData.shop as string | null;
        if (shop === 'bar' && Math.random() < 0.85) {
          const n = b.len > 4 ? 2 : 1;
          for (let i = 0; i < n; i++) {
            const t = P.pooled.barTable();
            t.rotation.y = rnd(0, 1);
            this.addDeco(t, s * 5.3, zc + (i - (n - 1) / 2) * 1.9, z0);
          }
        } else if (Math.random() < 0.25) {
          this.addDeco(P.pooled.tree(), s * 4.5, zc + rnd(-1, 1), z0);
        } else if (Math.random() < 0.1) {
          const o = P.pooled.orelhao(s);
          this.addDeco(o, s * 5.6, zc, z0);
        } else if (Math.random() < 0.15) {
          this.addDeco(P.pooled.bin(), s * 4.1, zc, z0);
        }
        this.sideCursor[s] = z0 - b.len - (Math.random() < 0.15 ? rnd(0.3, 1.2) : 0.05);
      }
    }
    const SPAN = 16;
    while (this.poleCursor > limit) {
      const z = this.poleCursor;
      for (const s of [-1, 1] as const) {
        const p = P.pooled.pole();
        p.rotation.y = s === 1 ? Math.PI : 0;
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
      if (Math.random() < 0.55) this.addDeco(P.pooled.flags(13), 0, this.flagCursor, this.flagCursor + 1);
      this.flagCursor -= rnd(50, 110);
    }
  }

  // ---------- obstáculos ----------

  private spawnRows() {
    const limit = -AHEAD - this.scroll;
    while (this.rowCursor > limit) {
      const plan = this.course.next(this.startZ - this.rowCursor);
      this.spawnRow(this.rowCursor, plan);
      this.rowCursor -= plan.gap;
    }
  }

  private spawnRow(front: number, plan: ReturnType<Course['next']>) {
    const { kinds } = plan;
    for (let lane = 0; lane < 3; lane++) {
      const k = kinds[lane];
      if (!k) continue;
      const m = P.pooled.obstacle(k);
      const vz = plan.vz[lane];
      let z = front - m.len / 2;
      if (vz) {
        // começa mais longe para chegar junto com a fileira: anda vz durante o tempo que o urubu leva até ela
        // (com a velocidade subindo no caminho, por isso a conta pela distância e não pela velocidade de agora)
        const here = this.distanceRun;
        const row = this.startZ - front;
        z -= vz * Math.max(0, timeAt(row) - timeAt(here));
      }
      m.obj.position.set(LANES[lane], 0, z);
      this.world.add(m.obj);
      this.obstacles.push({ obj: m.obj, near: z + m.len / 2, m, lane, z, vz, hit: false, sway: m.sway });
    }
    if (plan.hint) this.hints.push({ z: front, hint: plan.hint, shown: false, done: false, last: ++this.hintCount === TUTORIAL_ROWS });
    // peixinhos (ou o poder) numa faixa
    const lane = plan.pickupLane;
    const k = kinds[lane];
    const x = LANES[lane];
    const fishY = (y: number) => y + 0.35;
    if (!k) {
      if (plan.power) this.addPickup(plan.power, x, fishY(Y_MID), front - 2);
      else for (let i = 0; i < 6; i++) this.addPickup('fish', x, fishY(Y_MID), front + 3 - i * 2.2);
    } else if (UNDER.includes(k)) {
      for (let i = 0; i < 5; i++) this.addPickup('fish', x, fishY(Y_DOWN), front + 4 - i * 2);
    } else if (OVER.includes(k)) {
      for (let i = 0; i < 6; i++) {
        const t = i / 5;
        this.addPickup('fish', x, fishY(Y_MID + (Y_UP - Y_MID) * Math.sin(t * Math.PI)), front + 5 - i * 2.4);
      }
    }
  }

  private addPickup(kind: Pickup['kind'], x: number, y: number, z: number) {
    const obj = kind === 'fish' ? P.pooled.fish() : kind === 'lata' ? P.pooled.can() : P.pooled.helmet();
    obj.position.set(x, y, z);
    if (kind !== 'fish') obj.add(P.glow(kind === 'lata' ? 0xffe08a : 0xbfe2ff, 2.2));
    this.world.add(obj);
    this.pickups.push({ obj, kind, taken: false, gone: 0, phase: Math.random() * 6 });
  }

  /**
   * Mostra a dica do tutorial quando é hora do gesto e deixa o jogo em câmera lenta até a pessoa fazer. Subir e
   * o rasante duram menos de um segundo: a dica sai perto da fileira, senão quem obedece na hora já desceu.
   */
  private updateHints() {
    const h = this.hints[0];
    if (!h) return;
    const ahead = -(h.z + this.scroll);
    const lead = h.hint === 'lado' ? 1.4 : 0.45;
    if (!h.shown && ahead < this.speed * lead) {
      h.shown = true;
      this.hooks.onHint(h.hint);
    }
    if (ahead < -2) {
      this.hints.shift();
      if (!h.done) this.hooks.onHint(null);
      if (h.last) this.hooks.onTutorialDone();
    }
  }

  /** Fez o gesto que a dica pedia: some a dica e volta a velocidade normal. */
  private obeyHint(gesture: Hint) {
    const h = this.hints[0];
    if (!h || !h.shown || h.done || h.hint !== gesture) return;
    h.done = true;
    this.hooks.onHint(null);
  }

  private get waiting(): boolean {
    const h = this.hints[0];
    return !!h && h.shown && !h.done && this.phase === 'play';
  }

  // ---------- controle ----------

  move(dir: -1 | 1) {
    if (this.phase !== 'play' || this.paused) return;
    const next = this.lane + dir;
    if (next < 0 || next > 2) {
      this.shake = Math.max(this.shake, 0.08);
      return;
    }
    this.prevLane = this.lane;
    this.lane = next;
    this.sound.whoosh();
    this.obeyHint('lado');
  }

  up() {
    if (this.phase !== 'play' || this.paused) return;
    this.targetY = Y_UP;
    this.airT = AIR_TIME;
    this.sound.up();
    this.obeyHint('cima');
  }

  down() {
    if (this.phase !== 'play' || this.paused) return;
    this.targetY = Y_DOWN;
    this.airT = AIR_TIME * 0.9;
    this.sound.down();
    this.obeyHint('baixo');
  }

  /** Limpa a rua e começa uma corrida. */
  start(opts: RunOptions) {
    for (const o of this.obstacles) this.world.remove(o.obj);
    for (const p of this.pickups) this.world.remove(p.obj);
    this.obstacles = [];
    this.pickups = [];
    this.phase = 'play';
    this.paused = false;
    this.runTime = 0;
    this.distanceRun = 0;
    this.speed = 14;
    this.lane = this.prevLane = 1;
    this.targetY = Y_MID;
    this.airT = 0;
    this.stumbleT = 0;
    this.invulT = 0;
    this.magnetT = 0;
    this.setShield(false);
    this.fishCount = 0;
    this.course = new Course(makeRng(opts.seed), opts.tutorial);
    this.hints = [];
    this.hintCount = 0;
    this.startZ = -this.scroll;
    this.rowCursor = this.startZ - 75;
    this.rider.root.rotation.set(0, 0, 0);
    this.hooks.onFish(0);
  }

  toMenu() {
    this.phase = 'menu';
    this.paused = false;
    this.hints = [];
    this.setShield(false);
    for (const o of this.obstacles) this.world.remove(o.obj);
    for (const p of this.pickups) this.world.remove(p.obj);
    this.obstacles = [];
    this.pickups = [];
    this.lane = 1;
    this.targetY = Y_MID;
    this.rider.root.rotation.set(0, 0, 0);
    this.py = Y_MID;
  }

  get distance(): number {
    return this.runTime > 0 ? Math.floor(this.distanceRun) : 0;
  }
  private distanceRun = 0;

  // ---------- quadro ----------

  frame(dtRaw: number) {
    const dt = Math.min(dtRaw, 1 / 30);
    this.time += dt;
    this.timeScale += ((this.waiting ? 0.18 : 1) - this.timeScale) * damp(this.waiting ? 10 : 4, dt);
    if (!this.paused) this.step(dt * this.timeScale);
    this.animateSky(dt);
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
  }

  private step(dt: number) {
    const playing = this.phase === 'play';
    if (playing) {
      this.runTime += dt;
      this.speed = speedAt(this.runTime);
    } else if (this.phase === 'menu') {
      this.speed += (8 - this.speed) * damp(2, dt);
    } else {
      this.speed *= Math.exp(-4 * dt);
    }
    const ds = this.speed * dt;
    this.scroll += ds;
    if (playing) this.distanceRun += ds;
    this.world.position.z = this.scroll;
    (this.road.material as THREE.MeshStandardMaterial).map!.offset.y = (this.scroll / 8) % 1;
    for (const w of this.walks) (w.material as THREE.MeshStandardMaterial).map!.offset.y = (this.scroll / 2) % 1;

    this.fillScenery();
    if (playing) {
      this.spawnRows();
      this.updateHints();
    }
    this.recycle();
    this.updateRider(dt);
    this.updateObstacles(dt);
    this.updatePickups(dt);
    if (playing) this.collide();
    if (this.phase === 'crash') {
      this.crashT += dt;
      if (this.crashT > 1.3) {
        this.phase = 'over';
        this.hooks.onOver({
          distance: this.distance,
          fish: this.fishCount,
          seconds: Math.round(this.runTime),
          obstacle: this.crashedInto,
          lane: (['esquerda', 'meio', 'direita'] as const)[this.lane],
          height: this.crashHeight,
        });
      }
    }
  }

  private recycle() {
    const gone = (near: number) => near + this.scroll > BEHIND;
    this.decos = this.decos.filter((d) => {
      if (!gone(d.near)) return true;
      this.world.remove(d.obj);
      return false;
    });
    this.obstacles = this.obstacles.filter((o) => {
      if (!gone(o.z - o.m.len / 2)) return true;
      this.world.remove(o.obj);
      return false;
    });
    this.pickups = this.pickups.filter((p) => {
      if (!gone(p.obj.position.z - 1) && p.gone < 1) return true;
      this.world.remove(p.obj);
      return false;
    });
  }

  private updateRider(dt: number) {
    const tx = LANES[this.lane];
    const vx = tx - this.px;
    if (this.phase !== 'crash' && this.phase !== 'over') this.px += vx * damp(13, dt);
    if (this.airT > 0) {
      this.airT -= dt;
      if (this.airT <= 0) this.targetY = Y_MID;
    }
    if (this.phase === 'menu') this.targetY = Y_MID + Math.sin(this.time * 0.8) * 0.15;
    const vy = this.targetY - this.py;
    if (this.phase === 'crash' || this.phase === 'over') {
      // tomba e cai
      this.py += (0.5 - this.py) * damp(3, dt);
      this.rider.root.rotation.z += dt * 6 * Math.max(0, 1 - this.crashT);
      this.rider.root.rotation.x = Math.min(0.6, this.crashT);
      this.rider.crashPose(Math.min(1, this.crashT * 3));
    } else {
      this.py += vy * damp(this.targetY === Y_MID ? 7 : 11, dt);
      const climbing = vy > 0.3;
      const glide = this.phase === 'menu' ? Math.sin(this.time * 0.5) > 0.6 : vy < -0.3;
      this.rider.update(dt, this.time, climbing ? 2 : 1, -vx * 0.28, THREE.MathUtils.clamp(vy * 0.18, -0.35, 0.3), glide);
    }
    this.rider.root.position.set(this.px, this.py, 0);
    // pisca enquanto está protegido depois de um esbarrão
    this.rider.root.visible = this.invulT <= 0 || Math.floor(this.time * 14) % 2 === 0;
    this.shadowBlob.position.x = this.px;
    const k = THREE.MathUtils.clamp(1.2 - this.py / 6, 0.4, 1);
    this.shadowBlob.scale.setScalar(k);
    (this.shadowBlob.material as THREE.MeshBasicMaterial).opacity = 0.25 * k;
    if (this.invulT > 0) this.invulT -= dt;
    if (this.stumbleT > 0) this.stumbleT -= dt;
    if (this.magnetT > 0) {
      this.magnetT -= dt;
      this.hooks.onMagnet(Math.max(0, this.magnetT), MAGNET_TIME);
    }
    this.magnetGlow.visible = this.magnetT > 0;
    if (this.magnetGlow.visible) this.magnetGlow.material.opacity = 0.45 + Math.sin(this.time * 8) * 0.15;
    if (this.shieldGlow.visible) this.shieldGlow.material.opacity = 0.3 + Math.sin(this.time * 3) * 0.08;
  }

  private updateObstacles(dt: number) {
    for (const o of this.obstacles) {
      if (o.vz && this.phase !== 'crash' && this.phase !== 'over') {
        o.z += o.vz * dt;
        o.obj.position.z = o.z;
        o.near = o.z + o.m.len / 2;
      }
      if (o.sway) o.sway.forEach((s, i) => (s.rotation.x = Math.sin(this.time * 2.2 + i * 1.3 + o.z) * 0.12));
    }
    for (const d of this.decos) if (d.sway) d.sway.forEach((s, i) => (s.rotation.x = Math.sin(this.time * 2 + i) * 0.1));
  }

  private updatePickups(dt: number) {
    const tmp = this.tmp;
    const playerLocal = this.playerLocal.set(this.px, this.py + 0.35, -this.scroll);
    for (const p of this.pickups) {
      p.phase += dt;
      if (p.taken) {
        p.gone += dt * 4;
        p.obj.position.lerp(playerLocal, damp(18, dt));
        p.obj.scale.setScalar(Math.max(0.01, 1 - p.gone));
        continue;
      }
      p.obj.rotation.y = p.phase * (p.kind === 'fish' ? 3 : 1.6);
      if (p.kind !== 'fish') p.obj.rotation.x = Math.sin(p.phase * 2) * 0.3;
      if (this.phase !== 'play') continue;
      tmp.copy(p.obj.position);
      const wz = tmp.z + this.scroll;
      if (this.magnetT > 0 && p.kind === 'fish' && wz > -16 && wz < 2) {
        p.obj.position.lerp(playerLocal, damp(9, dt));
      }
      const dx = Math.abs(p.obj.position.x - this.px);
      const dy = Math.abs(p.obj.position.y - (this.py + 0.35));
      const dz = Math.abs(p.obj.position.z + this.scroll);
      if (dx < 0.95 && dy < 1.0 && dz < 1.0) {
        p.taken = true;
        if (p.kind === 'fish') {
          this.fishCount++;
          this.hooks.onFish(this.fishCount);
          this.sound.fish();
        } else if (p.kind === 'lata') {
          this.magnetT = MAGNET_TIME;
          this.sound.power();
        } else {
          this.setShield(true);
          this.sound.power();
        }
      }
    }
  }

  private collide() {
    const bottom = this.py + HB.bottom,
      top = this.py + HB.top;
    for (const o of this.obstacles) {
      if (o.hit) continue;
      const zc = o.z + this.scroll;
      const half = o.m.len / 2;
      if (zc - half > HB.back || zc + half < HB.front) continue;
      const lx = LANES[o.lane];
      if (Math.abs(this.px - lx) > HB.half + OBST_HALF) continue;
      if (top < o.m.yMin || bottom > o.m.yMax) continue;
      if (this.invulT > 0) continue;
      o.hit = true;
      const headOn = o.lane === this.lane && Math.abs(this.px - lx) < 0.45;
      if (this.shield) {
        // o capacete aguenta essa: pisca e segue, sem contar como esbarrão
        this.setShield(false);
        this.invulT = 1.3;
        this.shake = 0.4;
        this.sound.bump();
        this.hooks.onSaved();
        continue;
      }
      if (headOn || this.stumbleT > 0) {
        this.crash(o.m.kind);
        return;
      }
      // esbarrão de lado: volta para a faixa de antes, leva um susto
      if (o.lane === this.lane) this.lane = this.prevLane;
      this.stumbleT = 7;
      this.invulT = 0.9;
      this.shake = 0.35;
      this.sound.bump();
      this.hooks.onStumble();
    }
  }

  private setShield(on: boolean) {
    if (this.shield === on) return;
    this.shield = on;
    this.shieldGlow.visible = on;
    this.hooks.onShield(on);
  }

  private crashHeight: Stats['height'] = 'normal';

  private crash(kind: string) {
    this.phase = 'crash';
    this.crashedInto = kind;
    this.crashHeight = this.targetY === Y_UP ? 'alto' : this.targetY === Y_DOWN ? 'rasante' : 'normal';
    this.hooks.onHint(null);
    this.hooks.onCrash();
    this.crashT = 0;
    this.shake = 0.6;
    this.invulT = 0;
    this.magnetT = 0;
    this.sound.crash();
  }

  // ---------- câmera e céu ----------

  private camPos = new THREE.Vector3(3, 2.5, -5);
  private camLook = new THREE.Vector3(0, 2, 0);

  private updateCamera(dt: number) {
    const target = this.phase === 'menu' ? 0 : 1;
    this.camBlend += (target - this.camBlend) * damp(2.6, dt);
    const b = this.camBlend;
    const fog = this.scene.fog as THREE.Fog;
    fog.near = THREE.MathUtils.lerp(FOG_MENU.near, FOG_PLAY.near, b);
    fog.far = THREE.MathUtils.lerp(FOG_MENU.far, FOG_PLAY.far, b);
    // menu: de frente, um pouco de lado, olhando o urubu e o gato
    // (na tela larga o cartão do menu fica à esquerda; no celular em pé, embaixo)
    const orbit = Math.sin(this.time * 0.25) * 0.5;
    const portrait = this.camera.aspect < 0.9;
    const menuPos = portrait ? new THREE.Vector3(2.2 + orbit, this.py + 0.6, -6.4) : new THREE.Vector3(2.9 + orbit, this.py + 0.8, -5.2);
    const menuLook = portrait ? new THREE.Vector3(0, this.py - 0.9, 0) : new THREE.Vector3(2.1, this.py + 0.35, 0);
    // jogo: atrás e acima
    // perto da altura do voo: assim o que está à frente (barraca, kombi) aparece na altura do urubu, não lá embaixo
    const playPos = new THREE.Vector3(this.px * 0.55, 2.75 + this.py * 0.45, 6.6);
    const playLook = new THREE.Vector3(this.px * 0.7, 1.95 + this.py * 0.3, -10);
    const pos = menuPos.lerp(playPos, b);
    const look = menuLook.lerp(playLook, b);
    this.camPos.lerp(pos, damp(10, dt));
    this.camLook.lerp(look, damp(10, dt));
    this.camera.position.copy(this.camPos);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.5);
      const s = this.shake * 0.5;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
    }
    this.camera.lookAt(this.camLook);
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
  }
}
