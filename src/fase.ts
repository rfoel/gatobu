// O molde de uma fase e as peças que toda fase usa. A corrida em si (fileiras, colisão) é a mesma em todas
// (src/sim.ts); a fase só muda o desenho: o que vai dos lados da rua, o chão, o fundo e a cara dos obstáculos.
//
// Fase nova, em três passos:
//   1. um arquivo com os objetos e o `Theme` da fase (veja src/miami.ts, o exemplo mais simples), usando col() para
//      as cores chapadas e `placed`/`proto` para entrar no pool;
//   2. a fase em `THEMES` (src/themes.ts), que é a ordem das abas do menu;
//   3. obstáculo trocado vai em `obstacles`, no mesmo tamanho de DIMS (src/rules.ts).
// Brilho que acende no entardecer e à noite (néon, janela acesa): um sprite com `userData.neon = true` (ver `glow`).
import * as THREE from 'three';
import * as P from './props';
import type { Kind } from './rules';
import { cel, keyed, mesh, proto, texMat } from './toon';

const { cached, pick } = P.kit;

/** Um pedaço de um lado da rua: o que vai nele (x absoluto, dz a partir do meio do pedaço) e o comprimento. */
export interface Block {
  len: number;
  items: { obj: THREE.Object3D; x: number; dz: number }[];
}

/** Um objeto já com a posição (x absoluto, da frente na beira da calçada) e o comprimento ao longo da rua. */
export interface Placed {
  obj: THREE.Object3D;
  x: number;
  len: number;
}

export interface Theme {
  /** Nome da aba no menu. */
  name: string;
  /** Textura da calçada de cada lado (-1 esquerda, 1 direita). */
  walk(side: -1 | 1): THREE.Texture;
  /** Cor do chão depois da calçada. */
  ground(side: -1 | 1): number;
  /** Peças fixas ao longo de toda a rua (o mar, na praia). */
  statics?(L: number, zc: number): THREE.Object3D[];
  /** O próximo pedaço de um lado, a partir de `z0`; `front` é onde está o lado mais adiantado. */
  block(side: -1 | 1, z0: number, front: number): Block;
  /** Postes com fiação e tênis pendurado (do bairro). */
  poles?: boolean;
  /** Bandeirinhas de festa junina atravessando a rua. */
  flags?: boolean;
  /** Morros no fundo: x, z, raio, cor. */
  hills?: [number, number, number, number][];
  /** O que mais vai no fundo, longe (os prédios de São Paulo). */
  backdrop?(): THREE.Object3D[];
  /** Começo de corrida: `shown` são os marcos que ainda estão na tela (não voltam nesta corrida). */
  reset?(shown: string[]): void;
  /** Obstáculos com outra cara nesta fase: quantas versões no pool e o modelo. O resto é o do bairro. */
  obstacles?: Partial<Record<Kind, [number, () => P.ObstacleModel]>>;
}

/** O obstáculo `kind` com a cara da fase `id`. */
export function obstacleOf(id: string, theme: Theme, kind: Kind): P.ObstacleModel {
  const o = theme.obstacles?.[kind];
  return o ? P.pooled.obstacleFrom(`${id}-${kind}`, o[0], o[1]) : P.pooled.obstacle(kind);
}

// ---------- pool ----------

/** Como `proto`, para objetos com posição e comprimento: monta até `variety` e depois só clona. */
export function placed(key: string, variety: number, make: () => Placed): Placed {
  const o = proto(key, variety, () => {
    const b = make();
    b.obj.userData = { ...b.obj.userData, len: b.len, x: b.x };
    return b.obj;
  });
  return { obj: o, x: o.userData.x as number, len: o.userData.len as number };
}

/** Faz uma vez só, na primeira vez que pedirem (textura de calçada, por exemplo). */
export function once<T>(make: () => T): () => T {
  let v: T | undefined;
  return () => (v ??= make());
}

export const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export function shuffle<T>(xs: T[]): T[] {
  for (let i = xs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [xs[i], xs[j]] = [xs[j], xs[i]];
  }
  return xs;
}

// ---------- fachadas ----------

export const OPX = 48; // pixels por unidade nas fachadas pintadas em canvas

const texPools = new Map<string, THREE.Texture[]>();
/** Até `n` texturas por chave, sorteadas e reaproveitadas. */
export function pooledTex(key: string, n: number, make: () => THREE.Texture): THREE.Texture {
  let list = texPools.get(key);
  if (!list) texPools.set(key, (list = []));
  if (list.length < n) list.push(make());
  return pick(list);
}

/** Plano de frente para a rua (fachada) com a textura repetida `rep` vezes na altura. */
export function front(w: number, h: number, rep: number, map: THREE.Texture, side: -1 | 1, fx: number, y: number): THREE.Mesh {
  const geo = cached(`orla${w}x${h}x${rep}`, () => {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * rep);
    return g;
  });
  const m = mesh(geo, texMat(map), false);
  m.position.set(fx - side * 0.01, y, 0);
  m.rotation.y = -side * (Math.PI / 2);
  m.userData.noOutline = true;
  return m;
}

// ---------- fundo ----------

export interface FarSpec {
  /** Nome do material (um por fase). */
  key: string;
  n: number;
  x: [number, number];
  z: [number, number];
  w: [number, number];
  d: [number, number];
  /** Altura de um prédio em `x`. */
  h(x: number): number;
  colors: number[];
}

/** Prédios ao longe, sem detalhe: caixas de uma cor numa malha só (a cidade no horizonte). */
export function farBuildings(spec: FarSpec): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < spec.n; i++) {
    const x = rnd(...spec.x);
    const h = spec.h(x);
    const b = new THREE.BoxGeometry(rnd(...spec.w), h, rnd(...spec.d)).toNonIndexed();
    b.translate(x, h / 2 - 2, rnd(...spec.z));
    const c = new THREE.Color(pick(spec.colors));
    const n = b.getAttribute('position').count;
    const arr = new Float32Array(n * 3);
    for (let j = 0; j < n; j++) arr.set([c.r, c.g, c.b], j * 3);
    b.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
    parts.push(b);
  }
  let total = 0;
  for (const p of parts) total += p.getAttribute('position').count;
  const pos = new Float32Array(total * 3),
    nor = new Float32Array(total * 3),
    colr = new Float32Array(total * 3);
  let o = 0;
  for (const p of parts) {
    const n = p.getAttribute('position').count;
    pos.set(p.getAttribute('position').array as Float32Array, o * 3);
    nor.set(p.getAttribute('normal').array as Float32Array, o * 3);
    colr.set(p.getAttribute('color').array as Float32Array, o * 3);
    o += n;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colr, 3));
  return new THREE.Mesh(geo, keyed(spec.key, () => cel({ vertexColors: true, fog: false })));
}
