// A praia: avenida beira-mar com prédios de um lado e, do outro, o calçadão de ondinhas, a areia e o mar. Os
// obstáculos são os mesmos do bairro com cara de praia (mesmo tamanho para a colisão, ver DIMS em src/rules.ts).
import * as THREE from 'three';
import { banner, canvas, stripes, tex } from './textures';
import { kit, type ObstacleModel } from './props';
import { DIMS } from './rules';
import { col, mesh, outlineAll, texMat } from './toon';

const { finish, cached, box, rbox, cyl, ball, posts, OUT_THIN, rnd, pick } = kit;

// ---------- texturas ----------

/** Calçadão de pedra portuguesa: ondas pretas e brancas. */
export function boardwalk(): THREE.CanvasTexture {
  const S = 128;
  const [c, ctx] = canvas(S);
  ctx.fillStyle = '#f3efe6';
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = '#3a3438';
  for (const y0 of [0, 64]) {
    ctx.beginPath();
    ctx.moveTo(0, y0 + 16);
    for (let y = 0; y <= 64; y += 2) ctx.lineTo(S / 2 + Math.sin((y / 64) * Math.PI * 2) * 34 - 16, y0 + y);
    for (let y = 64; y >= 0; y -= 2) ctx.lineTo(S / 2 + Math.sin((y / 64) * Math.PI * 2) * 34 + 16, y0 + y);
    ctx.closePath();
    ctx.fill();
  }
  // pedrinhas
  for (let i = 0; i < 500; i++) {
    ctx.fillStyle = `rgba(0,0,0,${(Math.random() * 0.08).toFixed(3)})`;
    ctx.fillRect(Math.random() * S, Math.random() * S, 3, 3);
  }
  return tex(c, true);
}

/** Canga estampada para o varal. */
function canga(): THREE.CanvasTexture {
  const [c, ctx] = canvas(128, 256);
  const [a, b, d] = pick([
    ['#f2c14e', '#e0782a', '#2f6db5'],
    ['#d46bb0', '#f6d98a', '#2f7a5f'],
    ['#2f6db5', '#a8d5c2', '#ffffff'],
    ['#c94f3d', '#f2c14e', '#2f7a5f'],
  ]);
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 256);
  ctx.fillStyle = d;
  if (Math.random() < 0.5) {
    // folhas de coqueiro
    for (let k = 0; k < 6; k++) {
      ctx.save();
      ctx.translate(64, 150);
      ctx.rotate((k / 6) * Math.PI * 2);
      ctx.beginPath();
      ctx.ellipse(0, -40, 12, 40, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else {
    // sol
    ctx.beginPath();
    ctx.arc(64, 110, 34, 0, Math.PI * 2);
    ctx.fill();
    for (let y = 170; y < 256; y += 18) ctx.fillRect(0, y, 128, 6);
  }
  ctx.strokeStyle = '#3a2a30';
  ctx.lineWidth = 5;
  ctx.strokeRect(0, 0, 128, 256);
  return tex(c);
}
const cangas: THREE.CanvasTexture[] = [];
const cangaTex = () => (cangas.length < 6 ? (cangas.push(canga()), cangas.at(-1)!) : pick(cangas));

// ---------- beira-mar ----------

export function coqueiro(): THREE.Object3D {
  const g = new THREE.Group();
  const lean = rnd(-0.25, 0.25);
  const trunk = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(lean * 2, 3, 0), new THREE.Vector3(lean * 4.5, 6.2, 0)]);
  const t = mesh(new THREE.TubeGeometry(trunk, 10, 0.16, 7), col(0x9a7a56));
  g.add(t);
  const top = trunk.getPoint(1);
  const leaf = cached('palmleaf', () => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.quadraticCurveTo(1.4, 0.45, 2.8, -0.6);
    shape.quadraticCurveTo(1.4, -0.05, 0, 0);
    const geo = new THREE.ShapeGeometry(shape, 6);
    geo.rotateX(-Math.PI / 2);
    return geo;
  });
  for (let i = 0; i < 7; i++) {
    const l = mesh(leaf, col(i % 2 ? 0x4f8f3f : 0x5f9e4f), false);
    l.position.copy(top);
    l.rotation.set(rnd(-0.15, 0.15), (i / 7) * Math.PI * 2, -0.45 - rnd(0, 0.2));
    (l.material as THREE.Material).side = THREE.DoubleSide;
    g.add(l);
  }
  for (let i = 0; i < 4; i++) {
    const coco = mesh(ball(0.16, 8), col(0x6a8a3a));
    coco.position.set(top.x + Math.cos(i * 1.7) * 0.2, top.y - 0.2, Math.sin(i * 1.7) * 0.2);
    g.add(coco);
  }
  return finish(g, OUT_THIN);
}

export function quiosque(side: -1 | 1): THREE.Object3D {
  const g = new THREE.Group();
  const base = mesh(rbox(2.6, 1.1, 2.6, 0.08), col(pick([0xf3efe6, 0xa8d5c2, 0xf6d98a])));
  base.position.y = 0.55;
  g.add(base);
  const counter = mesh(box(2.8, 0.1, 2.8), col(0x8a5a3c));
  counter.position.y = 1.15;
  g.add(counter);
  for (const [x, z] of [
    [-1.2, -1.2],
    [1.2, -1.2],
    [-1.2, 1.2],
    [1.2, 1.2],
  ]) {
    const p = mesh(cyl(0.06, 0.06, 1.6, 6), col(0x8a5a3c));
    p.position.set(x, 1.95, z);
    g.add(p);
  }
  const roof = mesh(cached('kioskroof', () => new THREE.ConeGeometry(2.3, 1.1, 4)), col(0xd9b26a));
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 3.25;
  g.add(roof);
  const sign = mesh(box(1.6, 0.36, 0.06), texMat(banner(['ÁGUA DE COCO'], '#2f7a5f', '#f7eedb')));
  sign.position.set(0, 2.5, -side * 1.31);
  sign.rotation.y = side === 1 ? 0 : Math.PI;
  sign.userData.noOutline = true;
  g.add(sign);
  // banquinhos
  for (const z of [-0.8, 0, 0.8]) {
    const st = mesh(cyl(0.18, 0.18, 0.7, 8), col(0xd94b3b));
    st.position.set(-side * 1.7, 0.35, z);
    g.add(st);
  }
  return finish(g, OUT_THIN);
}

export function guardaSol(): THREE.Object3D {
  const g = new THREE.Group();
  const [a, b] = pick([
    ['#f2c14e', '#ffffff'],
    ['#2f6db5', '#ffffff'],
    ['#c94f3d', '#f7eedb'],
    ['#2f7a5f', '#f6d98a'],
    ['#d46bb0', '#ffffff'],
  ]);
  const um = mesh(cached('beachum', () => new THREE.ConeGeometry(1.4, 0.5, 12)), texMat(stripes(a, b, 12)));
  um.position.y = 2.3;
  um.rotation.z = rnd(-0.2, 0.2);
  g.add(um);
  const pole = mesh(cyl(0.035, 0.035, 2.3, 6), col(0xf3efe6));
  pole.position.y = 1.15;
  g.add(pole);
  for (const s of [-1, 1]) {
    const chair = mesh(box(0.55, 0.06, 1.2), col(pick([0x2f6db5, 0xf2c14e, 0xffffff, 0xd94b3b])));
    chair.position.set(s * 0.7, 0.35, 0.3);
    chair.rotation.x = -0.35;
    g.add(chair);
  }
  const towel = mesh(box(0.8, 0.02, 1.6), col(pick([0xee8a98, 0xa8d5c2, 0xf6d98a])), false);
  towel.position.set(rnd(-1.5, 1.5), 0.02, rnd(-1.2, 1.2));
  g.add(towel);
  return finish(g, OUT_THIN);
}

export function salvaVidas(): THREE.Object3D {
  const g = new THREE.Group();
  for (const [x, z] of [
    [-0.7, -0.7],
    [0.7, -0.7],
    [-0.7, 0.7],
    [0.7, 0.7],
  ]) {
    const leg = mesh(cyl(0.07, 0.07, 3, 6), col(0xf3efe6));
    leg.position.set(x, 1.5, z);
    g.add(leg);
  }
  const cab = mesh(rbox(1.8, 1.3, 1.8, 0.08), col(0xd94b3b));
  cab.position.y = 3.6;
  g.add(cab);
  const roof = mesh(box(2.1, 0.12, 2.1), col(0xf3efe6));
  roof.position.y = 4.32;
  g.add(roof);
  const flag = mesh(box(0.04, 0.5, 0.8), col(0xf2c14e));
  flag.position.set(0, 5, 0.4);
  g.add(flag);
  const mast = mesh(cyl(0.03, 0.03, 1.3, 6), col(0xf3efe6));
  mast.position.y = 4.9;
  g.add(mast);
  return finish(g, OUT_THIN);
}

/** O mar (um plano azul ao longo da avenida, do lado direito) e a espuma na beira. */
export function sea(L: number, zc: number): THREE.Object3D[] {
  const water = mesh(new THREE.PlaneGeometry(400, L), col(0x3f9ccf), false);
  water.rotation.x = -Math.PI / 2;
  water.position.set(24 + 200, 0.05, zc);
  const shallow = mesh(new THREE.PlaneGeometry(6, L), col(0x7cc9de), false);
  shallow.rotation.x = -Math.PI / 2;
  shallow.position.set(24 + 3, 0.07, zc);
  const foam = mesh(new THREE.PlaneGeometry(0.8, L), col(0xffffff), false);
  foam.rotation.x = -Math.PI / 2;
  foam.position.set(24, 0.09, zc);
  return [water, shallow, foam];
}

// ---------- obstáculos com cara de praia ----------

/** Barraca de coco (no lugar da barraca de feira). */
export function barracaCoco(): ObstacleModel {
  const g = new THREE.Group();
  const table = mesh(box(1.7, 0.08, 1.3), col(0xa8a49c));
  table.position.y = 0.9;
  g.add(table);
  for (const [x, z] of [
    [-0.8, -0.6],
    [0.8, -0.6],
    [-0.8, 0.6],
    [0.8, 0.6],
  ]) {
    const p = mesh(cyl(0.035, 0.035, 2.55, 6), col(0xa8a49c));
    p.position.set(x, 1.275, z);
    g.add(p);
  }
  const tarp = mesh(box(1.95, 0.06, 1.55), texMat(stripes('#f2c14e', '#2f7a5f')));
  tarp.position.y = 2.55;
  g.add(tarp);
  for (let k = 0; k < 9; k++) {
    const c = mesh(ball(0.17, 8), col(0x6a9a3a));
    c.position.set(-0.5 + (k % 3) * 0.5, 1.1 + Math.floor(k / 3) * 0.22, -0.3 + (Math.floor(k / 3) % 2) * 0.25);
    g.add(c);
  }
  return { obj: finish(g, OUT_THIN), kind: 'barraca', ...DIMS.barraca };
}

/** Carrinho de sorvete (no lugar do de pipoca). */
export function carrinhoSorvete(): ObstacleModel {
  const g = new THREE.Group();
  const cart = mesh(rbox(1.3, 0.95, 0.85, 0.1), texMat(stripes('#2f6db5', '#ffffff', 6)));
  cart.position.y = 0.88;
  g.add(cart);
  const lid = mesh(rbox(1.3, 0.12, 0.85, 0.05), col(0xffffff));
  lid.position.y = 1.42;
  g.add(lid);
  const cone = mesh(cached('icecone', () => new THREE.ConeGeometry(0.16, 0.4, 8)), col(0xd9a86a));
  cone.rotation.x = Math.PI;
  cone.position.set(0, 1.75, 0);
  g.add(cone);
  const scoop = mesh(ball(0.2, 10), col(0xee8a98));
  scoop.position.set(0, 2.0, 0);
  g.add(scoop);
  const um = mesh(cached('umbrella', () => new THREE.ConeGeometry(1.0, 0.4, 10)), texMat(stripes('#ee8a98', '#ffffff', 10)));
  um.position.y = 2.45;
  g.add(um);
  const pole = mesh(cyl(0.03, 0.03, 1.2, 6), col(0x8a8a90));
  pole.position.set(0.5, 1.85, 0);
  g.add(pole);
  return { obj: finish(g, OUT_THIN), kind: 'carrinho', ...DIMS.carrinho };
}

/** Carreta de cadeiras e isopor (no lugar da caçamba). */
export function cadeiras(): ObstacleModel {
  const g = new THREE.Group();
  const deck = mesh(box(1.5, 0.12, 3.2), col(0x8a5a3c));
  deck.position.y = 0.42;
  g.add(deck);
  for (const z of [-1.1, 1.1])
    for (const x of [-0.7, 0.7]) {
      const w = mesh(cyl(0.22, 0.22, 0.12, 10), col(0x2a2a2e));
      w.rotation.z = Math.PI / 2;
      w.position.set(x, 0.22, z);
      g.add(w);
    }
  const colors = [0x2f6db5, 0xf2c14e, 0xd94b3b, 0x2f7a5f, 0xffffff];
  for (let i = 0; i < 6; i++) {
    const ch = mesh(box(1.2, 0.9, 0.08), col(colors[i % colors.length]));
    ch.position.set(0, 0.95, -1.3 + i * 0.22);
    ch.rotation.x = 0.25;
    g.add(ch);
  }
  for (const z of [0.6, 1.2]) {
    const ice = mesh(rbox(0.9, 0.6, 0.5, 0.06), col(0xf7f7f2));
    ice.position.set(0, 0.8, z);
    g.add(ice);
  }
  return { obj: finish(g, OUT_THIN), kind: 'cacamba', ...DIMS.cacamba };
}

/** Varal de cangas à venda (no lugar do varal de lençol). */
export function varalCangas(): ObstacleModel {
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
    const len = 4.82 - 1.8;
    const s = mesh(box(w, len, 0.03), texMat(cangaTex()));
    s.position.y = -len / 2;
    piv.add(s);
    g.add(piv);
    sway.push(piv);
  }
  outlineAll(g, OUT_THIN);
  g.traverse((x) => (x.castShadow = x instanceof THREE.Mesh && !x.userData.isOutline));
  return { obj: g, kind: 'varal', ...DIMS.varal, sway };
}

const BEACH_BANNERS: [string[], string, string][] = [
  [['ALUGA-SE', 'cadeira e', 'guarda-sol'], '#f7eedb', '#2f6db5'],
  [['ALTINHA', 'domingo', 'às 8h'], '#f2c14e', '#3a2a30'],
  [['AULA DE', 'SURFE', 'tratar aqui'], '#2f6db5', '#f7eedb'],
  [['CAMARÃO', 'no', 'quiosque 4'], '#e0782a', '#fff6e0'],
];

/** Faixa de pano com recado de praia. */
export function faixaPraia(): ObstacleModel {
  const g = new THREE.Group();
  posts(g, 4.4);
  const [lines, bg, fg] = pick(BEACH_BANNERS);
  const ban = mesh(box(1.95, 2.45, 0.05), col(parseInt(bg.slice(1), 16)));
  ban.position.y = 1.85 + 2.45 / 2;
  g.add(ban);
  const face = mesh(cached('bannerface', () => new THREE.PlaneGeometry(1.95, 2.45)), texMat(banner(lines, bg, fg)), false);
  face.position.set(0, ban.position.y, 0.03);
  face.userData.noOutline = true;
  g.add(face);
  return { obj: finish(g, OUT_THIN), kind: 'faixa', ...DIMS.faixa };
}
