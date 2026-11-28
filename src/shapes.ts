// Formas do gato e do urubu (rider.ts), as mesmas da Retrucada (../zap/src/shapes.ts): em vez de esferas e caixas
// encaixadas, malhas contínuas.
// - sweep: uma seção oval que anda por um caminho mudando de tamanho (corpo, pescoço, pata, pena, bico).
// - bend: o caminho de um membro dobrado, com a dobra arredondada (o cotovelo do gato).
// - grid: uma superfície qualquer dada por uma função (cabeça, asa, cascas de listra e de pena).
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type V3 = THREE.Vector3;
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * Curva suave por pontos-chave [x, a, b, …] (x crescente): devolve os valores interpolados em x (Hermite com as
 * tangentes de Catmull-Rom; fora dos extremos, repete o primeiro ou o último).
 */
export function curve(keys: number[][]): (x: number) => number[] {
  const n = keys.length;
  const slope = (i: number, c: number) => {
    const lo = Math.max(0, i - 1),
      hi = Math.min(n - 1, i + 1);
    return (keys[hi][c] - keys[lo][c]) / (keys[hi][0] - keys[lo][0]);
  };
  return (x) => {
    if (x <= keys[0][0]) return keys[0].slice(1);
    if (x >= keys[n - 1][0]) return keys[n - 1].slice(1);
    let i = 0;
    while (keys[i + 1][0] < x) i++;
    const h = keys[i + 1][0] - keys[i][0];
    const t = (x - keys[i][0]) / h;
    const t2 = t * t,
      t3 = t2 * t;
    const out: number[] = [];
    for (let c = 1; c < keys[i].length; c++) {
      out.push((2 * t3 - 3 * t2 + 1) * keys[i][c] + (t3 - 2 * t2 + t) * h * slope(i, c) + (-2 * t3 + 3 * t2) * keys[i + 1][c] + (t3 - t2) * h * slope(i + 1, c));
    }
    return out;
  };
}

/** Uma seção da varredura: centro, direção do caminho e os raios (a: de lado; b: para a frente; b2: para trás). */
export interface Ring {
  p: V3;
  t: V3;
  a: number;
  b: number;
  b2?: number;
  /** Expoente da superelipse: 2 = oval, mais que isso = mais quadrada. */
  n?: number;
}

/**
 * Malha que liga as seções em ordem. `side` é para onde aponta o raio `a`; o raio `b` aponta para t × side.
 * capA / capB fecham as pontas com uma tampa.
 */
export function sweep(rings: Ring[], side: V3, o: { seg?: number; capA?: boolean; capB?: boolean } = {}): THREE.BufferGeometry {
  const seg = o.seg ?? 20;
  const pos: number[] = [];
  const idx: number[] = [];
  const n1 = v3(),
    n2 = v3();
  for (const r of rings) {
    n1.copy(side).addScaledVector(r.t, -side.dot(r.t)).normalize();
    n2.crossVectors(r.t, n1);
    const e = 2 / (r.n ?? 2);
    for (let k = 0; k < seg; k++) {
      const f = (k / seg) * Math.PI * 2;
      const c = Math.cos(f),
        s = Math.sin(f);
      const x = r.a * Math.sign(c) * Math.abs(c) ** e;
      const y = (s >= 0 ? r.b : (r.b2 ?? r.b)) * Math.sign(s) * Math.abs(s) ** e;
      pos.push(r.p.x + n1.x * x + n2.x * y, r.p.y + n1.y * x + n2.y * y, r.p.z + n1.z * x + n2.z * y);
    }
  }
  const last = rings.length - 1;
  for (let i = 0; i < last; i++) {
    for (let k = 0; k < seg; k++) {
      const a = i * seg + k,
        b = i * seg + ((k + 1) % seg);
      idx.push(a, b, a + seg, b, b + seg, a + seg);
    }
  }
  for (const [on, i, flip] of [
    [o.capA, 0, true],
    [o.capB, last, false],
  ] as const) {
    if (!on) continue;
    const c = pos.length / 3;
    pos.push(rings[i].p.x, rings[i].p.y, rings[i].p.z);
    for (let k = 0; k < seg; k++) {
      const a = i * seg + k,
        b = i * seg + ((k + 1) % seg);
      if (flip) idx.push(c, b, a);
      else idx.push(c, a, b);
    }
  }
  return finish(pos, idx);
}

function finish(pos: number[], idx: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  // pontos repetidos (polos, pontas que fecham) viram um só: a luz e o contorno ficam lisos ali
  const merged = mergeVertices(g, 1e-5);
  merged.computeVertexNormals();
  return merged;
}

/** Seções que fecham a ponta de uma varredura em redondo (de `r` para fora, na direção `dir`). */
export function dome(r: Ring, dir: 1 | -1, steps = 5, depth = Math.min(r.a, r.b)): Ring[] {
  const out: Ring[] = [];
  for (let j = 1; j <= steps; j++) {
    const ang = (j / steps) * (Math.PI / 2) * 0.96;
    const k = Math.cos(ang);
    out.push({ ...r, p: r.p.clone().addScaledVector(r.t, dir * depth * Math.sin(ang)), a: r.a * k, b: r.b * k, b2: r.b2 === undefined ? undefined : r.b2 * k });
  }
  return dir === 1 ? out : out.reverse();
}

/** Caminho de um membro dobrado: de a até c passando por b, com a quina arredondada. u vai de 0 (a) a 1 (a dobra) a 2 (c). */
export interface Bend {
  at(u: number): { p: V3; t: V3 };
  /** Eixo da dobra (perpendicular ao plano do membro): o "lado" das seções. */
  axis: V3;
}

export function bend(a: V3, b: V3, c: V3, radius: number): Bend {
  const d1 = b.clone().sub(a),
    d2 = c.clone().sub(b);
  const len1 = d1.length(),
    len2 = d2.length();
  d1.normalize();
  d2.normalize();
  const theta = Math.acos(clamp(d1.dot(d2), -1, 1));
  const axis = d1.clone().cross(d2);
  if (axis.lengthSq() < 1e-8) axis.set(1, 0, 0).cross(d1);
  axis.normalize();
  const tan = Math.tan(theta / 2);
  const cut = Math.min(radius * tan, 0.45 * Math.min(len1, len2));
  const R = tan > 1e-4 ? cut / tan : 0;
  // para dentro da curva
  const inward = d2.clone().addScaledVector(d1, -d2.dot(d1));
  if (inward.lengthSq() > 1e-10) inward.normalize();
  const start = b.clone().addScaledVector(d1, -cut),
    end = b.clone().addScaledVector(d2, cut);
  const center = start.clone().addScaledVector(inward, R);
  const L1 = len1 - cut,
    L2 = len2 - cut,
    arc = R * theta;
  const half1 = L1 + arc / 2,
    half2 = L2 + arc / 2;
  return {
    axis,
    at(u) {
      const s = u <= 1 ? u * half1 : half1 + (u - 1) * half2;
      if (s <= L1 || R === 0) {
        if (s <= L1) return { p: a.clone().addScaledVector(d1, s), t: d1.clone() };
        return { p: end.clone().addScaledVector(d2, s - L1), t: d2.clone() };
      }
      if (s < L1 + arc) {
        const ang = (s - L1) / R;
        return {
          p: center
            .clone()
            .addScaledVector(inward, -R * Math.cos(ang))
            .addScaledVector(d1, R * Math.sin(ang)),
          t: inward
            .clone()
            .multiplyScalar(Math.sin(ang))
            .addScaledVector(d1, Math.cos(ang))
            .normalize(),
        };
      }
      return { p: end.clone().addScaledVector(d2, s - L1 - arc), t: d2.clone() };
    },
  };
}

export interface TubeOpts {
  seg?: number;
  /** Seções por unidade de u. */
  density?: number;
  /** Ponta redonda no começo / no fim. */
  domeA?: boolean;
  domeB?: boolean;
  capA?: boolean;
  capB?: boolean;
  /** Barra no começo / no fim: a borda vira para dentro até estes raios [a, b] (a espessura do pano). */
  rimA?: [number, number];
  rimB?: [number, number];
  n?: number;
}

/** Trecho de um membro (de u0 a u1) com os raios [a (de lado), b (no plano da dobra)] dados por `rad(u)`. */
export function tube(path: Bend, u0: number, u1: number, rad: (u: number) => number[], o: TubeOpts = {}): THREE.BufferGeometry {
  const steps = Math.max(2, Math.ceil((u1 - u0) * (o.density ?? 20)));
  let rings: Ring[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = lerp(u0, u1, i / steps);
    const { p, t } = path.at(u);
    const [a, b] = rad(u);
    rings.push({ p, t, a, b: b ?? a, n: o.n });
  }
  if (o.rimA) rings.unshift({ ...rings[0], a: o.rimA[0], b: o.rimA[1] });
  if (o.rimB) rings.push({ ...rings[rings.length - 1], a: o.rimB[0], b: o.rimB[1] });
  if (o.domeA) rings = [...dome(rings[0], -1), ...rings];
  if (o.domeB) rings = [...rings, ...dome(rings[rings.length - 1], 1)];
  return sweep(rings, path.axis, { seg: o.seg ?? 18, capA: o.capA ?? o.domeA, capB: o.capB ?? o.domeB });
}

/**
 * Tira que passa pelos pontos (curva suave), com os raios [a (para `side`), b] dados por `rad(s)`, s de 0 a 1:
 * mecha de cabelo, alça, cordão, bigode, haste dos óculos.
 */
export function strand(points: V3[], side: V3, rad: (s: number) => number[], o: { seg?: number; steps?: number; capA?: boolean; capB?: boolean; n?: number; closed?: boolean } = {}): THREE.BufferGeometry {
  const steps = o.steps ?? 12;
  const path = new THREE.CatmullRomCurve3(points, o.closed ?? false, 'centripetal');
  const rings: Ring[] = [];
  for (let i = 0; i <= steps; i++) {
    const s = i / steps;
    const [a, b] = rad(s);
    rings.push({ p: path.getPoint(s), t: path.getTangent(s), a, b: b ?? a, n: o.n });
  }
  return sweep(rings, side, { seg: o.seg ?? 10, capA: o.capA ?? !o.closed, capB: o.capB ?? !o.closed });
}

/**
 * Superfície dada por uma função: fn(i, j) é o ponto da coluna i (0…cols) e da linha j (0…rows). `closed`: a
 * última coluna emenda na primeira. A frente da superfície é para onde aponta (coluna seguinte) × (linha seguinte);
 * `flip` vira.
 */
export function grid(cols: number, rows: number, fn: (i: number, j: number) => V3, o: { closed?: boolean; flip?: boolean } = {}): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const w = o.closed ? cols : cols + 1;
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i < w; i++) {
      const p = fn(i, j);
      pos.push(p.x, p.y, p.z);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * w + i,
        b = j * w + ((i + 1) % w),
        c = a + w,
        d = b + w;
      if (o.flip) idx.push(a, c, b, b, c, d);
      else idx.push(a, b, c, b, d, c);
    }
  }
  return finish(pos, idx);
}
