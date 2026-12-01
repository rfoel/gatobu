// As fases: o que vai dos lados da rua, o chão, o fundo e a cara dos obstáculos. A corrida em si (fileiras,
// colisão) é a mesma em todas (src/sim.ts); o tema só muda o desenho. Para uma fase nova: um Theme aqui e os
// objetos dela num arquivo próprio (como src/beach.ts), usando col() e proto() para entrar no pool.
import type * as THREE from 'three';
import * as B from './beach';
import * as P from './props';
import * as SP from './saopaulo';
import type { Kind } from './rules';
import { sidewalk } from './textures';
import { proto } from './toon';

export type ThemeId = 'bairro' | 'praia' | 'sp';

/** Um pedaço de um lado da rua: o que vai nele (x absoluto, dz a partir do meio do pedaço) e o comprimento. */
export interface Block {
  len: number;
  items: { obj: THREE.Object3D; x: number; dz: number }[];
}

export interface Theme {
  id: ThemeId;
  name: string;
  /** Textura da calçada de cada lado (-1 esquerda, 1 direita). */
  walk(side: -1 | 1): THREE.Texture;
  /** Cor do chão depois da calçada. */
  ground(side: -1 | 1): number;
  /** Peças fixas ao longo de toda a rua (o mar, na praia). */
  statics?(L: number, zc: number): THREE.Object3D[];
  /** O próximo pedaço de um lado, a partir de `z0`; `front` é onde está o lado mais adiantado. */
  block(side: -1 | 1, z0: number, front: number): Block;
  poles: boolean;
  flags: boolean;
  /** Morros no fundo: x, z, raio, cor. */
  hills: [number, number, number, number][];
  /** O que mais vai no fundo, longe (os prédios de São Paulo). */
  backdrop?(): THREE.Object3D[];
  /** Começo de corrida: `shown` são os marcos que ainda estão na tela (não voltam nesta corrida). */
  reset?(shown: string[]): void;
  obstacle(kind: Kind): P.ObstacleModel;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

const bairro: Theme = {
  id: 'bairro',
  name: 'Bairro',
  walk: () => sidewalk(),
  ground: () => 0xb9a88e,
  block(s) {
    const b = Math.random() < 0.12 ? P.pooled.wallLot(s) : P.pooled.building(s);
    const items: Block['items'] = [{ obj: b.obj, x: s * 9.2, dz: 0 }];
    const shop = b.obj.userData.shop as string | null;
    if (shop === 'bar' && Math.random() < 0.85) {
      const n = b.len > 4 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const t = P.pooled.barTable();
        t.rotation.y = rnd(0, 1);
        items.push({ obj: t, x: s * 5.3, dz: (i - (n - 1) / 2) * 1.9 });
      }
    } else if (Math.random() < 0.25) items.push({ obj: P.pooled.tree(), x: s * 4.5, dz: rnd(-1, 1) });
    else if (Math.random() < 0.1) items.push({ obj: P.pooled.orelhao(s), x: s * 5.6, dz: 0 });
    else if (Math.random() < 0.15) items.push({ obj: P.pooled.bin(), x: s * 4.1, dz: 0 });
    return { len: b.len + (Math.random() < 0.15 ? rnd(0.3, 1.2) : 0.05), items };
  },
  poles: true,
  flags: true,
  hills: [
    [-60, -215, 34, 0x8fbf9a],
    [10, -235, 44, 0x9cc7a2],
    [75, -210, 30, 0x86b894],
    [-120, -240, 40, 0xa3ccaa],
  ],
  obstacle: (k) => P.pooled.obstacle(k),
};

const beachPool = {
  coqueiro: () => proto('coqueiro', 6, B.coqueiro),
  quiosque: (s: -1 | 1) => proto(`quiosque${s}`, 3, () => B.quiosque(s)),
  guardaSol: () => proto('guardasol', 6, B.guardaSol),
  salvaVidas: () => proto('salvavidas', 1, B.salvaVidas),
  predio(s: -1 | 1) {
    const o = proto(`predio${s}`, 14, () => {
      const b = B.predio(s);
      b.obj.userData.len = b.len;
      return b.obj;
    });
    return { obj: o, x: o.userData.x as number, len: o.userData.len as number };
  },
};
/** Obstáculos da praia que mudam de cara; o resto (kombi, ônibus, moto…) é igual ao bairro. */
const BEACH_OBSTACLES: Partial<Record<Kind, [number, () => P.ObstacleModel]>> = {
  barraca: [4, B.barracaCoco],
  carrinho: [2, B.carrinhoSorvete],
  cacamba: [3, B.cadeiras],
  varal: [5, B.varalCangas],
  faixa: [4, B.faixaPraia],
};

let boardwalkTex: THREE.Texture | null = null;

const praia: Theme = {
  id: 'praia',
  name: 'Praia',
  walk: (s) => (s === 1 ? (boardwalkTex ??= B.boardwalk()) : sidewalk()),
  ground: (s) => (s === 1 ? 0xf0dcaa : 0xb9a88e),
  statics: (L, zc) => B.sea(L, zc),
  block(s) {
    if (s === -1) {
      // a avenida: prédios altos com um recuo entre eles, de jardim com coqueiro ou amendoeira
      const b = beachPool.predio(-1);
      const gap = rnd(1.2, 3.2);
      // dz conta do meio do pedaço (prédio + recuo): o prédio vem primeiro, o recuo depois
      const items: Block['items'] = [{ obj: b.obj, x: b.x, dz: gap / 2 }];
      if (gap > 2.2) {
        const t = Math.random() < 0.6 ? beachPool.coqueiro() : P.pooled.tree();
        items.push({ obj: t, x: rnd(-8, -7), dz: -b.len / 2 });
      }
      if (Math.random() < 0.12) items.push({ obj: P.pooled.bin(), x: -4.1, dz: gap / 2 });
      return { len: b.len + gap, items };
    }
    // do lado do mar: coqueiro no calçadão, quiosque, guarda-sóis na areia, de vez em quando o posto
    const items: Block['items'] = [];
    const r = Math.random();
    if (r < 0.22) items.push({ obj: beachPool.quiosque(1), x: 9, dz: 0 });
    else if (r < 0.3) items.push({ obj: beachPool.salvaVidas(), x: 15, dz: 0 });
    if (Math.random() < 0.7) items.push({ obj: beachPool.coqueiro(), x: rnd(5.4, 6.2), dz: rnd(-2, 2) });
    for (let i = 0; i < 2; i++) if (Math.random() < 0.6) items.push({ obj: beachPool.guardaSol(), x: rnd(11, 21), dz: rnd(-3, 3) });
    return { len: rnd(6, 9), items };
  },
  poles: true,
  flags: false,
  hills: [
    [-70, -220, 46, 0x6fa87c],
    [-10, -250, 36, 0x7fb48a],
    [90, -240, 52, 0x5f9a70],
    [150, -200, 30, 0x86b894],
  ],
  obstacle(k) {
    const o = BEACH_OBSTACLES[k];
    if (!o) return P.pooled.obstacle(k);
    return P.pooled.obstacleFrom(`praia-${k}`, o[0], o[1]);
  },
};

// ---------- São Paulo ----------

const spPool = {
  predio(s: -1 | 1): SP.Placed {
    const o = proto(`sppredio${s}`, 16, () => {
      const b = SP.predioSP(s);
      b.obj.userData.len = b.len;
      b.obj.userData.x = b.x;
      return b.obj;
    });
    return { obj: o, x: o.userData.x as number, len: o.userData.len as number };
  },
  banca: (s: -1 | 1) => proto(`banca${s}`, 1, () => SP.banca(s)),
  landmark(id: string, s: -1 | 1): SP.Placed {
    const o = proto(`marco-${id}${s}`, 1, () => {
      const b = SP.LANDMARKS[id](s);
      b.obj.userData = { ...b.obj.userData, len: b.len, x: b.x, landmark: id };
      return b.obj;
    });
    return { obj: o, x: o.userData.x as number, len: o.userData.len as number };
  },
};

/** Os marcos que ainda vão passar nesta corrida, e quanto falta de rua até o próximo. */
let landmarks: string[] = [];
let untilLandmark = 0;
let clear: { from: number; to: number } | null = null;
const shuffle = <T,>(xs: T[]) => {
  for (let i = xs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [xs[i], xs[j]] = [xs[j], xs[i]];
  }
  return xs;
};

const sp: Theme = {
  id: 'sp',
  name: 'São Paulo',
  walk: () => sidewalk(),
  ground: () => 0xa8a49c,
  block(s, z0, front) {
    // um marco que atravessa a rua (a Liberdade) deixa os dois lados livres em [clear.to, clear.from]
    if (clear && z0 > clear.to && z0 - clear.from < 12) {
      // logo antes do marco: um respiro até o começo dele (sem prédio entrando no viaduto)
      if (z0 <= clear.from + 0.01) return { len: z0 - clear.to, items: [] };
      if (z0 - clear.from < 12) return { len: z0 - clear.from, items: [] };
    }
    // cada lado conta metade: a rua anda junto dos dois lados
    const wide = SP.STREET_WIDE.has(landmarks[0]);
    // o marco largo começa onde o lado mais adiantado está, para não pegar prédio já posto do outro lado (se este
    // lado está muito atrás, como no começo da fase, segue com prédios até chegar perto)
    if (landmarks.length && untilLandmark <= 0 && !(wide && z0 - front > 12)) {
      if (wide && z0 > front + 0.01) return { len: z0 - front, items: [] };
      const id = landmarks.shift()!;
      const m = spPool.landmark(id, s);
      untilLandmark = rnd(160, 280);
      const items: Block['items'] = [{ obj: m.obj, x: m.x, dz: 0 }];
      if (wide) {
        clear = { from: z0, to: z0 - m.len };
        // a cidade ao longe, dos dois lados do viaduto
        for (const side of [-1, 1] as const)
          for (let z = -m.len / 2; z < m.len / 2 - 6; ) {
            const b = spPool.predio(side);
            items.push({ obj: b.obj, x: side * rnd(30, 36), dz: z + b.len / 2 });
            z += b.len + rnd(2, 6);
          }
      }
      return { len: m.len, items };
    }
    const b = spPool.predio(s);
    const gap = Math.random() < 0.25 ? rnd(0.3, 1.5) : 0.05;
    const items: Block['items'] = [{ obj: b.obj, x: b.x, dz: gap / 2 }];
    const r = Math.random();
    if (r < 0.3) {
      // árvore menor e perto do meio-fio, para a copa não entrar na marquise
      const t = P.pooled.tree();
      t.scale.setScalar(0.85);
      items.push({ obj: t, x: s * 4.3, dz: rnd(-1, 1) });
    } else if (r < 0.38) items.push({ obj: spPool.banca(s), x: s * 5.2, dz: 0 });
    else if (r < 0.46) items.push({ obj: P.pooled.orelhao(s), x: s * 5.6, dz: 0 });
    else if (r < 0.56) items.push({ obj: P.pooled.bin(), x: s * 4.1, dz: 0 });
    untilLandmark -= (b.len + gap) / 2;
    return { len: b.len + gap, items };
  },
  poles: true,
  flags: false,
  hills: [],
  backdrop: () => [SP.skyline()],
  reset(shown) {
    landmarks = shuffle(Object.keys(SP.LANDMARKS).filter((id) => !shown.includes(id)));
    untilLandmark = rnd(40, 90);
    if (!shown.length) clear = null;
  },
  obstacle: (k) => P.pooled.obstacle(k),
};

export const THEMES: Record<ThemeId, Theme> = { bairro, praia, sp };
