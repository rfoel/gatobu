// Regras puras do percurso, sem three.js: velocidade, sorteio com semente e o plano de cada fileira de obstáculos.
// O jogo (src/game.ts), o servidor (server/app.ts, para conferir a distância) e os testes (test/) usam as mesmas
// contas daqui: mudou a velocidade, muda para todo mundo junto.

// ---------- velocidade ----------

const V0 = 14;
const V1 = 32;
/** Segundos até chegar em V1; depois sobe devagar (LATE por segundo). */
const RAMP = 150;
const LATE = 0.03;
const ACC = (V1 - V0) / RAMP;
const RAMP_DIST = V0 * RAMP + (ACC * RAMP * RAMP) / 2;

/** Velocidade aos `t` segundos de corrida. */
export function speedAt(t: number): number {
  return t < RAMP ? V0 + ACC * t : V1 + LATE * (t - RAMP);
}

/** Distância voada em `t` segundos (a integral de speedAt). */
export function distanceAt(t: number): number {
  const a = Math.min(t, RAMP);
  const b = Math.max(0, t - RAMP);
  return V0 * a + (ACC * a * a) / 2 + V1 * b + (LATE * b * b) / 2;
}

/** Quantos segundos leva para voar `s` metros (o inverso de distanceAt). */
export function timeAt(s: number): number {
  if (s <= 0) return 0;
  if (s <= RAMP_DIST) return (-V0 + Math.sqrt(V0 * V0 + 2 * ACC * s)) / ACC;
  const r = s - RAMP_DIST;
  return RAMP + (-V1 + Math.sqrt(V1 * V1 + 2 * LATE * r)) / LATE;
}

/** Dificuldade (0 → 1 nos primeiros 2,5 minutos) de quem está a `s` metros do começo. */
export const difficultyAt = (s: number) => Math.min(1, timeAt(s) / RAMP);

// ---------- sorteio com semente ----------

export type Rng = () => number;

/** mulberry32: rápido e igual em todo navegador, para o desafio do dia sair o mesmo para todos. */
export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Semente a partir de um texto (FNV-1a). */
export function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** Dia no horário de Brasília (AAAA-MM-DD): vira o ranking de hoje e a semente do desafio do dia. */
export function dayKey(ms: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);
}

export const dailySeed = (day: string) => seedOf(`gatobu:desafio:${day}`);

// ---------- fileiras ----------

export type Kind = 'kombi' | 'onibus' | 'barraca' | 'carrinho' | 'cacamba' | 'varal' | 'faixa' | 'moto' | 'bicicleta' | 'carrosom';
/** Por cima destes se passa subindo; por baixo de varal e faixa, no rasante; ônibus, só trocando de faixa. */
export const OVER: readonly Kind[] = ['kombi', 'barraca', 'carrinho', 'cacamba', 'moto', 'bicicleta', 'carrosom'];
export const UNDER: readonly Kind[] = ['varal', 'faixa'];

/**
 * Tamanho de cada obstáculo para a colisão: comprimento ao longo da rua e a faixa de altura que bloqueia. Os
 * modelos (src/props.ts e os temas) têm de caber nisso; o servidor usa estes números para refazer a corrida.
 */
export const DIMS: Record<Kind, { len: number; yMin: number; yMax: number }> = {
  kombi: { len: 4.1, yMin: 0, yMax: 2.15 },
  onibus: { len: 9, yMin: 0, yMax: 3.4 },
  barraca: { len: 1.6, yMin: 0, yMax: 2.65 },
  carrinho: { len: 1.2, yMin: 0, yMax: 2.65 },
  cacamba: { len: 3.4, yMin: 0, yMax: 1.75 },
  varal: { len: 0.4, yMin: 1.75, yMax: 5.2 },
  faixa: { len: 0.4, yMin: 1.75, yMax: 4.4 },
  moto: { len: 2, yMin: 0, yMax: 1.75 },
  bicicleta: { len: 1.8, yMin: 0, yMax: 1.7 },
  carrosom: { len: 4, yMin: 0, yMax: 2.5 },
};

export type Power = 'lata' | 'capacete';
/** Dica do tutorial para a fileira: o gesto que passa por ela. */
export type Hint = 'lado' | 'cima' | 'baixo';

export interface RowPlan {
  /** O que tem em cada faixa (esquerda, meio, direita). */
  kinds: (Kind | null)[];
  /** Velocidade própria vindo na sua direção (0 = parado). */
  vz: number[];
  /** Faixa dos peixinhos (ou do poder, se a faixa estiver livre). */
  pickupLane: number;
  power: Power | null;
  hint: Hint | null;
  /** Metros até a próxima fileira. */
  gap: number;
}

/** Quem anda na sua direção: [chance no começo, a mais com a dificuldade], velocidade mínima e máxima. */
const MOVING: Partial<Record<Kind, [[number, number], number, number]>> = {
  onibus: [[0.3, 0.4], 5, 9],
  kombi: [[0.15, 0.35], 5, 9],
  moto: [[0.5, 0.4], 6, 10],
  bicicleta: [[0.6, 0.3], 2.5, 4.5],
  carrosom: [[0.4, 0.4], 3, 6],
};

/** Começo de toda corrida: uma coisa por fileira, nada andando e mais espaço. */
export const WARMUP = 260;
/** Fileiras do tutorial (primeira corrida): cada uma pede um gesto. */
const TUTORIAL: { kinds: (Kind | null)[]; hint: Hint }[] = [
  { kinds: [null, 'onibus', null], hint: 'lado' },
  { kinds: ['barraca', 'barraca', 'barraca'], hint: 'cima' },
  { kinds: ['varal', 'varal', 'varal'], hint: 'baixo' },
];
export const TUTORIAL_ROWS = TUTORIAL.length;
/** Fileiras mínimas entre um capacete e outro no percurso (o primeiro também espera isso). */
const HELMET_ROWS = 110;

/**
 * O percurso: sorteia as fileiras em ordem. Tudo depende só da semente e da distância de cada fileira (não do
 * tempo de cada quadro), então a mesma semente dá o mesmo percurso em qualquer aparelho.
 */
export class Course {
  private index = 0;
  private rowsSincePower = 8;
  /** O capacete é raro (e se compra na lojinha): só depois de muitas fileiras sem nenhum. */
  private rowsSinceHelmet = 0;

  constructor(
    private rand: Rng,
    private tutorial = false,
  ) {}

  private range = (a: number, b: number) => a + this.rand() * (b - a);

  private pickKind(d: number): Kind {
    const table: [Kind, number][] = [
      ['kombi', 3],
      ['onibus', 1.5 + d * 1.5],
      ['barraca', 3],
      ['carrinho', 2],
      ['cacamba', 2],
      ['varal', 2.2],
      ['faixa', 1.8],
      // os novos entram aos poucos: quase nada no começo
      ['moto', 0.4 + d * 1.4],
      ['bicicleta', 0.6 + d * 0.8],
      ['carrosom', 0.3 + d * 1.2],
    ];
    let t = this.rand() * table.reduce((a, [, w]) => a + w, 0);
    for (const [k, w] of table) if ((t -= w) <= 0) return k;
    return 'barraca';
  }

  /** A próxima fileira, a `dist` metros do começo da corrida. */
  next(dist: number): RowPlan {
    const i = this.index++;
    const v = speedAt(timeAt(dist));
    if (this.tutorial && i < TUTORIAL.length) {
      const t = TUTORIAL[i];
      // peixinhos numa faixa que dá para pegar fazendo o gesto da dica
      return { kinds: [...t.kinds], vz: [0, 0, 0], pickupLane: t.hint === 'lado' ? 0 : 1, power: null, hint: t.hint, gap: v * 2.6 };
    }
    const d = difficultyAt(dist);
    const warm = dist < WARMUP;
    const lanes = [0, 1, 2];
    for (let j = 2; j > 0; j--) {
      const k = Math.floor(this.rand() * (j + 1));
      [lanes[j], lanes[k]] = [lanes[k], lanes[j]];
    }
    const r = this.rand();
    const n = warm ? 1 : r < 0.42 - d * 0.22 ? 1 : r < 0.85 ? 2 : 3;
    const kinds: (Kind | null)[] = [null, null, null];
    let buses = 0;
    for (let j = 0; j < n; j++) {
      let k = this.pickKind(d);
      // nunca fecha tudo: no máximo um ônibus se as três faixas têm algo, dois se sobra uma livre
      if (k === 'onibus' && buses >= (n === 3 ? 1 : 2)) k = (['barraca', 'varal', 'kombi'] as const)[Math.floor(this.rand() * 3)];
      if (k === 'onibus') buses++;
      kinds[lanes[j]] = k;
    }
    const vz = kinds.map((k) => {
      if (warm || !k) return 0;
      const m = MOVING[k];
      if (!m) return 0;
      const [[base, more], lo, hi] = m;
      if (this.rand() >= base + d * more) return 0;
      return this.range(lo, hi);
    });
    const pickupLane = Math.floor(this.rand() * 3);
    let power: Power | null = null;
    if (!kinds[pickupLane] && this.rowsSincePower > 16 && this.rand() < 0.35) {
      this.rowsSincePower = 0;
      power = this.rowsSinceHelmet > HELMET_ROWS && this.rand() < 0.3 ? 'capacete' : 'lata';
      if (power === 'capacete') this.rowsSinceHelmet = 0;
    }
    this.rowsSincePower++;
    this.rowsSinceHelmet++;
    const gap = (v * (1.5 - 0.62 * d) + this.range(0, 7)) * (warm ? 1.3 : 1);
    return { kinds, vz, pickupLane, power, hint: null, gap };
  }
}
