// Fase da praia: avenida beira-mar com prédios altos de um lado e, do outro, o calçadão de ondinhas, a areia e o mar. Os
// obstáculos são os mesmos do bairro com cara de praia (mesmo tamanho para a colisão, ver DIMS em src/rules.ts).
import * as THREE from 'three';
import { type Block, front, once, OPX, type Placed, placed, pooledTex, type Theme } from './fase';
import * as P from './props';
import { type Banner, kit, type ObstacleModel } from './props';
import { DIMS } from './rules';
import { banner, canvas, facade, FLOOR_H, FONT_BOLD, INK, SHOPS, sidewalk, stripes, tex } from './textures';
import { col, mesh, outlineAll, proto, texMat } from './toon';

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

// ---------- prédios da orla ----------

const ORLA_WALLS = ['#f3efe6', '#ffffff', '#f4d9b8', '#a8d5c2', '#b9cbe8', '#f1c6d8', '#f6d98a', '#e8c4a8', '#d8e4e8'];
const ORLA_NAMES = ['Ed. Maré Alta', 'Ed. Gaivota', 'Ed. Coral', 'Ed. Netuno', 'Ed. Ondina', 'Ed. Brisa do Mar', 'Ed. Atlântico', 'Ed. Estrela do Mar', 'Ed. Concha Azul', 'Ed. Farol'];
const HOTELS = ['HOTEL BRISA', 'HOTEL MAR AZUL', 'POUSADA DO SOL', 'HOTEL ATLÂNTICO'];

/** Um andar de apartamentos (a textura repete na altura): pastilha e portas de vidro da varanda. */
function aptFloor(w: number, wall: string): THREE.CanvasTexture {
  const W = w * OPX,
    H = FLOOR_H * OPX;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, W, H);
  // pastilhinha
  ctx.strokeStyle = 'rgba(60,40,40,0.07)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 8) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y < H; y += 8) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  const n = Math.max(2, Math.round(w / 2.4));
  const bay = W / n;
  for (let i = 0; i < n; i++) {
    const ww = bay * 0.72,
      x = bay * i + (bay - ww) / 2,
      y = 0.45 * OPX,
      h = 2.15 * OPX;
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#4f86a8');
    g.addColorStop(1, '#a9d4e4');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, ww, h);
    // cortina de um lado, às vezes
    if (Math.random() < 0.5) {
      ctx.fillStyle = pick(['#f7eedb', '#f6d98a', '#ee8a98', '#ffffff']);
      ctx.fillRect(Math.random() < 0.5 ? x : x + ww * 0.7, y, ww * 0.3, h);
    }
    // reflexo
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.moveTo(x + ww * 0.15, y + h);
    ctx.lineTo(x + ww * 0.45, y);
    ctx.lineTo(x + ww * 0.6, y);
    ctx.lineTo(x + ww * 0.3, y + h);
    ctx.fill();
    // caixilho de alumínio
    ctx.strokeStyle = '#d9dde0';
    ctx.lineWidth = 5;
    ctx.strokeRect(x, y, ww, h);
    ctx.beginPath();
    ctx.moveTo(x + ww / 2, y);
    ctx.lineTo(x + ww / 2, y + h);
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x - 3, y - 3, ww + 6, h + 6);
  }
  // laje entre os andares
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.fillRect(0, H - 7, W, 7);
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, 4, H);
  ctx.fillRect(W - 4, 0, 4, H);
  return tex(c, true);
}

/** Térreo do prédio: portaria de vidro com o nome do edifício e o gradil. */
export function portaria(w: number, wall: string, names: readonly string[] = ORLA_NAMES): THREE.CanvasTexture {
  const W = w * OPX,
    H = FLOOR_H * OPX;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#d8cfc2';
  ctx.fillRect(0, 0, W, H);
  // pedra no revestimento
  ctx.strokeStyle = 'rgba(90,70,60,0.15)';
  ctx.lineWidth = 2;
  for (let y = 0; y < H; y += 18) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  // faixa da cor do prédio em cima
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, W, 0.35 * OPX);
  // hall de vidro
  const gw = Math.min(W * 0.5, 3 * OPX),
    gx = (W - gw) / 2,
    gy = 0.95 * OPX;
  ctx.fillStyle = '#e9d9b0';
  ctx.fillRect(gx, gy, gw, H - gy);
  ctx.fillStyle = 'rgba(90,130,150,0.45)';
  ctx.fillRect(gx, gy, gw, H - gy);
  ctx.strokeStyle = '#3a3438';
  ctx.lineWidth = 4;
  for (let x = gx; x <= gx + gw + 1; x += gw / 3) {
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  ctx.strokeRect(gx, gy, gw, H - gy);
  // nome do edifício
  ctx.fillStyle = INK;
  let size = 26;
  const name = pick(names);
  do ctx.font = `700 ${size--}px ${FONT_BOLD}`;
  while (ctx.measureText(name).width > W * 0.8 && size > 10);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, W / 2, 0.66 * OPX);
  // gradil na frente da garagem e do jardim
  ctx.strokeStyle = '#2f3a3a';
  ctx.lineWidth = 3;
  const gt = H - 1.3 * OPX;
  for (const [x0, x1] of [
    [0, gx - 6],
    [gx + gw + 6, W],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x0, gt);
    ctx.lineTo(x1, gt);
    ctx.stroke();
    for (let x = x0 + 5; x < x1; x += 9) {
      ctx.beginPath();
      ctx.moveTo(x, gt);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
  }
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, 4, H);
  ctx.fillRect(W - 4, 0, 4, H);
  return tex(c);
}

/** Letreiro comprido no alto do hotel. */
function hotelSign(name: string, w: number): THREE.CanvasTexture {
  const W = w * OPX,
    H = 1.1 * OPX;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = pick(['#2f6db5', '#c94f3d', '#2f7a5f']);
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffffff';
  let size = 44;
  do ctx.font = `800 ${size--}px ${FONT_BOLD}`;
  while (ctx.measureText(name).width > W * 0.9 && size > 10);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, W / 2, H / 2 + 2);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.strokeRect(0, 0, W, H);
  return tex(c);
}

/** Prédio alto da avenida beira-mar: térreo com portaria (ou comércio), andares de varanda e casa de máquinas. */
export function predio(side: -1 | 1): Placed {
  const w = pick([6, 7, 8, 8, 9]);
  const D = pick([8, 9, 10]);
  const floors = pick([5, 6, 7, 8, 8, 9, 10, 12]);
  const hotel = Math.random() < 0.18;
  const wall = pick(ORLA_WALLS);
  const wallHex = parseInt(wall.slice(1), 16);
  const up = floors - 1;
  const h = floors * FLOOR_H;
  const g = new THREE.Group();
  const body = mesh(box(D, h, w), col(wallHex));
  body.position.y = h / 2;
  g.add(body);
  const fx = -side * (D / 2);
  // térreo: portaria ou um comércio de frente para a praia
  const shop = Math.random() < 0.35 ? pick(SHOPS) : undefined;
  const ground = shop
    ? pooledTex(`orlaloja${w}`, 4, () => facade({ w, floors: 1, wall, shop, door: 'open', brickTop: false }))
    : pooledTex(`orlaport${w}|${wall}`, 2, () => portaria(w, wall));
  g.add(front(w, FLOOR_H, 1, ground, side, fx, FLOOR_H / 2));
  // marquise sobre a entrada
  const mq = mesh(box(1.4, 0.18, w - 0.4), col(0xe8e2d6));
  mq.position.set(fx - side * 0.7, FLOOR_H - 0.05, 0);
  g.add(mq);
  // andares de apartamento
  const apt = pooledTex(`orlaapt${w}|${wall}`, 2, () => aptFloor(w, wall));
  g.add(front(w, up * FLOOR_H, up, apt, side, fx, FLOOR_H + (up * FLOOR_H) / 2));
  // varandas: laje e guarda-corpo de vidro (ou de alvenaria) em cada andar
  const balcony = Math.random() < 0.75;
  if (balcony) {
    const glass = Math.random() < 0.6;
    const railColor = glass ? 0x9fd0de : pick([0xffffff, 0xf3efe6, wallHex]);
    const bw = w - 0.5;
    for (let f = 1; f < floors; f++) {
      const y = f * FLOOR_H;
      const slab = mesh(box(1.1, 0.16, bw), col(0xf3efe6));
      slab.position.set(fx - side * 0.55, y, 0);
      g.add(slab);
      const rail = mesh(box(0.06, 0.9, bw), col(railColor));
      rail.position.set(fx - side * 1.07, y + 0.53, 0);
      g.add(rail);
    }
  }
  // platibanda, casa de máquinas e caixa d'água
  const lip = mesh(box(D + 0.1, 0.4, w + 0.1), col(0xe8e2d6));
  lip.position.y = h + 0.2;
  g.add(lip);
  const cm = mesh(box(3, 2.2, 2.6), col(wallHex));
  cm.position.set(side * rnd(0.5, 1.5), h + 1.1, rnd(-w / 2 + 1.5, w / 2 - 1.5));
  g.add(cm);
  const cmTop = mesh(box(3.2, 0.2, 2.8), col(0xe8e2d6));
  cmTop.position.copy(cm.position).setY(h + 2.3);
  g.add(cmTop);
  if (hotel) {
    // letreiro no alto, de frente para a rua
    const name = pick(HOTELS);
    const sw = Math.min(w - 0.6, 6);
    const sign = mesh(cached(`hotelsign${sw}`, () => new THREE.PlaneGeometry(sw, 1.1)), texMat(pooledTex(`hotel${name}${sw}`, 1, () => hotelSign(name, sw))), false);
    sign.position.set(fx, h + 1.15, 0);
    sign.rotation.y = -side * (Math.PI / 2);
    sign.userData.noOutline = true;
    g.add(sign);
    for (const z of [-sw / 2 + 0.4, sw / 2 - 0.4]) {
      const leg = mesh(box(0.08, 0.6, 0.08), col(0x8a8a90));
      leg.position.set(fx + side * 0.05, h + 0.3, z);
      g.add(leg);
    }
  }
  // o prédio fica com a frente na beira da calçada (x = ±6,2), qualquer que seja a profundidade
  return { obj: finish(g), x: side * (6.2 + D / 2), len: w };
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

const BEACH_BANNERS: Banner[] = [
  [['ALUGA-SE', 'cadeira e', 'guarda-sol'], '#f7eedb', '#2f6db5'],
  [['ALTINHA', 'domingo', 'às 8h'], '#f2c14e', '#3a2a30'],
  [['AULA DE', 'SURFE', 'tratar aqui'], '#2f6db5', '#f7eedb'],
  [['CAMARÃO', 'no', 'quiosque 4'], '#e0782a', '#fff6e0'],
];

// ---------- a fase ----------

const pool = {
  coqueiro: () => proto('coqueiro', 6, coqueiro),
  quiosque: (s: -1 | 1) => proto(`quiosque${s}`, 3, () => quiosque(s)),
  guardaSol: () => proto('guardasol', 6, guardaSol),
  salvaVidas: () => proto('salvavidas', 1, salvaVidas),
  predio: (s: -1 | 1) => placed(`predio${s}`, 14, () => predio(s)),
};
/** Peças da praia que outras fases reaproveitam (o mar, o coqueiro, o guarda-sol, os obstáculos). */
export const pooledBeach = pool;

const calcadao = once(boardwalk);

/** Avenida beira-mar com prédios altos de um lado e, do outro, o calçadão de ondinhas, a areia e o mar. */
export const praia: Theme = {
  name: 'Praia',
  walk: (s) => (s === 1 ? calcadao() : sidewalk()),
  ground: (s) => (s === 1 ? 0xf0dcaa : 0xb9a88e),
  statics: (L, zc) => sea(L, zc),
  block(s) {
    if (s === -1) {
      // a avenida: prédios altos com um recuo entre eles, de jardim com coqueiro ou amendoeira
      const b = pool.predio(-1);
      const gap = rnd(1.2, 3.2);
      // dz conta do meio do pedaço (prédio + recuo): o prédio vem primeiro, o recuo depois
      const items: Block['items'] = [{ obj: b.obj, x: b.x, dz: gap / 2 }];
      if (gap > 2.2) {
        const t = Math.random() < 0.6 ? pool.coqueiro() : P.pooled.tree();
        items.push({ obj: t, x: rnd(-8, -7), dz: -b.len / 2 });
      }
      if (Math.random() < 0.12) items.push({ obj: P.pooled.bin(), x: -4.1, dz: gap / 2 });
      return { len: b.len + gap, items };
    }
    // do lado do mar: coqueiro no calçadão, quiosque, guarda-sóis na areia, de vez em quando o posto
    const items: Block['items'] = [];
    const r = Math.random();
    if (r < 0.22) items.push({ obj: pool.quiosque(1), x: 9, dz: 0 });
    else if (r < 0.3) items.push({ obj: pool.salvaVidas(), x: 15, dz: 0 });
    if (Math.random() < 0.7) items.push({ obj: pool.coqueiro(), x: rnd(5.4, 6.2), dz: rnd(-2, 2) });
    for (let i = 0; i < 2; i++) if (Math.random() < 0.6) items.push({ obj: pool.guardaSol(), x: rnd(11, 21), dz: rnd(-3, 3) });
    return { len: rnd(6, 9), items };
  },
  poles: true,
  hills: [
    [-70, -220, 46, 0x6fa87c],
    [-10, -250, 36, 0x7fb48a],
    [90, -240, 52, 0x5f9a70],
    [150, -200, 30, 0x86b894],
  ],
  obstacles: {
    barraca: [4, barracaCoco],
    carrinho: [2, carrinhoSorvete],
    cacamba: [3, cadeiras],
    varal: [5, varalCangas],
    faixa: [4, () => P.faixa(BEACH_BANNERS)],
  },
};
