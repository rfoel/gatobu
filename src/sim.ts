// A corrida sem desenho: voo, fileiras, peixinhos, poderes, colisão e dicas do tutorial, em passos fixos de 1/60 s.
// O jogo (src/game.ts) roda isto e desenha o resultado; o servidor (server/app.ts) roda de novo com a mesma
// semente e os mesmos comandos para conferir a distância e os peixinhos. Por isso aqui só entra conta que sai
// igual em qualquer motor de JavaScript: + - * / e raiz (nada de Math.exp, Math.sin, Math.random).
import { Course, DIMS, type Hint, type Kind, makeRng, OVER, type Power, speedAt, timeAt, TUTORIAL_ROWS, UNDER } from './rules';

export const STEP = 1 / 60;
export const LANES = [-2, 0, 2] as const;
/** Voo normal: abaixo da lona da barraca e do teto da kombi, para ficar claro que bate. */
export const Y_MID = 1.5;
export const Y_UP = 3.4;
export const Y_DOWN = 0.45;
/** Caixa de colisão em volta do centro do urubu (o gato vai em cima). */
const HB = { bottom: -0.35, top: 1.1, half: 0.5, front: -0.75, back: 0.5 };
const OBST_HALF = 0.9;
/** Até onde as fileiras já existem à frente. */
export const AHEAD = 160;
const AIR_TIME = 0.78;
export const MAGNET_TIME = 10;
const CRASH_TIME = 1.3;
/** Peixinhos no arco por cima de um obstáculo: sen(πt) para t = 0, 1/5 … 1 (tabela, para sair igual em todo lugar). */
const ARC = [0, 0.5877852522924731, 0.9510565162951535, 0.9510565162951536, 0.5877852522924732, 0];

/** e^-x por série (só soma e multiplicação): igual em todo navegador e no servidor. */
function expNeg(x: number): number {
  let sum = 1,
    term = 1;
  for (let i = 1; i < 24; i++) {
    term *= -x / i;
    sum += term;
  }
  return sum;
}
/** Quanto andar na direção do alvo neste passo (suavização exponencial com força k). */
const damp = (k: number, dt: number) => 1 - expNeg(k * dt);

export type Input = 'l' | 'r' | 'u' | 'd';
export type SimPhase = 'play' | 'crash' | 'over';

export interface SimObstacle {
  kind: Kind;
  lane: number;
  /** Centro, em metros desde o começo da corrida. */
  s: number;
  len: number;
  yMin: number;
  yMax: number;
  vz: number;
  hit: boolean;
  passed: boolean;
}
export interface SimPickup {
  kind: 'fish' | Power;
  x: number;
  y: number;
  s: number;
}

export interface RunStats {
  distance: number;
  fish: number;
  /** Segundos de corrida (sem a pausa). */
  seconds: number;
  /** O obstáculo da batida que acabou a corrida. */
  obstacle: Kind | '';
  /** Onde estava na batida: faixa e altura (o que a pessoa tentava fazer). */
  lane: 'esquerda' | 'meio' | 'direita';
  height: 'alto' | 'normal' | 'rasante';
  /** Para as missões: passou por baixo (varal, faixa), por cima, ônibus que ficaram para trás, capacete que salvou. */
  under: number;
  over: number;
  buses: number;
  saved: number;
  powers: number;
}

/** O que o jogo precisa saber para desenhar e tocar som. Tudo opcional: o servidor não escuta nada. */
export interface SimListener {
  obstacle?(o: SimObstacle): void;
  pickup?(p: SimPickup): void;
  /** Pegou: o jogo anima o peixinho voando até o urubu. */
  take?(p: SimPickup): void;
  fish?(total: number): void;
  power?(kind: Power): void;
  stumble?(): void;
  crash?(): void;
  saved?(): void;
  shield?(on: boolean): void;
  hint?(h: Hint | null): void;
  tutorialDone?(): void;
  over?(stats: RunStats): void;
}

export interface SimOptions {
  seed: number;
  tutorial: boolean;
  /** Começa de capacete (comprado na lojinha e gasto pelo servidor quando a corrida abre). */
  helmet?: boolean;
}

export class Sim {
  phase: SimPhase = 'play';
  /** Passos já dados (os comandos são marcados com este número). */
  steps = 0;
  readonly inputs: [number, Input][] = [];
  /** Metros andados, inclusive depois da batida (o urubu ainda desliza); `distance` só conta até a batida. */
  travel = 0;
  distance = 0;
  runTime = 0;
  speed = speedAt(0);
  timeScale = 1;

  lane = 1;
  prevLane = 1;
  px = 0;
  py = Y_MID;
  targetY = Y_MID;
  airT = 0;
  stumbleT = 0;
  invulT = 0;
  magnetT = 0;
  shield = false;
  crashT = 0;
  fish = 0;

  obstacles: SimObstacle[] = [];
  pickups: SimPickup[] = [];
  private course: Course;
  private rowCursor = 75;
  private hints: { s: number; hint: Hint; shown: boolean; done: boolean; last: boolean }[] = [];
  private hintCount = 0;
  private crashedInto: Kind | '' = '';
  private crashHeight: RunStats['height'] = 'normal';
  private count = { under: 0, over: 0, buses: 0, saved: 0, powers: 0 };

  constructor(
    opts: SimOptions,
    private on: SimListener = {},
  ) {
    this.course = new Course(makeRng(opts.seed), opts.tutorial);
    if (opts.helmet) this.setShield(true);
  }

  // ---------- comandos ----------

  input(c: Input) {
    if (this.phase !== 'play') return;
    this.inputs.push([this.steps, c]);
    this.apply(c);
  }

  private apply(c: Input) {
    if (c === 'l' || c === 'r') {
      const next = this.lane + (c === 'l' ? -1 : 1);
      if (next < 0 || next > 2) return;
      this.prevLane = this.lane;
      this.lane = next;
      this.obey('lado');
    } else if (c === 'u') {
      this.targetY = Y_UP;
      this.airT = AIR_TIME;
      this.obey('cima');
    } else {
      this.targetY = Y_DOWN;
      this.airT = AIR_TIME * 0.9;
      this.obey('baixo');
    }
  }

  /** O comando bateria na borda (para o jogo tremer a câmera). */
  blocked(c: Input): boolean {
    return (c === 'l' && this.lane === 0) || (c === 'r' && this.lane === 2);
  }

  // ---------- passo ----------

  private get waiting(): boolean {
    const h = this.hints[0];
    return !!h && h.shown && !h.done && this.phase === 'play';
  }

  step() {
    if (this.phase === 'over') return;
    this.steps++;
    // câmera lenta do tutorial: a dica espera o gesto
    this.timeScale += ((this.waiting ? 0.18 : 1) - this.timeScale) * damp(this.waiting ? 10 : 4, STEP);
    const dt = STEP * this.timeScale;
    const playing = this.phase === 'play';
    if (playing) {
      this.runTime += dt;
      this.speed = speedAt(this.runTime);
    } else {
      this.speed *= expNeg(4 * dt);
    }
    const ds = this.speed * dt;
    this.travel += ds;
    if (playing) {
      this.distance += ds;
      this.spawnRows();
      this.updateHints();
    }
    this.updateRider(dt);
    this.updateObstacles(dt);
    this.updatePickups(dt);
    if (this.phase === 'play') this.collide();
    if (this.phase === 'crash') {
      this.crashT += dt;
      if (this.crashT > CRASH_TIME) {
        this.phase = 'over';
        this.on.over?.(this.stats());
      }
    }
  }

  stats(): RunStats {
    return {
      distance: Math.floor(this.distance),
      fish: this.fish,
      seconds: Math.round(this.runTime),
      obstacle: this.crashedInto,
      lane: (['esquerda', 'meio', 'direita'] as const)[this.lane],
      height: this.crashHeight,
      ...this.count,
    };
  }

  // ---------- fileiras ----------

  private spawnRows() {
    while (this.rowCursor < this.travel + AHEAD) {
      const front = this.rowCursor;
      const plan = this.course.next(front);
      for (let lane = 0; lane < 3; lane++) {
        const kind = plan.kinds[lane];
        if (!kind) continue;
        const d = DIMS[kind];
        const vz = plan.vz[lane];
        let s = front + d.len / 2;
        // quem vem andando começa mais longe para chegar junto com a fileira: anda vz durante o tempo que o
        // urubu leva até ela (com a velocidade subindo no caminho)
        if (vz) s += vz * Math.max(0, timeAt(front) - timeAt(this.distance));
        const o: SimObstacle = { kind, lane, s, len: d.len, yMin: d.yMin, yMax: d.yMax, vz, hit: false, passed: false };
        this.obstacles.push(o);
        this.on.obstacle?.(o);
      }
      if (plan.hint) this.hints.push({ s: front, hint: plan.hint, shown: false, done: false, last: ++this.hintCount === TUTORIAL_ROWS });
      const k = plan.kinds[plan.pickupLane];
      const x = LANES[plan.pickupLane];
      const up = (y: number) => y + 0.35;
      if (!k) {
        if (plan.power) this.addPickup(plan.power, x, up(Y_MID), front + 2);
        else for (let i = 0; i < 6; i++) this.addPickup('fish', x, up(Y_MID), front - 3 + i * 2.2);
      } else if (UNDER.includes(k)) {
        for (let i = 0; i < 5; i++) this.addPickup('fish', x, up(Y_DOWN), front - 4 + i * 2);
      } else if (OVER.includes(k)) {
        for (let i = 0; i < 6; i++) this.addPickup('fish', x, up(Y_MID + (Y_UP - Y_MID) * ARC[i]), front - 5 + i * 2.4);
      }
      this.rowCursor += plan.gap;
    }
  }

  private addPickup(kind: SimPickup['kind'], x: number, y: number, s: number) {
    const p = { kind, x, y, s };
    this.pickups.push(p);
    this.on.pickup?.(p);
  }

  /**
   * Dica do tutorial quando é hora do gesto. Subir e o rasante duram menos de um segundo: a dica sai perto da
   * fileira, senão quem obedece na hora já desceu.
   */
  private updateHints() {
    const h = this.hints[0];
    if (!h) return;
    const ahead = h.s - this.travel;
    const lead = h.hint === 'lado' ? 1.4 : 0.45;
    if (!h.shown && ahead < this.speed * lead) {
      h.shown = true;
      this.on.hint?.(h.hint);
    }
    if (ahead < -2) {
      this.hints.shift();
      if (!h.done) this.on.hint?.(null);
      if (h.last) this.on.tutorialDone?.();
    }
  }

  private obey(gesture: Hint) {
    const h = this.hints[0];
    if (!h || !h.shown || h.done || h.hint !== gesture) return;
    h.done = true;
    this.on.hint?.(null);
  }

  // ---------- urubu, obstáculos, peixinhos ----------

  private updateRider(dt: number) {
    const vx = LANES[this.lane] - this.px;
    if (this.phase === 'play') this.px += vx * damp(13, dt);
    if (this.airT > 0) {
      this.airT -= dt;
      if (this.airT <= 0) this.targetY = Y_MID;
    }
    if (this.phase === 'play') this.py += (this.targetY - this.py) * damp(this.targetY === Y_MID ? 7 : 11, dt);
    else this.py += (0.5 - this.py) * damp(3, dt);
    if (this.invulT > 0) this.invulT -= dt;
    if (this.stumbleT > 0) this.stumbleT -= dt;
    if (this.magnetT > 0) this.magnetT -= dt;
  }

  private updateObstacles(dt: number) {
    const playing = this.phase === 'play';
    this.obstacles = this.obstacles.filter((o) => {
      if (o.vz && playing) o.s -= o.vz * dt;
      const behind = this.travel - (o.s + o.len / 2);
      if (!o.passed && !o.hit && behind > 1 && playing) {
        o.passed = true;
        if (o.kind === 'onibus') this.count.buses++;
        else if (o.lane === this.lane && UNDER.includes(o.kind)) this.count.under++;
        else if (o.lane === this.lane && OVER.includes(o.kind)) this.count.over++;
      }
      return behind < 20;
    });
  }

  private updatePickups(dt: number) {
    const playing = this.phase === 'play';
    const py = this.py + 0.35;
    this.pickups = this.pickups.filter((p) => {
      if (!playing) return p.s > this.travel - 5;
      const rel = p.s - this.travel;
      if (this.magnetT > 0 && p.kind === 'fish' && rel > -2 && rel < 16) {
        const k = damp(9, dt);
        p.x += (this.px - p.x) * k;
        p.y += (py - p.y) * k;
        p.s += (this.travel - p.s) * k;
      }
      const dx = Math.abs(p.x - this.px),
        dy = Math.abs(p.y - py),
        dz = Math.abs(p.s - this.travel);
      if (dx < 0.95 && dy < 1.0 && dz < 1.0) {
        this.on.take?.(p);
        if (p.kind === 'fish') {
          this.fish++;
          this.on.fish?.(this.fish);
        } else {
          this.count.powers++;
          if (p.kind === 'lata') this.magnetT = MAGNET_TIME;
          else this.setShield(true);
          this.on.power?.(p.kind);
        }
        return false;
      }
      return p.s > this.travel - 5;
    });
  }

  private collide() {
    const bottom = this.py + HB.bottom,
      top = this.py + HB.top;
    for (const o of this.obstacles) {
      if (o.hit) continue;
      // posição relativa no sentido do jogo (negativo = à frente)
      const zc = this.travel - o.s;
      const half = o.len / 2;
      if (zc - half > HB.back || zc + half < HB.front) continue;
      const lx = LANES[o.lane];
      if (Math.abs(this.px - lx) > HB.half + OBST_HALF) continue;
      if (top < o.yMin || bottom > o.yMax) continue;
      if (this.invulT > 0) continue;
      o.hit = true;
      const headOn = o.lane === this.lane && Math.abs(this.px - lx) < 0.45;
      if (this.shield) {
        // o capacete aguenta essa: pisca e segue, sem contar como esbarrão
        this.setShield(false);
        this.invulT = 1.3;
        this.count.saved++;
        this.on.saved?.();
        continue;
      }
      if (headOn || this.stumbleT > 0) {
        this.crash(o.kind);
        return;
      }
      // esbarrão de lado: volta para a faixa de antes, leva um susto
      if (o.lane === this.lane) this.lane = this.prevLane;
      this.stumbleT = 7;
      this.invulT = 0.9;
      this.on.stumble?.();
    }
  }

  private setShield(on: boolean) {
    if (this.shield === on) return;
    this.shield = on;
    this.on.shield?.(on);
  }

  private crash(kind: Kind) {
    this.phase = 'crash';
    this.crashedInto = kind;
    this.crashHeight = this.targetY === Y_UP ? 'alto' : this.targetY === Y_DOWN ? 'rasante' : 'normal';
    this.crashT = 0;
    this.magnetT = 0;
    this.on.hint?.(null);
    this.on.crash?.();
  }
}

/**
 * Refaz uma corrida a partir da semente e dos comandos (no servidor). Devolve o resultado, ou null se os comandos
 * não fazem sentido (fora de ordem, depois do fim) ou se a corrida não acaba dentro de `maxSteps`.
 */
export function replay(opts: SimOptions, inputs: unknown, maxSteps: number): RunStats | null {
  if (!Array.isArray(inputs)) return null;
  const sim = new Sim(opts);
  let i = 0;
  let last = 0;
  for (const it of inputs) {
    if (!Array.isArray(it) || !Number.isInteger(it[0]) || it[0] < last || !['l', 'r', 'u', 'd'].includes(it[1])) return null;
    last = it[0];
  }
  while (sim.phase !== 'over') {
    if (sim.steps > maxSteps) return null;
    while (i < inputs.length && inputs[i][0] === sim.steps) {
      if (sim.phase === 'play') sim.input(inputs[i][1] as Input);
      i++;
    }
    if (i < inputs.length && inputs[i][0] < sim.steps) return null;
    sim.step();
  }
  return i === inputs.length ? sim.stats() : null;
}
