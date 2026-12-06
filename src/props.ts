// Objetos do bairro: prédios, postes e fios, árvores, orelhão, mesas de bar, e os obstáculos no meio da rua
// (kombi, ônibus, barraca de feira, carrinho de pipoca, caçamba, varal e faixa), mais os peixinhos e a lata.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { DIMS, type Kind } from './rules';
import { bake, cel, col, keyed, merge, mesh, outlineAll, outlineMat, part, proto, texMat } from './toon';
import { banner, busSign, canLabel, facade, type FacadeSpec, FLOOR_H, sheet, SHOPS, stripes, WALLS, wallAd } from './textures';

const OUT = outlineMat(0x3a2a30, 0.035);
const OUT_THIN = outlineMat(0x3a2a30, 0.02);

const HEADLIGHT = () => keyed('headlight', () => cel({ color: 0xfff4d0, emissive: 0xffe9a0, emissiveIntensity: 0.4 }));
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)];
const hex = (css: string) => parseInt(css.slice(1), 16);

function finish(o: THREE.Object3D, outline: THREE.Material = OUT, shadow = true): THREE.Group {
  return bake(o, outline, shadow);
}

const geoCache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) geoCache.set(key, (g = make()));
  return g;
}
const box = (w: number, h: number, d: number) => cached(`box${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d));
const rbox = (w: number, h: number, d: number, r = 0.06) => cached(`rb${w}|${h}|${d}|${r}`, () => new RoundedBoxGeometry(w, h, d, 2, r));
const cyl = (rt: number, rb: number, h: number, seg = 12) => cached(`cy${rt}|${rb}|${h}|${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
const ball = (r: number, seg = 10) => cached(`sp${r}|${seg}`, () => new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75)));

// ---------- prédios ----------

const facadeCache = new Map<string, THREE.Texture[]>();
/** Algumas fachadas por tamanho, sorteadas e reaproveitadas. */
function facadeTex(w: number, floors: number, withShop: boolean): { tex: THREE.Texture; spec: FacadeSpec } {
  const key = `${w}|${floors}|${withShop}`;
  let list = facadeCache.get(key) as (THREE.Texture & { spec?: FacadeSpec })[] | undefined;
  if (!list) facadeCache.set(key, (list = []));
  if (list.length < 4) {
    const spec: FacadeSpec = {
      w,
      floors,
      wall: pick(WALLS),
      shop: withShop ? pick(SHOPS) : undefined,
      door: pick(['open', 'open', 'open', 'half', 'closed'] as const),
      brickTop: floors > 1 && Math.random() < 0.3,
    };
    const t = facade(spec) as THREE.Texture & { spec?: FacadeSpec };
    t.spec = spec;
    list.push(t);
    return { tex: t, spec };
  }
  const t = pick(list);
  return { tex: t, spec: t.spec! };
}

export interface Built {
  obj: THREE.Object3D;
  /** Comprimento ocupado ao longo da rua. */
  len: number;
}

const DEPTH = 6;

/** Sobrado na beira da calçada. `side` = -1 (esquerda, fachada para +x) ou 1 (direita, fachada para -x). */
export function building(side: -1 | 1): Built {
  const w = pick([4, 5, 5, 6, 7]);
  const floors = pick([1, 2, 2, 2, 3, 3]);
  const withShop = Math.random() < 0.72;
  const { tex, spec } = facadeTex(w, floors, withShop);
  const h = floors * FLOOR_H;
  const wall = col(hex(spec.wall.startsWith('#') ? spec.wall : '#ffffff'));
  const g = new THREE.Group();
  const b = mesh(box(DEPTH, h, w), wall);
  b.position.y = h / 2;
  g.add(b);
  // a fachada é um plano colado na frente da caixa (a caixa inteira num material só)
  const front = mesh(cached(`plane${w}x${h}`, () => new THREE.PlaneGeometry(w, h)), texMat(tex), false);
  front.position.set(-side * (DEPTH / 2 + 0.01), h / 2, 0);
  front.rotation.y = -side * (Math.PI / 2);
  front.userData.noOutline = true;
  g.add(front);
  // platibanda (mureta do telhado)
  const lip = mesh(box(DEPTH, 0.3, w + 0.1), col(0xe8e2d6));
  lip.position.y = h + 0.15;
  g.add(lip);
  const fx = -side * (DEPTH / 2); // x da fachada (local)
  // toldo sobre o comércio
  if (spec.shop && Math.random() < 0.6) {
    const [a, c] = pick([
      ['#c94f3d', '#fbf1dc'],
      ['#2f7a5f', '#fbf1dc'],
      ['#2f6db5', '#ffffff'],
      ['#f2c14e', '#c94f3d'],
    ]);
    const aw = mesh(box(1.4, 0.06, w - 0.6), texMat(stripes(a, c)));
    aw.position.set(fx - side * 0.65, 2.75, 0);
    aw.rotation.z = side * 0.32;
    g.add(aw);
  }
  // letreiro de lado (bandeira) em alguns comércios
  if (spec.shop && Math.random() < 0.35) {
    const sign = mesh(rbox(0.08, 0.8, 0.8, 0.03), col(hex(spec.shop.bg)));
    sign.position.set(fx - side * 0.5, 3.6 + (floors > 1 ? 0.6 : 0), w / 2 - 0.6);
    g.add(sign);
    const arm = mesh(box(0.6, 0.05, 0.05), col(0x3a2a30));
    arm.position.set(fx - side * 0.3, 4.05 + (floors > 1 ? 0.6 : 0), w / 2 - 0.6);
    g.add(arm);
  }
  // caixa d'água azul na laje
  if (Math.random() < 0.55) {
    const cx = cached('caixa', () => merge([part(cyl(0.62, 0.48, 0.9, 16), 0, 0.45, 0), part(cyl(0.66, 0.66, 0.12, 16), 0, 0.95, 0), part(cyl(0.2, 0.2, 0.1, 10), 0, 1.04, 0)]));
    const t = mesh(cx, col(0x2f6fb3));
    t.position.set(rnd(-1.5, 1.5), h + 0.3, rnd(-w / 2 + 0.8, w / 2 - 0.8));
    g.add(t);
  }
  // antena / parabólica
  if (Math.random() < 0.35) {
    const pole = mesh(cyl(0.03, 0.03, 1.6, 6), col(0x8a8a90));
    pole.position.set(rnd(-2, 2), h + 0.8, rnd(-w / 2 + 0.4, w / 2 - 0.4));
    g.add(pole);
    const dish = mesh(cached('dish', () => new THREE.SphereGeometry(0.45, 14, 6, 0, Math.PI * 2, 0, 0.9)), col(0xe8e4dc));
    dish.position.copy(pole.position).add(new THREE.Vector3(0, 0.5, 0));
    dish.rotation.set(0.8, 0, side * 0.6);
    g.add(dish);
  }
  // varal na laje
  if (floors > 1 && Math.random() < 0.3) {
    for (let i = 0; i < 3; i++) {
      const cl = mesh(box(0.02, 0.5, 0.45), col(hex(pick(['#c94f3d', '#2f6db5', '#f2c14e', '#ffffff', '#6aa84f']))));
      cl.position.set(rnd(-1, 1), h + 0.9, -w / 2 + 1 + i * 0.7);
      g.add(cl);
    }
  }
  g.userData.shop = spec.shop?.kind ?? null;
  return { obj: finish(g), len: w };
}

/** Muro com anúncio pintado e uma árvore no terreno. */
export function wallLot(side: -1 | 1): Built {
  const w = pick([4, 5]);
  const g = new THREE.Group();
  const m = mesh(box(0.3, 2.2, w), col(0xe8e2d6));
  m.position.set(-side * DEPTH * 0.5, 1.1, 0);
  g.add(m);
  const ad = mesh(cached(`plane${w}x2.2`, () => new THREE.PlaneGeometry(w, 2.2)), texMat(wallAd(w, 2.2)), false);
  ad.position.set(-side * (DEPTH * 0.5 + 0.16), 1.1, 0);
  ad.rotation.y = -side * (Math.PI / 2);
  ad.userData.noOutline = true;
  g.add(ad);
  const out = finish(g);
  const t = tree();
  t.position.set(side * 0.5, 0, rnd(-1, 1));
  out.add(t);
  return { obj: out, len: w };
}

// ---------- calçada ----------

export function pole(): THREE.Object3D {
  const g = new THREE.Group();
  const geo = cached('poste', () =>
    merge([
      part(cyl(0.11, 0.17, 7.6, 8), 0, 3.8, 0),
      part(box(1.6, 0.14, 0.14), 0, 7.0, 0),
      part(box(1.2, 0.1, 0.1), 0, 6.3, 0),
      part(cyl(0.05, 0.05, 2.2, 6), 0.9, 6.9, 0, 0, 0, -(Math.PI / 2 - 0.3)),
    ]),
  );
  g.add(mesh(geo, col(0xb8b4aa)));
  const lamp = mesh(rbox(0.5, 0.14, 0.22, 0.05), col(0x4a4a50));
  lamp.position.set(1.95, 7.25, 0);
  g.add(lamp);
  if (Math.random() < 0.4) {
    const tr = mesh(cyl(0.3, 0.3, 0.7, 10), col(0x7d8a8c));
    tr.position.set(-0.32, 6.4, 0);
    g.add(tr);
  }
  return finish(g, OUT_THIN);
}

/** Fios elétricos de um poste ao seguinte (afastados `span` para -z), com barriga. */
export function wires(span: number): THREE.Object3D {
  const geo = cached(`wires${span}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (const [y, z0, sag] of [
      [7.05, -0.7, 0.5],
      [7.05, 0.7, 0.6],
      [6.35, -0.5, 0.7],
      [6.35, 0.5, 0.45],
    ] as const) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 12; i++) {
        const k = i / 12;
        pts.push(new THREE.Vector3(z0, y - Math.sin(k * Math.PI) * sag, -k * span));
      }
      parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.022, 4, false));
    }
    return merge(parts);
  });
  // os fios correm ao longo da rua (-z); o primeiro número de cada um é o afastamento lateral na cruzeta
  return new THREE.Mesh(geo, col(0x2a2428));
}

/** Tênis pendurado no fio (clássico). */
export function sneakers(): THREE.Object3D {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const sh = mesh(rbox(0.12, 0.12, 0.3, 0.05), col(pick([0xffffff, 0xc94f3d, 0x2f6db5])));
    sh.position.set(0, -0.55 + s * 0.06, s * 0.1);
    g.add(sh);
  }
  const lace = mesh(cyl(0.01, 0.01, 0.5, 4), col(0xffffff));
  lace.position.y = -0.25;
  g.add(lace);
  return finish(g, OUT_THIN, false);
}

export function tree(): THREE.Object3D {
  const g = new THREE.Group();
  const trunk = mesh(cached('trunk', () => merge([part(cyl(0.12, 0.2, 2.6, 8), 0, 1.3, 0), part(cyl(0.07, 0.1, 1.2, 6), 0.35, 2.6, 0, 0, 0, -0.6)])), col(0x7a5236));
  g.add(trunk);
  const crown = pick([0xf5c518, 0xf5c518, 0xd46bb0, 0x6aa84f, 0x7fb069, 0x5f9e4f]);
  const n = 5;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const b = mesh(cached('crown', () => new THREE.IcosahedronGeometry(0.85, 1)), col(crown));
    b.position.set(Math.cos(a) * 0.65, 3.2 + Math.sin(i * 2.1) * 0.3, Math.sin(a) * 0.65);
    b.scale.setScalar(rnd(0.75, 1.05));
    g.add(b);
  }
  const top = mesh(cached('crown', () => new THREE.IcosahedronGeometry(0.85, 1)), col(crown));
  top.position.y = 3.9;
  g.add(top);
  // canteiro
  const bed = mesh(box(1.2, 0.12, 1.2), col(0x8a6a4c), false);
  bed.position.y = 0.06;
  g.add(bed);
  return finish(g);
}

/** Orelhão (o telefone público em forma de concha). */
export function orelhao(side: -1 | 1): THREE.Object3D {
  const g = new THREE.Group();
  g.add(mesh(cyl(0.06, 0.06, 2.2, 8), col(0x8a8a90)));
  g.children[0].position.y = 1.1;
  const shell = mesh(cached('shell', () => new THREE.SphereGeometry(0.62, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62)), col(pick([0xf08a24, 0x2f6db5, 0xf08a24])));
  shell.scale.set(0.85, 1.15, 0.85);
  shell.rotation.z = side * Math.PI / 2;
  shell.position.set(side * 0.05, 1.75, 0);
  g.add(shell);
  const phone = mesh(rbox(0.22, 0.34, 0.14, 0.04), col(0xd9d4cc));
  phone.position.set(side * 0.2, 1.55, 0);
  g.add(phone);
  return finish(g, OUT_THIN);
}

/** Mesa de metal amarela com cadeiras de plástico e uma garrafa (na calçada do bar). */
export function barTable(): THREE.Object3D {
  const g = new THREE.Group();
  const table = cached('mesa', () => {
    const p = [part(box(0.8, 0.05, 0.8), 0, 0.75, 0)];
    for (const [x, z] of [
      [-0.35, -0.35],
      [0.35, -0.35],
      [-0.35, 0.35],
      [0.35, 0.35],
    ])
      p.push(part(cyl(0.025, 0.025, 0.75, 6), x, 0.375, z));
    return merge(p);
  });
  g.add(mesh(table, col(0xf2c14e)));
  const chair = cached('cadeira', () => {
    const p = [part(box(0.45, 0.05, 0.45), 0, 0.45, 0), part(box(0.45, 0.5, 0.05), 0, 0.72, 0.2, -0.15)];
    for (const [x, z] of [
      [-0.19, -0.19],
      [0.19, -0.19],
      [-0.19, 0.19],
      [0.19, 0.19],
    ])
      p.push(part(cyl(0.03, 0.035, 0.45, 6), x, 0.225, z));
    return merge(p);
  });
  const cc = pick([0xc94f3d, 0xffffff, 0xc94f3d, 0x2f6db5]);
  for (let i = 0; i < 4; i++) {
    if (Math.random() < 0.25) continue;
    const c = mesh(chair, col(cc));
    const a = (i / 4) * Math.PI * 2 + 0.2;
    c.position.set(Math.cos(a) * 0.65, 0, Math.sin(a) * 0.65);
    c.rotation.y = -a - Math.PI / 2;
    g.add(c);
  }
  const bottle = mesh(cached('garrafa', () => merge([part(cyl(0.06, 0.06, 0.24, 8), 0, 0.12, 0), part(cyl(0.025, 0.05, 0.1, 8), 0, 0.29, 0)])), col(0x7a4a22));
  bottle.position.set(0.1, 0.78, 0.05);
  g.add(bottle);
  for (const x of [-0.12, -0.2]) {
    const cup = mesh(cyl(0.04, 0.035, 0.1, 8), keyed('beer', () => cel({ color: 0xf6cf5c, emissive: 0x6a4a10, emissiveIntensity: 0.3 })));
    cup.position.set(x, 0.83, -0.12 + x);
    g.add(cup);
  }
  return finish(g, OUT_THIN);
}

/** Lixeira laranja de calçada. */
export function bin(): THREE.Object3D {
  const g = new THREE.Group();
  const b = mesh(rbox(0.45, 0.55, 0.35, 0.05), col(0xe0782a));
  b.position.y = 0.95;
  g.add(b);
  const p = mesh(cyl(0.035, 0.035, 0.7, 6), col(0x8a8a90));
  p.position.y = 0.35;
  g.add(p);
  return finish(g, OUT_THIN);
}

/** Bandeirinhas de festa junina atravessando a rua, bem no alto. */
export function flags(width: number): THREE.Object3D {
  const g = new THREE.Group();
  const tri = cached('flag', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.18, 0);
    s.lineTo(0.18, 0);
    s.lineTo(0, -0.38);
    s.closePath();
    return new THREE.ShapeGeometry(s);
  });
  const colors = [0xc94f3d, 0xf2c14e, 0x2f6db5, 0x6aa84f, 0xd46bb0, 0xe0782a];
  for (let x = -width / 2 + 0.3, i = 0; x < width / 2; x += 0.5, i++) {
    const f = new THREE.Mesh(tri, keyed(`flag${i % colors.length}`, () => cel({ color: colors[i % colors.length], side: THREE.DoubleSide })));
    const sag = Math.sin(((x + width / 2) / width) * Math.PI) * 0.6;
    f.position.set(x, 6.2 - sag, 0);
    g.add(f);
  }
  return bake(g, undefined, false);
}

// ---------- obstáculos ----------

export type ObstacleKind = Kind;

export interface ObstacleModel {
  obj: THREE.Object3D;
  kind: ObstacleKind;
  /** Faixa de altura que bloqueia. */
  yMin: number;
  yMax: number;
  /** Comprimento ao longo da rua. */
  len: number;
  /** Partes que balançam (varal). */
  sway?: THREE.Object3D[];
}

function wheels(g: THREE.Group, xs: number, zs: number[], r = 0.34) {
  const geo = cached(`wheel${r}`, () => {
    const c = cyl(r, r, 0.26, 14).clone();
    c.rotateZ(Math.PI / 2);
    return c;
  });
  for (const x of [-xs, xs])
    for (const z of zs) {
      const w = mesh(geo, col(0x2a2a2e));
      w.userData.wheel = true;
      w.position.set(x, r, z);
      g.add(w);
      const hub = mesh(cyl(r * 0.45, r * 0.45, 0.28, 10), col(0xc8c8cc));
      hub.rotation.z = Math.PI / 2;
      hub.position.copy(w.position);
      hub.userData.noOutline = true;
      hub.userData.wheel = true;
      g.add(hub);
    }
}

export function kombi(): ObstacleModel {
  const g = new THREE.Group();
  const color = pick([0x2f7a5f, 0x3f7fb5, 0xc94f3d, 0xe0782a, 0xf2c14e]);
  const low = mesh(rbox(1.72, 0.95, 4, 0.14), col(color));
  low.position.y = 0.78;
  const up = mesh(rbox(1.66, 0.85, 3.9, 0.22), col(0xf3efe6));
  up.position.y = 1.62;
  g.add(low, up);
  const glass = col(0x3d5566);
  for (const s of [-1, 1]) {
    const win = mesh(box(0.04, 0.48, 3.2), glass);
    win.position.set(s * 0.82, 1.66, -0.1);
    win.userData.noOutline = true;
    g.add(win);
  }
  const ws = mesh(box(1.4, 0.52, 0.04), glass);
  ws.position.set(0, 1.66, 1.96);
  ws.userData.noOutline = true;
  g.add(ws);
  // o V da frente e os faróis
  for (const s of [-1, 1]) {
    const v = mesh(box(0.08, 0.7, 0.03), col(0xf3efe6));
    v.position.set(s * 0.22, 1.0, 2.0);
    v.rotation.z = s * 0.55;
    v.userData.noOutline = true;
    g.add(v);
    const hl = mesh(cyl(0.13, 0.13, 0.06, 12), HEADLIGHT());
    hl.rotation.x = Math.PI / 2;
    hl.position.set(s * 0.6, 0.9, 2.0);
    g.add(hl);
  }
  const bumper = mesh(rbox(1.76, 0.14, 0.14, 0.05), col(0xd9d4cc));
  bumper.position.set(0, 0.42, 2.02);
  g.add(bumper);
  wheels(g, 0.78, [-1.3, 1.3]);
  // bagagem amarrada no teto
  if (Math.random() < 0.5) {
    const lug = mesh(rbox(1.1, 0.3, 1.4, 0.08), col(pick([0x8a5a3c, 0x6aa84f, 0x2f6db5])));
    lug.position.y = 2.2;
    g.add(lug);
  }
  return { obj: finish(g, OUT_THIN), kind: 'kombi', yMin: 0, yMax: 2.15, len: 4.1 };
}

export function onibus(): ObstacleModel {
  const g = new THREE.Group();
  const [body, stripe] = pick([
    [0xf2c14e, 0x2f7a5f],
    [0xe8e4dc, 0x2f6db5],
    [0x6aa84f, 0xf3efe6],
    [0xe0782a, 0x3a2a30],
  ]);
  const b = mesh(rbox(1.96, 2.95, 9, 0.2), col(body));
  b.position.y = 1.85;
  g.add(b);
  const glass = col(0x3d5566);
  for (const s of [-1, 1]) {
    const win = mesh(box(0.04, 0.95, 7.6), glass);
    win.position.set(s * 0.98, 2.35, -0.3);
    win.userData.noOutline = true;
    g.add(win);
    const st = mesh(box(0.04, 0.3, 8.6), col(stripe));
    st.position.set(s * 0.98, 1.3, 0);
    st.userData.noOutline = true;
    g.add(st);
  }
  const ws = mesh(box(1.7, 1.2, 0.04), glass);
  ws.position.set(0, 2.2, 4.5);
  ws.userData.noOutline = true;
  g.add(ws);
  const sign = mesh(box(1.4, 0.3, 0.04), texMat(busSign(pick(['CENTRO', 'VILA NOVA', 'TERMINAL', 'JD. AMÉRICA', 'ESTAÇÃO']))));
  sign.position.set(0, 3.05, 4.51);
  sign.userData.noOutline = true;
  g.add(sign);
  for (const s of [-1, 1]) {
    const hl = mesh(cyl(0.14, 0.14, 0.06, 12), HEADLIGHT());
    hl.rotation.x = Math.PI / 2;
    hl.position.set(s * 0.7, 0.85, 4.5);
    g.add(hl);
  }
  wheels(g, 0.88, [-3, 3], 0.45);
  return { obj: finish(g, OUT_THIN), kind: 'onibus', yMin: 0, yMax: 3.4, len: 9 };
}

export function barraca(): ObstacleModel {
  const g = new THREE.Group();
  const table = cached('banca', () => {
    const p = [part(box(1.7, 0.08, 1.3), 0, 0.9, 0)];
    for (const [x, z] of [
      [-0.8, -0.6],
      [0.8, -0.6],
      [-0.8, 0.6],
      [0.8, 0.6],
    ])
      p.push(part(cyl(0.035, 0.035, 2.55, 6), x, 1.275, z));
    return merge(p);
  });
  g.add(mesh(table, col(0xa8a49c)));
  const [a, c] = pick([
    ['#2f6db5', '#ffffff'],
    ['#e0782a', '#fff6e0'],
    ['#2f7a5f', '#f6cf5c'],
    ['#c94f3d', '#fff6e0'],
  ]);
  const tarp = mesh(box(1.95, 0.06, 1.55), texMat(stripes(a, c)));
  tarp.position.y = 2.55;
  g.add(tarp);
  // caixotes de fruta
  const fruits = [0xf08a24, 0xf5c518, 0xd94b3b, 0x6aa84f, 0x8e3b6b];
  for (let i = 0; i < 3; i++) {
    const crate = mesh(box(0.5, 0.25, 0.8), col(0xc9a27a));
    crate.position.set(-0.55 + i * 0.55, 1.07, 0.1);
    g.add(crate);
    const fc = pick(fruits);
    for (let k = 0; k < 6; k++) {
      const f = mesh(ball(0.09, 8), col(fc), false);
      f.position.set(-0.55 + i * 0.55 + ((k % 2) - 0.5) * 0.2, 1.24, 0.1 + (Math.floor(k / 2) - 1) * 0.22);
      f.userData.noOutline = true;
      g.add(f);
    }
  }
  // placa de preço
  const tag = mesh(box(0.5, 0.3, 0.03), col(0xf7eedb));
  tag.position.set(0.5, 1.5, 0.66);
  g.add(tag);
  return { obj: finish(g, OUT_THIN), kind: 'barraca', yMin: 0, yMax: 2.65, len: 1.6 };
}

export function carrinho(): ObstacleModel {
  const g = new THREE.Group();
  const cart = mesh(rbox(1.3, 0.9, 0.85, 0.08), texMat(stripes('#c94f3d', '#fbf1dc', 6)));
  cart.position.y = 0.85;
  g.add(cart);
  const glassBox = mesh(rbox(1.0, 0.55, 0.65, 0.05), keyed('popglass', () => cel({ color: 0xf6e9b0, transparent: true, opacity: 0.85 })));
  glassBox.position.y = 1.57;
  g.add(glassBox);
  for (let k = 0; k < 10; k++) {
    const p = mesh(ball(0.07, 6), col(0xfff6dc), false);
    p.position.set(rnd(-0.4, 0.4), rnd(1.35, 1.6), rnd(-0.25, 0.25));
    p.userData.noOutline = true;
    g.add(p);
  }
  const um = mesh(cached('umbrella', () => new THREE.ConeGeometry(1.0, 0.4, 10)), texMat(stripes('#f2c14e', '#2f6db5', 10)));
  um.position.y = 2.45;
  g.add(um);
  const pole = mesh(cyl(0.03, 0.03, 1.7, 6), col(0x8a8a90));
  pole.position.y = 1.6;
  g.add(pole);
  wheels(g, 0.55, [0.2], 0.25);
  return { obj: finish(g, OUT_THIN), kind: 'carrinho', yMin: 0, yMax: 2.65, len: 1.2 };
}

export function cacamba(): ObstacleModel {
  const g = new THREE.Group();
  const geo = cached('cacamba', () => {
    const c = new THREE.CylinderGeometry(1.15, 0.85, 1.2, 4, 1);
    c.rotateY(Math.PI / 4);
    c.scale(1.05, 1, 1.9);
    return c;
  });
  const b = mesh(geo, col(0xe0782a));
  b.position.y = 0.6;
  g.add(b);
  const rub = [0x9a948c, 0x8a5a3c, 0xc0603e, 0xd9d4cc];
  for (let k = 0; k < 9; k++) {
    const r = mesh(cached('rubble', () => new THREE.DodecahedronGeometry(0.28, 0)), col(pick(rub)));
    r.position.set(rnd(-0.55, 0.55), 1.25 + rnd(0, 0.2), rnd(-1.2, 1.2));
    r.rotation.set(rnd(0, 3), rnd(0, 3), 0);
    g.add(r);
  }
  // tábua espetada
  const plank = mesh(box(0.15, 0.04, 1.4), col(0xc9a27a));
  plank.position.set(0.2, 1.55, 0.3);
  plank.rotation.set(0.4, 0.3, 0.2);
  g.add(plank);
  return { obj: finish(g, OUT_THIN), kind: 'cacamba', yMin: 0, yMax: 1.75, len: 3.4 };
}

function posts(g: THREE.Group, h: number) {
  for (const s of [-1, 1]) {
    const p = mesh(cyl(0.06, 0.07, h, 8), col(0x8a5a3c));
    p.position.set(s * 0.98, h / 2, 0);
    g.add(p);
  }
}

/** Varal de lençóis atravessando a faixa: só passa mergulhando. */
export function varal(): ObstacleModel {
  const g = new THREE.Group();
  posts(g, 5.1);
  const line = mesh(cyl(0.015, 0.015, 2, 4), col(0xf3efe6), false);
  line.rotation.z = Math.PI / 2;
  line.position.y = 4.85;
  g.add(line);
  const sway: THREE.Object3D[] = [];
  const n = pick([2, 3]);
  for (let i = 0; i < n; i++) {
    const piv = new THREE.Group();
    const w = 1.8 / n - 0.05;
    piv.position.set(-0.9 + (i + 0.5) * (1.8 / n), 4.82, 0);
    piv.userData.swing = true;
    const len = 4.82 - 1.8 - rnd(0, 0.12);
    const s = mesh(box(w, len, 0.03), texMat(sheet()));
    s.position.y = -len / 2;
    piv.add(s);
    // prendedor
    const pin = mesh(box(0.05, 0.12, 0.06), col(pick([0xd94b3b, 0xf2c14e, 0x2f6db5])));
    pin.position.y = 0.02;
    piv.add(pin);
    g.add(piv);
    sway.push(piv);
  }
  outlineAll(g, OUT_THIN);
  g.traverse((x) => (x.castShadow = x instanceof THREE.Mesh && !x.userData.isOutline));
  return { obj: g, kind: 'varal', yMin: 1.75, yMax: 5.2, len: 0.4, sway };
}

/** Recado de faixa: as linhas, a cor do pano e a da letra. */
export type Banner = [string[], string, string];

const BANNERS: Banner[] = [
  [['PARABÉNS', 'Dona Cida', '80 aninhos'], '#f7eedb', '#c94f3d'],
  [['FESTA', 'na laje', 'sábado'], '#f2c14e', '#3a2a30'],
  [['VENDE-SE', 'tratar', 'no bar'], '#ffffff', '#2f6db5'],
  [['BEM-VINDO', 'ao', 'bairro'], '#2f7a5f', '#f7eedb'],
  [['BINGO', 'na quadra', 'domingo'], '#c94f3d', '#fbf1dc'],
  [['FORÇA', 'time', 'do bairro'], '#2f6db5', '#f6cf5c'],
];

/** Faixa de pano entre dois paus: também só passa por baixo. As fases trazem os próprios recados. */
export function faixa(banners: readonly Banner[] = BANNERS): ObstacleModel {
  const g = new THREE.Group();
  posts(g, 4.4);
  const [lines, bg, fg] = pick(banners);
  const ban = mesh(box(1.95, 2.45, 0.05), col(hex(bg)));
  ban.position.y = 1.85 + 2.45 / 2;
  g.add(ban);
  const face = mesh(cached('bannerface', () => new THREE.PlaneGeometry(1.95, 2.45)), texMat(banner(lines, bg, fg)), false);
  face.position.set(0, ban.position.y, 0.03);
  face.userData.noOutline = true;
  g.add(face);
  return { obj: finish(g, OUT_THIN), kind: 'faixa', yMin: 1.75, yMax: 4.4, len: 0.4 };
}

/** Pessoa sentada pilotando (moto, bicicleta), olhando para +z: tronco, cabeça com capacete, braços no guidão. */
function pilot(g: THREE.Group, seatY: number, seatZ: number, shirt: number, helmetColor: number, lean = 0.35) {
  const body = new THREE.Group();
  body.position.set(0, seatY, seatZ);
  body.rotation.x = lean;
  const torso = mesh(rbox(0.42, 0.55, 0.26, 0.1), col(shirt));
  torso.position.y = 0.3;
  body.add(torso);
  const head = mesh(ball(0.15, 12), col(0x8d5a3b));
  head.position.y = 0.72;
  body.add(head);
  const helmet = mesh(ball(0.18, 12), col(helmetColor));
  helmet.position.set(0, 0.76, -0.02);
  helmet.scale.set(1, 0.9, 1.05);
  body.add(helmet);
  const visor = mesh(box(0.26, 0.09, 0.04), col(0x2a3540));
  visor.position.set(0, 0.74, 0.16);
  visor.userData.noOutline = true;
  body.add(visor);
  for (const s of [-1, 1]) {
    const arm = mesh(cyl(0.05, 0.05, 0.5, 6), col(shirt));
    arm.position.set(s * 0.22, 0.38, 0.22);
    arm.rotation.x = Math.PI / 2 - 0.5;
    body.add(arm);
    const leg = mesh(cyl(0.06, 0.06, 0.55, 6), col(0x3a4a66));
    leg.position.set(s * 0.17, -0.05, 0.18);
    leg.rotation.x = Math.PI / 2 - 0.3;
    body.add(leg);
  }
  g.add(body);
}

function wheel(g: THREE.Group, r: number, z: number, thick = 0.08) {
  const w = mesh(cached(`tire${r}|${thick}`, () => new THREE.TorusGeometry(r, thick, 8, 18)), col(0x2a2a2e));
  w.rotation.y = Math.PI / 2;
  w.position.set(0, r + thick, z);
  g.add(w);
}

/** Moto de entregador com o baú atrás. */
export function moto(): ObstacleModel {
  const g = new THREE.Group();
  wheel(g, 0.3, 0.68, 0.09);
  wheel(g, 0.3, -0.68, 0.09);
  const color = pick([0xc94f3d, 0x2f6db5, 0x2a2a2e, 0xe0782a]);
  const tank = mesh(rbox(0.36, 0.3, 0.8, 0.1), col(color));
  tank.position.set(0, 0.78, 0.15);
  g.add(tank);
  const seat = mesh(rbox(0.32, 0.12, 0.6, 0.05), col(0x2a2a2e));
  seat.position.set(0, 0.95, -0.3);
  g.add(seat);
  const fork = mesh(cyl(0.04, 0.04, 0.8, 6), col(0x9a9aa0));
  fork.position.set(0, 0.7, 0.6);
  fork.rotation.x = -0.35;
  g.add(fork);
  const bar = mesh(cyl(0.03, 0.03, 0.7, 6), col(0x2a2a2e));
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 1.1, 0.5);
  g.add(bar);
  const hl = mesh(cyl(0.1, 0.1, 0.06, 10), HEADLIGHT());
  hl.rotation.x = Math.PI / 2;
  hl.position.set(0, 0.98, 0.74);
  g.add(hl);
  const bau = mesh(rbox(0.5, 0.45, 0.5, 0.05), col(pick([0xd94b3b, 0xf2c14e, 0xe0782a])));
  bau.position.set(0, 1.28, -0.72);
  g.add(bau);
  pilot(g, 0.98, -0.25, pick([0xf2c14e, 0x2f7a5f, 0xc94f3d]), pick([0xffffff, 0x2a2a2e, 0xd94b3b]));
  return { obj: finish(g, OUT_THIN), kind: 'moto', ...DIMS.moto };
}

/** Bicicleta (de cesto ou de corrida), vindo devagar. */
export function bicicleta(): ObstacleModel {
  const g = new THREE.Group();
  wheel(g, 0.33, 0.55, 0.035);
  wheel(g, 0.33, -0.55, 0.035);
  const frameCol = col(pick([0x2f6db5, 0x6aa84f, 0xd94b3b, 0xf2c14e]));
  const frame = cached('bikeframe', () =>
    merge([
      part(cyl(0.03, 0.03, 0.75, 6), 0, 0.62, 0.05, Math.PI / 2 - 0.1),
      part(cyl(0.03, 0.03, 0.6, 6), 0, 0.55, -0.3, 0.6),
      part(cyl(0.03, 0.03, 0.55, 6), 0, 0.6, 0.45, -0.3),
    ]),
  );
  g.add(mesh(frame, frameCol));
  const basket = mesh(box(0.34, 0.22, 0.28), col(0xc9a27a));
  basket.position.set(0, 0.95, 0.62);
  g.add(basket);
  pilot(g, 0.82, -0.25, pick([0xffffff, 0xee8a98, 0x6aa84f, 0x8e3b6b]), pick([0x2f6db5, 0xf2c14e, 0xffffff]), 0.25);
  return { obj: finish(g, OUT_THIN), kind: 'bicicleta', ...DIMS.bicicleta };
}

/** Carro de som: carro baixo com as cornetas no teto (anunciando a pamonha, o show, a promoção). */
export function carrosom(): ObstacleModel {
  const g = new THREE.Group();
  const color = pick([0xe8e4dc, 0x9a948c, 0xc94f3d, 0x2f6db5]);
  const low = mesh(rbox(1.7, 0.75, 3.9, 0.18), col(color));
  low.position.y = 0.68;
  g.add(low);
  const cab = mesh(rbox(1.5, 0.6, 2.1, 0.2), col(color));
  cab.position.set(0, 1.3, -0.2);
  g.add(cab);
  const glass = col(0x3d5566);
  const ws = mesh(box(1.3, 0.42, 0.04), glass);
  ws.position.set(0, 1.32, 0.86);
  ws.rotation.x = -0.35;
  ws.userData.noOutline = true;
  g.add(ws);
  for (const s of [-1, 1]) {
    const win = mesh(box(0.04, 0.4, 1.7), glass);
    win.position.set(s * 0.76, 1.33, -0.2);
    win.userData.noOutline = true;
    g.add(win);
    const hl = mesh(cyl(0.12, 0.12, 0.06, 12), HEADLIGHT());
    hl.rotation.x = Math.PI / 2;
    hl.position.set(s * 0.58, 0.75, 1.96);
    g.add(hl);
  }
  // rack e as cornetas, uma para cada lado
  const rack = mesh(box(1.2, 0.08, 1.2), col(0x4a4a50));
  rack.position.set(0, 1.66, -0.2);
  g.add(rack);
  const horn = cached('horn', () => {
    const c = new THREE.CylinderGeometry(0.34, 0.08, 0.7, 12, 1, true);
    c.rotateX(Math.PI / 2);
    return c;
  });
  for (const [x, ry] of [
    [-0.32, 0.5],
    [0.32, -0.5],
  ]) {
    const h = mesh(horn, col(0xd9d4cc));
    h.position.set(x, 2.05, -0.2);
    h.rotation.y = Math.PI + ry;
    h.material = col(0xd9d4cc);
    g.add(h);
    const back = mesh(cyl(0.12, 0.12, 0.2, 10), col(0x4a4a50));
    back.rotation.x = Math.PI / 2;
    back.position.set(x * 0.6, 2.05, -0.2);
    g.add(back);
  }
  wheels(g, 0.78, [-1.2, 1.2], 0.3);
  return { obj: finish(g, OUT_THIN), kind: 'carrosom', ...DIMS.carrosom };
}

export function obstacle(kind: ObstacleKind): ObstacleModel {
  switch (kind) {
    case 'moto':
      return moto();
    case 'bicicleta':
      return bicicleta();
    case 'carrosom':
      return carrosom();
    case 'kombi':
      return kombi();
    case 'onibus':
      return onibus();
    case 'barraca':
      return barraca();
    case 'carrinho':
      return carrinho();
    case 'cacamba':
      return cacamba();
    case 'varal':
      return varal();
    case 'faixa':
      return faixa();
  }
}

// ---------- coletáveis ----------

const FISH_GEO = () =>
  cached('fish', () => {
    const body = new THREE.SphereGeometry(0.2, 14, 10);
    body.scale(0.55, 0.9, 1.6);
    const tail = new THREE.ConeGeometry(0.18, 0.26, 4);
    tail.rotateX(-Math.PI / 2);
    tail.scale(0.35, 1.2, 1);
    tail.translate(0, 0, 0.42);
    return merge([body, tail]);
  });

export function fish(): THREE.Object3D {
  const g = new THREE.Group();
  const m = mesh(FISH_GEO(), keyed('fish', () => cel({ color: 0x9fc3d9, emissive: 0x1d3a52, emissiveIntensity: 0.35 })), false);
  m.rotation.y = Math.PI / 2;
  g.add(m);
  const eye = mesh(ball(0.035, 6), col(0x2a1e22), false);
  eye.position.set(0.11, 0.05, -0.17);
  eye.userData.noOutline = true;
  m.add(eye);
  return bake(g, OUT_THIN, false);
}

export function sardineCan(): THREE.Object3D {
  const g = new THREE.Group();
  const body = mesh(cached('can', () => new THREE.CylinderGeometry(0.42, 0.42, 0.22, 20)), [texMat(canLabel()), col(0xd9d4cc), col(0xd9d4cc)], false);
  body.rotation.x = Math.PI / 2;
  g.add(body);
  const ring = mesh(cached('canring', () => new THREE.TorusGeometry(0.1, 0.02, 6, 12)), col(0xc8c8cc), false);
  ring.position.set(0.18, 0, 0.13);
  g.add(ring);
  outlineAll(g, OUT_THIN);
  return g;
}

/** Capacete de obra: aguenta uma batida. */
export function helmet(): THREE.Object3D {
  const g = new THREE.Group();
  const yellow = col(0xf2c14e);
  const dome = mesh(cached('helmet', () => new THREE.SphereGeometry(0.36, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)), yellow, false);
  g.add(dome);
  const brim = mesh(cyl(0.5, 0.5, 0.05, 18), yellow, false);
  brim.position.y = 0.01;
  brim.scale.set(1, 1, 0.9);
  g.add(brim);
  const ridge = mesh(box(0.1, 0.08, 0.66), col(0xe0a92e), false);
  ridge.position.y = 0.33;
  g.add(ridge);
  g.rotation.x = -0.25;
  g.scale.setScalar(1.3);
  const root = new THREE.Group();
  root.add(g);
  return bake(root, OUT_THIN, false);
}

/** Halo em volta de um objeto (sprite aditivo). */
let glowTex: THREE.Texture | null = null;
export function glow(color = 0xfff0b0, size = 1.4): THREE.Sprite {
  if (!glowTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d')!;
    const gr = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)');
    gr.addColorStop(0.35, 'rgba(255,255,255,0.35)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, 64, 64);
    glowTex = new THREE.CanvasTexture(c);
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.setScalar(size);
  return s;
}

// ---------- céu ----------

export function cloud(): THREE.Object3D {
  const g = new THREE.Group();
  const mat = cel({ color: 0xffffff, emissive: 0xcfe0f0, emissiveIntensity: 0.35, fog: false });
  const n = 4 + Math.floor(Math.random() * 3);
  for (let i = 0; i < n; i++) {
    const b = mesh(cached('cloudball', () => new THREE.IcosahedronGeometry(1, 2)), mat, false);
    b.position.set((i - n / 2) * 1.6 + rnd(-0.4, 0.4), rnd(-0.2, 0.6) + (i > 0 && i < n - 1 ? 0.5 : 0), rnd(-0.5, 0.5));
    b.scale.setScalar(rnd(1.3, 2.1));
    g.add(b);
  }
  return bake(g, undefined, false);
}

/** Pipa colorida com rabiola. */
export function kite(): THREE.Object3D {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.7);
  shape.lineTo(0.5, 0);
  shape.lineTo(0, -0.8);
  shape.lineTo(-0.5, 0);
  shape.closePath();
  const [a, b] = pick([
    [0xc94f3d, 0xf2c14e],
    [0x2f6db5, 0xffffff],
    [0x6aa84f, 0xf2c14e],
    [0xd46bb0, 0x2f6db5],
  ]);
  const k = new THREE.Mesh(new THREE.ShapeGeometry(shape), cel({ color: a, side: THREE.DoubleSide, fog: false }));
  g.add(k);
  const cross = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.1), cel({ color: b, side: THREE.DoubleSide, fog: false }));
  g.add(cross);
  for (let i = 0; i < 6; i++) {
    const t = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.12), cel({ color: i % 2 ? a : b, side: THREE.DoubleSide, fog: false }));
    t.position.set(Math.sin(i * 0.9) * 0.15, -0.9 - i * 0.3, 0);
    g.add(t);
  }
  return bake(g, undefined, false);
}

/** Morro ao fundo, verde, com casinhas pontilhadas (as casinhas numa malha só, cor por vértice). */
export function hill(r: number, color: number): THREE.Object3D {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), cel({ color, fog: false }));
  m.scale.set(1.6, 0.7, 0.6);
  g.add(m);
  const houses = [0xf4b6a6, 0xf6d98a, 0xffffff, 0xb9cbe8, 0xe8a87c, 0xc0603e];
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < r * 1.4; i++) {
    const a = rnd(-1.1, 1.1);
    const h = rnd(0.05, 0.55);
    const x = Math.sin(a) * r * 1.6 * Math.cos(h * 1.2);
    const y = Math.sin(h * 1.2) * r * 0.7;
    const k = 1 - (x / (1.6 * r)) ** 2 - (y / (0.7 * r)) ** 2;
    if (k <= 0.02) continue;
    const b = new THREE.BoxGeometry(1.1, 0.8, 0.4).toNonIndexed();
    b.translate(x, y + 0.3, 0.6 * r * Math.sqrt(k) + 0.1);
    const c = new THREE.Color(pick(houses));
    const n = b.getAttribute('position').count;
    const arr = new Float32Array(n * 3);
    for (let j = 0; j < n; j++) arr.set([c.r, c.g, c.b], j * 3);
    b.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
    parts.push(b);
  }
  if (parts.length) g.add(new THREE.Mesh(merge(parts), keyed('hillhouses', () => cel({ vertexColors: true, fog: false }))));
  return g;
}

// ---------- protótipos reaproveitados ----------

/** Mesmo que as funções acima, mas clonando protótipos já prontos (rápido e sem lixo para o coletor). */
export const pooled = {
  building(side: -1 | 1): Built {
    const o = proto(`building${side}`, 28, () => {
      const b = building(side);
      b.obj.userData.len = b.len;
      return b.obj;
    });
    return { obj: o, len: o.userData.len };
  },
  wallLot(side: -1 | 1): Built {
    const o = proto(`lot${side}`, 5, () => {
      const b = wallLot(side);
      b.obj.userData.len = b.len;
      return b.obj;
    });
    return { obj: o, len: o.userData.len };
  },
  tree: () => proto('tree', 8, tree),
  pole: () => proto('pole', 4, pole),
  wires: (span: number) => proto(`wires${span}`, 1, () => wires(span)),
  sneakers: () => proto('sneakers', 2, sneakers),
  orelhao: (side: -1 | 1) => proto(`orelhao${side}`, 2, () => orelhao(side)),
  barTable: () => proto('table', 8, barTable),
  bin: () => proto('bin', 1, bin),
  flags: (width: number) => proto(`flags${width}`, 2, () => flags(width)),
  fish: () => proto('fish', 1, fish),
  can: () => proto('can', 1, sardineCan),
  helmet: () => proto('helmet', 1, helmet),
  obstacle(kind: ObstacleKind): ObstacleModel {
    const variety = { kombi: 6, onibus: 4, barraca: 5, carrinho: 2, cacamba: 3, varal: 6, faixa: 6, moto: 4, bicicleta: 4, carrosom: 3 }[kind];
    return pooled.obstacleFrom(kind, variety, () => obstacle(kind));
  },
  /** Obstáculo de um modelo qualquer (os temas trocam a cara de alguns), com `variety` versões no pool. */
  obstacleFrom(key: string, variety: number, make: () => ObstacleModel): ObstacleModel {
    const o = proto(key, variety, () => {
      const m = make();
      m.obj.userData.model = { kind: m.kind, yMin: m.yMin, yMax: m.yMax, len: m.len };
      return m.obj;
    });
    const sway: THREE.Object3D[] = [];
    o.traverse((x) => x.userData.swing && sway.push(x));
    return { ...(o.userData.model as Omit<ObstacleModel, 'obj'>), obj: o, sway: sway.length ? sway : undefined };
  },
};

/** Peças para montar objetos em outros arquivos (os temas, como a praia em src/beach.ts). */
export const kit = { finish, cached, box, rbox, cyl, ball, posts, OUT, OUT_THIN, rnd, pick };
