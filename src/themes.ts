// As fases: o que vai dos lados da rua, o chão, o fundo e a cara dos obstáculos. A corrida em si (fileiras,
// colisão) é a mesma em todas (src/sim.ts); o tema só muda o desenho. Para uma fase nova: um Theme aqui e os
// objetos dela num arquivo próprio (como src/beach.ts), usando col() e proto() para entrar no pool.
import type * as THREE from 'three';
import * as B from './beach';
import * as P from './props';
import type { Kind } from './rules';
import { sidewalk } from './textures';
import { proto } from './toon';

export type ThemeId = 'bairro' | 'praia';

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
  /** O próximo pedaço de cada lado. */
  block(side: -1 | 1): Block;
  poles: boolean;
  flags: boolean;
  /** Morros no fundo: x, z, raio, cor. */
  hills: [number, number, number, number][];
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

export const THEMES: Record<ThemeId, Theme> = { bairro, praia };
