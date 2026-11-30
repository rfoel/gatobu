// O gato caramelo (de óculos de aviador e lenço vermelho) montado no urubu, modelados à mão em código com as
// formas de shapes.ts: corpo, pescoço e patas contínuos, cabeças numa malha só, asas com perfil (grossas na
// frente, finas atrás), penas recortadas na borda e as "pontas dos dedos" uma a uma.
// Coordenadas locais: o urubu olha para -z (para onde se voa), y = 0 é o centro do corpo dele.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { bend, clamp, curve, dome, grid, lerp, type Ring, smooth, strand, sweep, tube } from './shapes';
import { DEFAULT_LOOK, type Look, lookColor, lookItem } from './shop';
import { cel, col, compact, keyed, mesh, outlineMat } from './toon';

const OUTLINE = outlineMat(0x2e2228, 0.018);

const BASE = {
  feather: 0x34303a,
  featherDark: 0x2b2830,
  featherLight: 0x5a4a48,
  skin: 0x6a6266,
  wrinkle: 0x564e52,
  cere: 0x4a4245,
  beak: 0xeee4cf,
  patch: 0xd8d2c8,
  leg: 0x9a948c,
  cat: 0xe8994a,
  catDark: 0xc0702e,
  cream: 0xf8e6c6,
  pink: 0xee8a98,
  eye: 0x2a1e22,
  white: 0xffffff,
  whisker: 0xfbf4e6,
  scarf: 0xd94b3b,
  goggle: 0x7a4f2e,
  glass: 0x9fd6e0,
  /** Cores que são ouro (o urubu e o gato dourados da lojinha): pintadas com metal em vez de cor chapada. */
  gold: [] as number[],
};
/** As cores do boneco que está sendo montado (o visual da lojinha troca lenço, lente e penas). */
let C = BASE;

const mix = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();

function palette(look: Look): typeof BASE {
  const urubu = lookItem(look, 'urubu');
  const feather = urubu.color;
  const coat = lookItem(look, 'gato');
  return {
    ...BASE,
    feather,
    featherDark: urubu.shade ?? mix(feather, 0x000000, 0.18),
    featherLight: urubu.light ?? mix(feather, 0xc8b8a8, 0.22),
    gold: [...(urubu.metal ? [feather, urubu.shade!, urubu.light!] : []), ...(coat.metal ? [coat.color, coat.shade!, coat.light!] : [])],
    cat: coat.color,
    catDark: coat.shade ?? BASE.catDark,
    cream: coat.light ?? BASE.cream,
    scarf: lookColor(look, 'lenco'),
    glass: lookColor(look, 'oculos'),
  };
}

/**
 * Ouro de verdade: metal polido que pega o brilho do sol e o reflexo do céu (o resto do boneco é cor chapada).
 * Um pouco de luz própria para não ficar marrom na sombra.
 */
const ouro = (color: number) =>
  keyed(`ouro-${color}`, () => {
    const m = cel({ color, metalness: 1, roughness: 0.3, envMapIntensity: 0.9, emissive: mix(color, 0x000000, 0.6), emissiveIntensity: 0.3 });
    m.userData.metal = true; // o jogo põe o reflexo do céu (game.ts, makeRider)
    return m;
  });
/** Material de uma cor do boneco: ouro, se a cor for de ouro; senão, a cor chapada de sempre. */
const paint = (color: number) => (C.gold.includes(color) ? ouro(color) : col(color));

type V3 = THREE.Vector3;
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const X = v3(1, 0, 0),
  Y = v3(0, 1, 0);
const DEG = Math.PI / 180;

function sphere(r: number, color: number, x: number, y: number, z: number, s: [number, number, number] = [1, 1, 1], seg = 18): THREE.Mesh {
  const m = mesh(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75)), paint(color));
  m.position.set(x, y, z);
  m.scale.set(...s);
  return m;
}

function plain<T extends THREE.Object3D>(o: T): T {
  o.userData.noOutline = true;
  return o;
}

/** Vira a malha se ela ficou do avesso (`inside`: um ponto de dentro, perto de cada vértice). */
function outward(geom: THREE.BufferGeometry, inside: (p: V3) => V3): THREE.BufferGeometry {
  const pos = geom.getAttribute('position'),
    nor = geom.getAttribute('normal');
  const p = v3(),
    n = v3();
  let sum = 0;
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    sum += n.dot(p.clone().sub(inside(p)));
  }
  const idx = geom.index;
  if (sum < 0 && idx) {
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i);
      idx.setX(i, idx.getX(i + 1));
      idx.setX(i + 1, a);
    }
    idx.needsUpdate = true;
    geom.computeVertexNormals();
  }
  return geom;
}

/** Superfície dada por dois parâmetros, com o ponto afastado `off` para fora. */
type Surf = (a: number, b: number, off?: number) => V3;
function surface(raw: (a: number, b: number) => V3, inside: (p: V3) => V3): Surf {
  return (a, b, off = 0) => {
    const p = raw(a, b);
    if (!off) return p;
    const e = 2e-3;
    const out = p.clone().sub(inside(p));
    const n = raw(a + e, b)
      .sub(raw(a - e, b))
      .cross(raw(a, b + e).sub(raw(a, b - e)));
    if (n.lengthSq() < 1e-16) n.copy(out);
    n.normalize();
    if (n.dot(out) < 0) n.negate();
    return p.addScaledVector(n, off);
  };
}

/**
 * Casca sobre uma superfície (listra, tira, mancha): `at(s, v)` dá os parâmetros e o afastamento de cada ponto,
 * com s de lado e v de comprido, de 0 a 1. As bordas de v viram para dentro: a espessura da peça.
 */
function shell(surf: Surf, at: (s: number, v: number) => [number, number, number], o: { cols: number; rows: number; closed?: boolean }, inside: (p: V3) => V3): THREE.BufferGeometry {
  const g = grid(
    o.cols,
    o.rows + 2,
    (i, j) => {
      const jj = j - 1;
      const [a, b, off] = at(i / o.cols, clamp(jj / o.rows));
      return surf(a, b, jj < 0 || jj > o.rows ? -0.012 : off);
    },
    { closed: o.closed },
  );
  return outward(g, inside);
}

// ---------- asa ----------
// A asa é dada pela envergadura (u, de 0 na raiz a 1 na ponta) e pela corda (c, de 0 na borda da frente a 1 na de
// trás): grossa na frente, afinando para trás, um pouco arqueada. As penas são recortes na borda de trás.

interface Wing {
  /** Comprimento. */
  len: number;
  /** z da borda da frente e da de trás em u. */
  le: (u: number) => number;
  te: (u: number) => number;
  /** Meia espessura no ponto mais grosso. */
  thick: (u: number) => number;
}

const airfoil = (c: number) => Math.sin(Math.PI * clamp(c) ** 0.55) ** 0.9;

/** Ponto da asa: por cima (side 1) ou por baixo (-1), `lift` afastado da superfície. `s`: o lado da asa. */
function wingAt(w: Wing, s: number, u: number, c: number, side: 1 | -1, lift = 0, fade = 1): V3 {
  // nas duas pontas a asa fecha (a raiz some no corpo; o punho, na parte de fora)
  const ends = Math.min(1, u / 0.03, (1 - u) / 0.03) ** 0.5;
  const y = -0.05 * c * c + 0.02 * Math.sin(Math.PI * c) + side * ((side > 0 ? 1 : 0.45) * w.thick(u) * airfoil(c) + lift * fade) * ends;
  return v3(s * u * w.len, y, lerp(w.le(u), w.te(u), c));
}

interface Layer {
  cols: number;
  /** Por cima: até que fração da corda (a partir da borda da frente). */
  top?: (u: number) => number;
  /** Por baixo: de que fração da corda até qual. */
  under?: [number, number];
  /** Camada por cima da asa (penas cobertoras, mancha): quanto fica afastada. Sem isto, é a própria asa. */
  lift?: number;
  /** Trecho da envergadura que a camada cobre (padrão: toda). */
  span?: [number, number];
}

function wingLayer(w: Wing, s: number, o: Layer): THREE.BufferGeometry {
  const lift = o.lift ?? 0;
  const m = 5;
  const [from, to] = o.span ?? [0, 1];
  const column = (u: number): V3[] => {
    const out: V3[] = [];
    if (o.under) {
      // uma mancha no meio da asa arredonda nas pontas do seu trecho
      const k0 = o.span ? Math.sin(Math.PI * clamp((u - from) / (to - from))) ** 0.5 : 1;
      const mid = (o.under[0] + o.under[1]) / 2;
      const c0 = lerp(mid, o.under[0], k0),
        c1 = lerp(mid, o.under[1], k0);
      if (lift) out.push(wingAt(w, s, u, c1, -1, -0.012));
      for (let k = 0; k <= m; k++) out.push(wingAt(w, s, u, lerp(c1, c0, k / m), -1, lift, k0));
      if (lift && !o.top) out.push(wingAt(w, s, u, c0, -1, -0.012));
    }
    if (o.top) {
      const end = o.top(u);
      // a camada dá a volta na borda da frente
      if (o.under && lift) out.push(wingAt(w, s, u, 0, 1, 0).add(v3(0, 0, -lift)));
      for (let k = o.under ? 1 : 0; k <= m; k++) out.push(wingAt(w, s, u, (end * k) / m, 1, lift));
      if (lift) out.push(wingAt(w, s, u, end, 1, -0.012));
    }
    return out;
  };
  const cache: V3[][] = [];
  for (let i = 0; i <= o.cols; i++) cache.push(column(lerp(from, to, i / o.cols)));
  const g = grid(o.cols, cache[0].length - 1, (i, j) => cache[i][j]);
  return outward(g, (p) => v3(p.x, o.top ? -0.01 : 0.02, p.z));
}

/** Pena solta (ponta de asa, cauda): lâmina achatada que sai de `root` na direção `dir`, arredondada na ponta. */
function feather(root: V3, dir: V3, len: number, width: number, curl = 0.05): THREE.BufferGeometry {
  const side = Y.clone().cross(dir).normalize();
  const pts = [root.clone(), root.clone().addScaledVector(dir, len * 0.5).add(v3(0, curl * 0.2, 0)), root.clone().addScaledVector(dir, len).add(v3(0, curl, 0))];
  return strand(pts, side, (t) => [width * Math.sin(Math.PI * (0.12 + 0.88 * t)) ** 0.5 + 0.004, 0.016 * (1 - 0.5 * t)], { seg: 8, steps: 8 });
}

// ---------- cabeça do gato: uma superfície só ----------
// theta desce do topo (0) ao queixo (π), phi dá a volta (π/2 = o rosto, que aqui olha para +z; o grupo é virado).

function catHeadRaw(theta: number, phi: number): V3 {
  const c = Math.cos(theta),
    s = Math.sin(theta);
  const t = Math.max(0, -c);
  const sp = Math.sin(phi);
  // larga e baixa, com a bochecha cheia e o queixo curto
  const wx = 0.3 * (t > 0 ? s ** 0.7 : s) * (1 - 0.1 * t * t);
  const zf = 0.255 * (t > 0 ? s ** 0.8 : s),
    zb = 0.26 * s * (1 - 0.15 * t);
  return v3(wx * Math.cos(phi), (c > 0 ? 0.25 : 0.235) * c, (sp > 0 ? zf : zb) * sp);
}
const catHead = surface(catHeadRaw, () => v3());
const catTheta = (y: number) => Math.acos(clamp(y / (y >= 0 ? 0.25 : 0.235), -1, 1));
/** Ponto do rosto em (x, y), afastado `off`. */
function catFace(x: number, y: number, off = 0): V3 {
  const theta = catTheta(y);
  const wx = catHeadRaw(theta, 0).x;
  return catHead(theta, Math.acos(clamp(x / wx, -1, 1)), off);
}
/** Ponto do alto da cabeça em cima de (x, z): os ângulos dali. */
function catTop(x: number, z: number): [number, number] {
  const a = x / 0.3,
    b = z / (z > 0 ? 0.255 : 0.26);
  return [Math.asin(clamp(Math.hypot(a, b))), Math.atan2(b, a)];
}
/** Quantos graus phi está longe do meio do rosto. */
const psiOf = (phi: number) => {
  let d = Math.abs(phi - Math.PI / 2) % (Math.PI * 2);
  if (d > Math.PI) d = Math.PI * 2 - d;
  return d / DEG;
};

export class Rider {
  readonly root = new THREE.Group();
  /** Inclina nas curvas e ao subir/descer. */
  readonly body = new THREE.Group();
  private wings: { s: number; shoulder: THREE.Group; hand: THREE.Group }[] = [];
  private tail: THREE.Group[] = [];
  private scarfTails: THREE.Mesh[] = [];
  private catHead = new THREE.Group();
  private cat = new THREE.Group();
  private urubuHead = new THREE.Group();
  private hat: THREE.Group | null = null;
  private helmet = new THREE.Group();
  private phase = 0;

  constructor(look: Look = DEFAULT_LOOK) {
    C = palette(look);
    this.root.add(this.body);
    this.buildUrubu();
    this.buildCat();
    this.buildHat(look.chapeu);
    this.buildHelmet();
    compact(this.body, OUTLINE);
    C = BASE;
  }

  /** Chapéu da lojinha, no alto da cabeça do gato (entre as orelhas). */
  private buildHat(id: string) {
    const h = this.catHead;
    const hat = new THREE.Group();
    hat.position.set(0, 0.2, 0.02);
    if (id === 'chapeu-bone') {
      const color = 0x2f6db5;
      const crown = mesh(new THREE.SphereGeometry(0.2, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), col(color));
      crown.scale.set(1, 0.75, 1.05);
      hat.add(crown);
      const brim = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.025, 16, 1, false, -Math.PI / 2, Math.PI), col(color));
      brim.position.set(0, 0.01, -0.12);
      brim.scale.set(1, 1, 1.2);
      hat.add(brim);
      const button = mesh(new THREE.SphereGeometry(0.025, 8, 6), col(0xffffff));
      button.position.y = 0.15;
      hat.add(button);
    } else if (id === 'chapeu-palha') {
      const straw = 0xe2c17a;
      const brim = mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.025, 24), col(straw));
      brim.position.y = 0.04;
      hat.add(brim);
      const crown = mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.16, 18), col(straw));
      crown.position.y = 0.12;
      hat.add(crown);
      const band = mesh(new THREE.CylinderGeometry(0.182, 0.182, 0.045, 18), col(0xc94f3d));
      band.position.y = 0.075;
      hat.add(band);
      hat.rotation.x = 0.12;
    } else if (id === 'chapeu-coroa') {
      const gold = 0xf2c14e;
      const ring = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 18, 1, true), col(gold));
      ring.position.y = 0.06;
      hat.add(ring);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const spike = mesh(new THREE.ConeGeometry(0.035, 0.11, 6), col(gold));
        spike.position.set(Math.cos(a) * 0.14, 0.15, Math.sin(a) * 0.14);
        hat.add(spike);
        const gem = mesh(new THREE.SphereGeometry(0.018, 8, 6), col(i % 2 ? 0xd94b3b : 0x2f6db5));
        gem.position.set(Math.cos(a) * 0.152, 0.06, Math.sin(a) * 0.152);
        hat.add(gem);
      }
      hat.position.y = 0.22;
    } else return;
    h.add(hat);
    this.hat = hat;
  }

  /** Capacete de obra (o poder): cobre o alto da cabeça, entre as orelhas, e esconde o chapéu enquanto dura. */
  private buildHelmet() {
    const g = this.helmet;
    const yellow = 0xf2c14e;
    g.position.set(0, 0.13, 0.02);
    g.rotation.x = -0.12;
    const shell = mesh(new THREE.SphereGeometry(0.25, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), col(yellow));
    shell.scale.set(1, 0.85, 1.05);
    g.add(shell);
    const brim = mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 22), col(yellow));
    brim.position.y = 0.01;
    brim.scale.set(1, 1, 1.1);
    g.add(brim);
    const ridge = mesh(new THREE.BoxGeometry(0.06, 0.05, 0.42), col(0xe0a92e));
    ridge.position.y = 0.2;
    g.add(ridge);
    g.visible = false;
    this.catHead.add(g);
  }

  /** Mostra o capacete (pegou ou largou com ele) ou tira (aguentou a batida). */
  setHelmet(on: boolean) {
    this.helmet.visible = on;
    if (this.hat) this.hat.visible = !on;
  }

  private buildUrubu() {
    const b = this.body;
    const put = (to: THREE.Object3D, geom: THREE.BufferGeometry, color: number) => {
      const m = mesh(geom, paint(color));
      to.add(m);
      return m;
    };
    /** Seções ao longo de z: [z, meia largura, para cima, para baixo]. */
    const along = (keys: number[][], y = 0, n = 2): Ring[] => {
      const k = curve(keys);
      const z0 = keys[0][0],
        z1 = keys[keys.length - 1][0];
      const rings: Ring[] = [];
      for (let i = 0; i <= 16; i++) {
        const z = lerp(z0, z1, i / 16);
        const [a, up, down] = k(z);
        rings.push({ p: v3(0, y, z), t: v3(0, 0, 1), a, b: up, b2: down, n });
      }
      return [...dome(rings[0], -1, 4, 0.08), ...rings, ...dome(rings[rings.length - 1], 1, 4, 0.08)];
    };
    // corpo: peito largo, afinando para a cauda
    put(
      b,
      sweep(
        along([
          [-0.56, 0.22, 0.2, 0.2],
          [-0.35, 0.34, 0.29, 0.3],
          [-0.05, 0.4, 0.33, 0.34],
          [0.3, 0.36, 0.3, 0.3],
          [0.58, 0.26, 0.21, 0.2],
          [0.76, 0.15, 0.12, 0.11],
        ]),
        X,
        { seg: 24, capA: true, capB: true },
      ),
      C.feather,
    );
    // peito e barriga um pouco mais claros
    put(
      b,
      sweep(
        along(
          [
            [-0.54, 0.15, 0.08, 0.16],
            [-0.36, 0.26, 0.08, 0.255],
            [-0.12, 0.31, 0.06, 0.3],
            [0.12, 0.26, 0.04, 0.27],
            [0.26, 0.15, 0.02, 0.18],
          ],
          -0.06,
        ),
        X,
        { seg: 20, capA: true, capB: true },
      ),
      C.featherLight,
    );
    // pescoço pelado e enrugado, subindo para a frente
    put(
      b,
      strand([v3(0, 0.0, -0.5), v3(0, 0.1, -0.68), v3(0, 0.2, -0.84), v3(0, 0.26, -0.96)], X, (t) => [lerp(0.15, 0.112, t) * (1 + 0.05 * Math.cos(t * Math.PI * 7))], { seg: 16, steps: 22 }),
      C.skin,
    );
    // gola de penas na base do pescoço: um anel em gomos
    {
      const dir = v3(0, 0.5, -0.87).normalize();
      const up = dir.clone().cross(X);
      const loop: V3[] = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        loop.push(
          v3(0, 0.06, -0.6)
            .addScaledVector(X, Math.cos(a) * 0.19)
            .addScaledVector(up, Math.sin(a) * 0.19),
        );
      }
      put(b, strand(loop, dir, (t) => [0.075, 0.075 * (1 + 0.3 * Math.cos(t * Math.PI * 2 * 11))], { closed: true, seg: 8, steps: 44 }), C.feather);
    }

    // cabeça cinza e pelada, afinando para o bico
    const h = this.urubuHead;
    h.position.set(0, 0.27, -0.98);
    b.add(h);
    const skull = curve([
      // z, meia largura, para cima, para baixo
      [-0.2, 0.105, 0.1, 0.105],
      [-0.1, 0.17, 0.165, 0.15],
      [0.02, 0.2, 0.19, 0.17],
      [0.14, 0.155, 0.15, 0.14],
    ]);
    {
      const rings: Ring[] = [];
      for (let i = 0; i <= 12; i++) {
        const z = lerp(0.14, -0.2, i / 12);
        const [a, up, down] = skull(z);
        rings.push({ p: v3(0, 0, z), t: v3(0, 0, -1), a, b: up, b2: down });
      }
      put(h, sweep([...dome(rings[0], -1, 4, 0.07), ...rings], v3(-1, 0, 0), { seg: 20, capA: true, capB: true }), C.skin);
    }
    // rugas no alto da cabeça
    for (const z of [0.0, 0.07, 0.13]) {
      const [a, up] = skull(z);
      const w = mesh(new THREE.TorusGeometry(up + 0.002, 0.013, 5, 18, Math.PI), col(C.wrinkle));
      w.position.set(0, 0, z);
      w.scale.set(a / up, 1, 1);
      h.add(w);
    }
    // bico: a base escura, a ponta de marfim curvada em gancho e a parte de baixo
    {
      const rings: Ring[] = [
        [-0.13, 0.1, 0.092, 0.085],
        [-0.3, 0.076, 0.066, 0.06],
      ].map(([z, a, up, down]) => ({ p: v3(0, -0.02, z), t: v3(0, 0, -1), a, b: up, b2: down }));
      put(h, sweep(rings, v3(-1, 0, 0), { seg: 14, capA: true, capB: true }), C.cere);
      put(
        h,
        strand([v3(0, -0.02, -0.27), v3(0, -0.025, -0.4), v3(0, -0.06, -0.49), v3(0, -0.135, -0.5)], X, (t) => [lerp(0.074, 0.012, t ** 1.6), lerp(0.064, 0.012, t ** 1.5)], { seg: 12, steps: 14 }),
        C.beak,
      );
      put(
        h,
        strand([v3(0, -0.085, -0.15), v3(0, -0.092, -0.3), v3(0, -0.1, -0.41)], X, (t) => [lerp(0.062, 0.02, t), lerp(0.028, 0.012, t)], { seg: 10, steps: 8 }),
        C.cere,
      );
      for (const s of [-1, 1]) h.add(plain(sphere(0.012, C.eye, s * 0.05, 0.02, -0.25, [1, 0.7, 1.6], 8)));
    }
    // olhos grandes de desenho
    for (const s of [-1, 1]) {
      h.add(sphere(0.062, C.white, s * 0.115, 0.07, -0.12, [1, 1.1, 0.8]));
      h.add(sphere(0.036, C.eye, s * 0.13, 0.07, -0.168, [1, 1.15, 0.6]));
      h.add(plain(sphere(0.012, C.white, s * 0.12, 0.095, -0.193)));
      // sobrancelha marrenta
      const brow = mesh(new RoundedBoxGeometry(0.11, 0.028, 0.035, 2, 0.012), col(0x2a2428));
      brow.position.set(s * 0.115, 0.152, -0.14);
      brow.rotation.set(0.25, s * -0.3, s * 0.35);
      h.add(brow);
    }

    // asas: braço (ombro → punho) e mão (punho → ponta), com as penas cobertoras por cima, a mancha clara por
    // baixo e as "pontas dos dedos" (penas primárias) abertas em leque
    const arm: Wing = {
      len: 1.02,
      le: (u) => -0.34 - 0.1 * u ** 1.5,
      te: (u) => 0.5 - 0.07 * u + 0.04 * Math.abs(Math.sin(Math.PI * u * 7)),
      thick: (u) => lerp(0.062, 0.042, u),
    };
    const fist: Wing = {
      len: 0.56,
      le: (u) => -0.46 + 0.05 * u + 0.2 * u * u,
      te: (u) => 0.43 - 0.12 * u + 0.035 * Math.abs(Math.sin(Math.PI * u * 4)),
      thick: (u) => lerp(0.042, 0.026, u),
    };
    for (const s of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(s * 0.34, 0.16, -0.18);
      b.add(shoulder);
      put(shoulder, wingLayer(arm, s, { cols: 35, top: () => 1, under: [0, 1] }), C.feather);
      put(shoulder, wingLayer(arm, s, { cols: 35, top: (u) => 0.46 + 0.05 * Math.abs(Math.sin(Math.PI * u * 9)), under: [0, 0.22], lift: 0.016 }), C.featherLight);
      const hand = new THREE.Group();
      hand.position.set(s * 0.96, 0, 0.02);
      shoulder.add(hand);
      const inner = new THREE.Group();
      // a mão começa um pouco antes do punho, por dentro do braço: a dobra não abre fresta
      inner.position.x = s * -0.06;
      hand.add(inner);
      put(inner, wingLayer(fist, s, { cols: 20, top: () => 1, under: [0, 1] }), C.feather);
      put(inner, wingLayer(fist, s, { cols: 20, top: (u) => 0.42 + 0.05 * Math.abs(Math.sin(Math.PI * u * 5)), under: [0, 0.2], lift: 0.014 }), C.featherLight);
      put(inner, wingLayer(fist, s, { cols: 16, under: [0.34, 0.86], lift: 0.012, span: [0.3, 0.98] }), C.patch);
      const angles = [-0.5, -0.27, -0.04, 0.2, 0.44, 0.7],
        lens = [0.5, 0.6, 0.64, 0.6, 0.53, 0.45];
      angles.forEach((a, i) => {
        const root = v3(s * 0.42, -0.01, lerp(-0.2, 0.25, i / 5));
        put(inner, feather(root, v3(s * Math.cos(a), 0, Math.sin(a)), lens[i], 0.058, 0.07), i % 2 ? C.feather : C.featherDark);
      });
      this.wings.push({ s, shoulder, hand });
    }
    // cauda em leque
    for (let i = 0; i < 7; i++) {
      const a = (i - 3) * 0.17;
      put(b, feather(v3(Math.sin(a) * 0.06, 0.03 - Math.abs(i - 3) * 0.006, 0.6), v3(Math.sin(a), 0, Math.cos(a)), 0.62 - Math.abs(i - 3) * 0.035, 0.085, -0.04), i % 2 ? C.featherDark : C.feather);
    }
    // pés recolhidos para trás, com os dedos
    for (const s of [-1, 1]) {
      put(b, strand([v3(s * 0.15, -0.26, 0.24), v3(s * 0.15, -0.33, 0.42), v3(s * 0.15, -0.335, 0.56)], X, () => [0.036], { seg: 8, steps: 8 }), C.leg);
      for (const k of [-1, 0, 1]) {
        put(b, strand([v3(s * 0.15, -0.335, 0.54), v3(s * 0.15 + k * 0.03, -0.34, 0.63), v3(s * 0.15 + k * 0.055, -0.36, 0.71)], X, (t) => [lerp(0.024, 0.008, t)], { seg: 6, steps: 6 }), C.leg);
      }
    }
  }

  private buildCat() {
    const c = this.cat;
    c.position.set(0, 0.32, 0.12);
    this.body.add(c);
    const put = (to: THREE.Object3D, geom: THREE.BufferGeometry, color: number) => {
      const m = mesh(geom, paint(color));
      to.add(m);
      return m;
    };
    // corpo sentado e encolhido (inclinado para a frente, agarrado): da anca ao pescoço, numa peça só
    const spine = new THREE.CatmullRomCurve3([v3(0, 0.07, 0.38), v3(0, 0.18, 0.22), v3(0, 0.28, 0.04), v3(0, 0.38, -0.12), v3(0, 0.46, -0.17)], false, 'centripetal');
    const girth = curve([
      // ao longo da espinha, meia largura, meia altura
      [0, 0.1, 0.09],
      [0.1, 0.22, 0.19],
      [0.3, 0.275, 0.245],
      [0.58, 0.25, 0.23],
      [0.85, 0.19, 0.18],
      [1, 0.14, 0.14],
    ]);
    const back = v3(-1, 0, 0);
    const torso = surface(
      (v, phi) => {
        const p = spine.getPoint(clamp(v)),
          t = spine.getTangent(clamp(v));
        const n1 = back.clone().addScaledVector(t, -back.dot(t)).normalize();
        const [a, bb] = girth(clamp(v));
        return p.addScaledVector(n1, a * Math.cos(phi)).addScaledVector(t.cross(n1), bb * Math.sin(phi));
      },
      (p) => v3(0, p.y - 0.08, p.z + 0.03),
    );
    put(c, grid(28, 20, (i, j) => torso(j / 20, (i / 28) * Math.PI * 2), { closed: true }), C.cat);
    // listras nas costas: tiras de um lado ao outro, afinando nas pontas
    for (const v0 of [0.2, 0.36, 0.52, 0.68]) {
      put(
        c,
        shell(
          torso,
          (s, v) => {
            const k = Math.sin(Math.PI * s);
            return [v0 + (v - 0.5) * 0.085 * k ** 0.6, Math.PI / 2 + (s - 0.5) * 2.7, 0.013 * k ** 0.4];
          },
          { cols: 16, rows: 3 },
          (p) => v3(0, p.y - 0.1, p.z),
        ),
        C.catDark,
      );
    }
    // peito creme
    {
      const k = curve([
        // y, meia largura, para a frente
        [0.02, 0.08, 0.09],
        [0.13, 0.155, 0.15],
        [0.27, 0.17, 0.165],
        [0.4, 0.12, 0.11],
      ]);
      const rings: Ring[] = [];
      for (let i = 0; i <= 10; i++) {
        const y = lerp(0.02, 0.4, i / 10);
        const [a, f] = k(y);
        rings.push({ p: v3(0, y, lerp(-0.08, -0.14, i / 10)), t: Y.clone(), a, b: f, b2: 0.05 });
      }
      put(c, sweep([...dome(rings[0], -1, 3, 0.04), ...rings, ...dome(rings[rings.length - 1], 1, 3, 0.04)], X, { seg: 18, capA: true, capB: true }), C.cream);
    }
    for (const s of [-1, 1]) {
      // patas da frente agarradas no ombro do urubu: dobram no cotovelo, numa peça só
      const paw = v3(s * 0.12, -0.02, -0.47);
      const path = bend(v3(s * 0.16, 0.3, -0.15), v3(s * 0.21, 0.12, -0.3), paw, 0.07);
      put(c, tube(path, 0, 2, (u) => [lerp(0.085, 0.062, u / 2)], { seg: 14, domeA: true, capB: true }), C.cat);
      c.add(sphere(0.075, C.cream, paw.x, paw.y - 0.005, paw.z - 0.02, [1.1, 0.8, 1.2]));
      // patas de trás: a coxa redonda e o pé para a frente, com a ponta creme
      c.add(sphere(0.17, C.cat, s * 0.2, 0.13, 0.2, [0.75, 1, 1.12]));
      put(c, strand([v3(s * 0.24, 0.01, 0.3), v3(s * 0.27, -0.025, 0.14), v3(s * 0.275, -0.04, 0.0)], X, (t) => [lerp(0.066, 0.058, t), lerp(0.058, 0.05, t)], { seg: 10, steps: 8 }), C.cat);
      c.add(sphere(0.068, C.cream, s * 0.275, -0.04, -0.03, [1, 0.75, 1.2]));
    }
    // lenço vermelho: enrolado no pescoço (mais baixo no peito), com o nó atrás e as duas pontas ao vento
    {
      const loop: V3[] = [];
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const z = Math.sin(a) * 0.175;
        loop.push(v3(Math.cos(a) * 0.185, 0.42 + 0.31 * z, -0.12 + z));
      }
      put(c, strand(loop, Y, () => [0.058, 0.05], { closed: true, seg: 12, steps: 28 }), C.scarf);
      c.add(sphere(0.055, C.scarf, 0, 0.46, 0.04, [1.1, 0.85, 0.9], 12));
      for (const s of [-1, 1]) {
        const geom = strand([v3(0, 0, 0), v3(0, 0.012, 0.13), v3(0, -0.006, 0.25), v3(0, 0.008, 0.36)], X, (t) => [0.04 + 0.03 * Math.sin(Math.PI * t ** 0.7) + 0.012 * t, 0.014], { seg: 8, steps: 10, n: 3 });
        const t = mesh(geom, col(C.scarf));
        t.position.set(s * 0.05, 0.45, 0.03);
        t.userData.animated = true;
        c.add(t);
        this.scarfTails.push(t);
      }
    }

    // cabeça: modelada olhando para +z e virada para a frente (-z)
    const h = this.catHead;
    h.position.set(0, 0.62, -0.16);
    c.add(h);
    const f = new THREE.Group();
    f.rotation.y = Math.PI;
    h.add(f);
    put(
      f,
      outward(
        grid(40, 28, (i, j) => catHeadRaw((Math.PI * j) / 28, (Math.PI * 2 * i) / 40), { closed: true }),
        () => v3(),
      ),
      C.cat,
    );
    // listras no alto da cabeça, da testa para trás
    for (const x0 of [-0.085, 0, 0.085]) {
      put(
        f,
        shell(
          catHead,
          (s, v) => {
            const k = Math.sin(Math.PI * v);
            const [theta, phi] = catTop(x0 + (s - 0.5) * (0.012 + 0.05 * k ** 0.6), lerp(0.12, x0 ? -0.14 : -0.2, v));
            return [theta, phi, 0.012];
          },
          { cols: 4, rows: 10 },
          () => v3(),
        ),
        C.catDark,
      );
    }
    for (const s of [-1, 1]) {
      // orelhas: triângulo de ponta redonda, mais largo na base, com o rosa por dentro
      const base = v3(s * 0.165, 0.15, -0.02);
      const axis = v3(s * 0.38, 1, -0.06).normalize();
      const H = 0.26;
      const ear = (wide: number, deep: number, front: number, from: number, to: number): Ring[] => {
        const rings: Ring[] = [];
        for (let i = 0; i <= 8; i++) {
          const t = lerp(from, to, i / 8);
          const k = 1 - clamp(t);
          rings.push({ p: base.clone().addScaledVector(axis, t * H).add(v3(0, 0, 0.035 * t * t)), t: axis, a: wide * k ** 0.8 + 0.012, b: deep * k ** 0.6 + 0.008, b2: front * k ** 0.6 + 0.006 });
        }
        return rings;
      };
      put(f, sweep(ear(0.125, 0.05, 0.028, -0.2, 1), X, { seg: 14, capA: true, capB: true }), C.cat);
      f.add(plain(mesh(sweep(ear(0.078, 0.01, 0.034, 0.04, 0.78), X, { seg: 10, capA: true, capB: true }), col(C.pink))));
      // tufos da bochecha
      for (const [y0, drop] of [
        [-0.06, 0.05],
        [-0.13, 0.08],
      ]) {
        const from = catFace(s * 0.26, y0, -0.03);
        put(f, strand([from, from.clone().add(v3(s * 0.05, -drop * 0.4, -0.01)), from.clone().add(v3(s * 0.1, -drop, -0.02))], v3(0, 0, 1), (t) => [0.05 * (1 - t) + 0.004, 0.04 * (1 - t) + 0.004], { seg: 8, steps: 6 }), C.cat);
      }
      // bochechas do focinho
      const pad = catFace(s * 0.068, -0.085);
      f.add(sphere(0.085, C.cream, pad.x, pad.y, pad.z - 0.028, [1.1, 0.85, 0.8]));
      // olhos de anime
      const eye = catFace(s * 0.115, 0.03);
      f.add(sphere(0.07, C.eye, eye.x, eye.y, eye.z - 0.012, [0.8, 1.15, 0.5]));
      f.add(plain(sphere(0.022, C.white, eye.x + 0.012, eye.y + 0.04, eye.z + 0.022)));
      f.add(plain(sphere(0.01, C.white, eye.x - 0.016, eye.y - 0.03, eye.z + 0.022, [1, 1, 1], 8)));
      // bigodes
      for (const dy of [-0.065, -0.105]) {
        const from = catFace(s * 0.13, dy, 0.005);
        const w = mesh(strand([from, from.clone().add(v3(s * 0.12, (dy + 0.07) * 0.5, -0.01)), from.clone().add(v3(s * 0.24, (dy + 0.085) * 1.6, -0.04))], Y, (t) => [0.006 * (1 - 0.6 * t)], { seg: 5, steps: 6 }), col(C.whisker), false);
        f.add(plain(w));
      }
      // óculos de aviador na testa: o aro acompanha a curva da cabeça
      const at = catFace(s * 0.092, 0.168);
      const out = catFace(s * 0.092, 0.168, 1).sub(at);
      const lens = new THREE.Group();
      lens.position.copy(at).addScaledVector(out, 0.03);
      lens.lookAt(at.clone().addScaledVector(out, 2));
      lens.add(mesh(new THREE.TorusGeometry(0.066, 0.021, 10, 24), col(C.goggle)));
      const glass = mesh(new THREE.CircleGeometry(0.062, 20), cel({ color: C.glass, emissive: 0x2a5560, emissiveIntensity: 0.4 }));
      glass.position.z = 0.006;
      lens.add(plain(glass));
      f.add(lens);
    }
    const chin = catFace(0, -0.155);
    f.add(sphere(0.06, C.cream, 0, chin.y, chin.z - 0.036, [1.15, 0.7, 0.8]));
    const nose = catFace(0, -0.04);
    f.add(sphere(0.03, C.pink, 0, nose.y, nose.z + 0.04, [1.25, 0.8, 0.8]));
    // a ponte dos óculos e a tira em volta da cabeça, passando por baixo das orelhas
    put(f, strand([catFace(-0.035, 0.172, 0.04), catFace(0, 0.176, 0.046), catFace(0.035, 0.172, 0.04)], Y, () => [0.016], { seg: 6, steps: 6 }), C.goggle);
    put(
      f,
      shell(
        catHead,
        (s, v) => {
          const phi = s * Math.PI * 2;
          const mid = lerp(0.168, -0.03, smooth(25, 150, psiOf(phi)));
          return [catTheta(mid + 0.024 * (1 - 2 * v)), phi, 0.014];
        },
        { cols: 48, rows: 2, closed: true },
        () => v3(),
      ),
      C.goggle,
    );

    // rabo: corrente de segmentos que balança, cada um afinando para o seguinte (as juntas redondas emendam)
    let parent: THREE.Object3D = c;
    let pos = v3(0, 0.12, 0.38);
    const N = 6,
      len = 0.13;
    const thick = (i: number) => 0.06 - i * 0.0045;
    for (let i = 0; i < N; i++) {
      const seg = new THREE.Group();
      seg.position.copy(pos);
      parent.add(seg);
      const rings: Ring[] = [];
      for (let k = 0; k <= 4; k++) rings.push({ p: v3(0, 0, (len * k) / 4), t: v3(0, 0, 1), a: lerp(thick(i), thick(i + 1), k / 4), b: lerp(thick(i), thick(i + 1), k / 4) });
      const tip = i === N - 1;
      const geom = sweep([...dome(rings[0], -1, 4), ...rings, ...dome(rings[4], 1, 4, tip ? thick(i + 1) * 1.6 : undefined)], X, { seg: 12, capA: true, capB: true });
      seg.add(mesh(geom, paint(tip || i % 2 ? C.catDark : C.cat)));
      seg.rotation.x = i === 0 ? 0.5 : -0.22;
      this.tail.push(seg);
      parent = seg;
      pos = v3(0, 0, len);
    }
  }

  /**
   * @param flap quão forte bate as asas (1 normal, >1 subindo)
   * @param bank inclinação lateral (rad)
   * @param pitch nariz para cima (+) ou para baixo (-)
   */
  update(dt: number, t: number, flap: number, bank: number, pitch: number, glide = false) {
    this.phase += dt * (glide ? 3 : 7 + flap * 3);
    const p = this.phase;
    const amp = glide ? 0.08 : 0.42 + 0.15 * flap;
    for (const w of this.wings) {
      w.shoulder.rotation.z = w.s * (Math.sin(p) * amp + 0.12);
      w.hand.rotation.z = w.s * (Math.sin(p - 0.9) * amp * 0.9 + 0.05);
      w.shoulder.rotation.x = Math.sin(p + 1.2) * 0.08;
    }
    this.body.position.y = -Math.sin(p) * 0.06;
    this.body.rotation.z = bank;
    this.body.rotation.x = pitch;
    this.urubuHead.rotation.y = Math.sin(t * 0.9) * 0.15;
    this.urubuHead.rotation.z = -bank * 0.4;
    this.cat.rotation.z = -bank * 0.5;
    this.catHead.rotation.y = Math.sin(t * 1.3 + 1) * 0.2;
    this.catHead.rotation.z = Math.sin(t * 0.7) * 0.06 - bank * 0.3;
    this.tail.forEach((s, i) => {
      s.rotation.y = Math.sin(t * 3 - i * 0.6) * 0.22;
      if (i > 0) s.rotation.x = -0.22 + Math.sin(t * 2.2 - i * 0.5) * 0.08 - pitch * 0.3;
    });
    this.scarfTails.forEach((m, i) => {
      m.rotation.x = 0.25 + Math.sin(t * 18 + i * 2) * 0.18 - pitch * 0.5;
      m.rotation.y = (i ? 1 : -1) * 0.25 + Math.sin(t * 14 + i) * 0.12;
    });
  }

  /** Pose de batida: asas abertas para cima. */
  crashPose(k: number) {
    for (const w of this.wings) {
      w.shoulder.rotation.z = w.s * (0.9 * k);
      w.hand.rotation.z = w.s * 0.6 * k;
    }
    this.catHead.rotation.x = -0.4 * k;
  }
}
