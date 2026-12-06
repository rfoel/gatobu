// Miami: a avenida da praia com os hotéis art déco em tom pastel (frisos brancos, a torrinha com o nome em pé e os
// néons, que acendem no entardecer e à noite), mesinhas de café na calçada e, do outro lado, o gramado com coqueiros,
// a areia com as guaritas coloridas dos salva-vidas e o mar. Os obstáculos são os mesmos do bairro, com alguns
// trocados (conversível, faixa), no mesmo tamanho para a colisão (DIMS em src/rules.ts).
import * as THREE from 'three';
import * as B from './beach';
import { type Block, farBuildings, front, once, OPX, type Placed, placed, pooledTex, type Theme } from './fase';
import * as P from './props';
import { type Banner, glow, kit, type ObstacleModel } from './props';
import { DIMS } from './rules';
import { canvas, FLOOR_H, FONT_BOLD, FONT_SIGN, INK, sidewalk, stripes, tex } from './textures';
import { cel, col, keyed, mesh, proto, texMat } from './toon';

const { finish, cached, box, rbox, cyl, ball, OUT_THIN, rnd, pick } = kit;

// ---------- cores ----------

/** Parede, friso (as faixas e a torrinha) e o néon de cada hotel. */
const DECO: [string, string, number][] = [
  ['#f6c6d4', '#5fb8b0', 0x5ff0e0],
  ['#bfe6dc', '#e86f8f', 0xff6fb0],
  ['#fbe3a8', '#3f9fc4', 0x6fd8ff],
  ['#d8c8ee', '#f2a45c', 0xffb860],
  ['#c7e4f4', '#e86f8f', 0xff6fb0],
  ['#ffffff', '#5fb8b0', 0x5ff0e0],
  ['#ffd8c0', '#2f8f8a', 0x7ff7d0],
  ['#f9f0dc', '#c96bb0', 0xe07fff],
];
const HOTEL_NAMES = ['CORAL', 'PALMS', 'BREEZE', 'STARLITE', 'SUNRISE', 'PELICANO', 'FLAMINGO', 'AQUA', 'TROPICANA', 'LIDO', 'OCEANIC', 'BAHIA'];
const CAFES = ['CAFÉ CUBANO', 'GELATO', 'SUSHI BAR', 'CAFECITO', 'JUICE BAR', 'TACOS'];

const neonMat = (c: number) => keyed(`neon${c}`, () => cel({ color: c, emissive: c, emissiveIntensity: 0.9 }));
const hex = (css: string) => parseInt(css.slice(1), 16);

// ---------- texturas ----------

/** Um andar de hotel: janelas em fita (vidro, persiana) entre os frisos, às vezes uma janela redonda. */
function decoFloor(w: number, wall: string, trim: string): THREE.CanvasTexture {
  const W = w * OPX,
    H = FLOOR_H * OPX;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, W, H);
  // reboco liso, uma sombra de leve
  ctx.fillStyle = 'rgba(80,50,60,0.05)';
  for (let i = 0; i < 30; i++) ctx.fillRect(Math.random() * W, Math.random() * H, 20, 2);
  // as janelas: dois grupos dos lados e o meio (onde fica a torrinha) liso
  const mid = W / 2;
  const tower = 1.6 * OPX;
  const y = 0.7 * OPX,
    h = 1.45 * OPX;
  for (const [x0, x1] of [
    [0.35 * OPX, mid - tower / 2 - 0.35 * OPX],
    [mid + tower / 2 + 0.35 * OPX, W - 0.35 * OPX],
  ]) {
    const n = Math.max(1, Math.round((x1 - x0) / (1.3 * OPX)));
    const bay = (x1 - x0) / n;
    for (let i = 0; i < n; i++) {
      const x = x0 + bay * i + 6,
        ww = bay - 12;
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, '#3f7f9a');
      g.addColorStop(1, '#9fd2e0');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, ww, h);
      // persiana meio baixada
      if (Math.random() < 0.45) {
        ctx.fillStyle = '#f7eedb';
        const ph = h * rnd(0.2, 0.6);
        ctx.fillRect(x, y, ww, ph);
        ctx.strokeStyle = 'rgba(90,70,60,0.25)';
        ctx.lineWidth = 1;
        for (let yy = y + 5; yy < y + ph; yy += 5) {
          ctx.beginPath();
          ctx.moveTo(x, yy);
          ctx.lineTo(x + ww, yy);
          ctx.stroke();
        }
      }
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.strokeRect(x, y, ww, h);
      ctx.beginPath();
      ctx.moveTo(x + ww / 2, y);
      ctx.lineTo(x + ww / 2, y + h);
      ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x - 3, y - 3, ww + 6, h + 6);
    }
  }
  // janela redonda de navio no meio, às vezes
  if (Math.random() < 0.5) {
    ctx.fillStyle = '#7fb8cc';
    ctx.beginPath();
    ctx.arc(mid, y + h / 2, 0.38 * OPX, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = trim;
    ctx.lineWidth = 6;
    ctx.stroke();
  }
  // as três listrinhas do déco, em cima
  ctx.fillStyle = trim;
  for (let k = 0; k < 3; k++) ctx.fillRect(0, 0.2 * OPX + k * 7, W, 3);
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, 4, H);
  ctx.fillRect(W - 4, 0, 4, H);
  return tex(c, true);
}

/** Térreo: a portaria de vidro do hotel no meio e um café de um lado, com o nome em cima. */
function decoGround(w: number, wall: string, trim: string, cafe: string): THREE.CanvasTexture {
  const W = w * OPX,
    H = FLOOR_H * OPX;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, W, H);
  // rodapé de terrazzo
  ctx.fillStyle = trim;
  ctx.fillRect(0, H - 0.35 * OPX, W, 0.35 * OPX);
  // portaria com porta de vidro em arco
  const dw = 1.6 * OPX,
    dx = (W - dw) / 2,
    dy = 0.75 * OPX;
  ctx.fillStyle = '#f3e2b8';
  ctx.beginPath();
  ctx.moveTo(dx, H);
  ctx.lineTo(dx, dy + dw / 2);
  ctx.arc(dx + dw / 2, dy + dw / 2, dw / 2, Math.PI, 0);
  ctx.lineTo(dx + dw, H);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(70,120,140,0.4)';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(dx + dw / 2, dy + dw / 2);
  ctx.lineTo(dx + dw / 2, H);
  ctx.stroke();
  // vitrines dos lados (o café de um, a recepção do outro)
  for (const [x0, x1, isCafe] of [
    [0.3 * OPX, dx - 0.3 * OPX, true],
    [dx + dw + 0.3 * OPX, W - 0.3 * OPX, false],
  ] as const) {
    if (x1 - x0 < 20) continue;
    const gy = 0.9 * OPX;
    ctx.fillStyle = isCafe ? '#f6d9a0' : '#e8e0c8';
    ctx.fillRect(x0, gy, x1 - x0, H - gy - 0.35 * OPX);
    ctx.fillStyle = 'rgba(70,120,140,0.35)';
    ctx.fillRect(x0, gy, x1 - x0, H - gy - 0.35 * OPX);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.strokeRect(x0, gy, x1 - x0, H - gy - 0.35 * OPX);
    if (isCafe) {
      ctx.fillStyle = INK;
      let size = 22;
      do ctx.font = `700 ${size--}px ${FONT_BOLD}`;
      while (ctx.measureText(cafe).width > (x1 - x0) * 0.9 && size > 9);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cafe, (x0 + x1) / 2, 0.5 * OPX);
    }
  }
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, 4, H);
  ctx.fillRect(W - 4, 0, 4, H);
  return tex(c);
}

/** O nome do hotel em pé, letra embaixo de letra (na torrinha). */
function verticalName(name: string, color: string): THREE.CanvasTexture {
  const [c, ctx] = canvas(64, 64 * name.length);
  // cada letra num quadradinho; a placa estica um pouco na altura
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 64, 64 * name.length);
  ctx.fillStyle = color;
  ctx.font = `400 50px ${FONT_SIGN}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < name.length; i++) ctx.fillText(name[i], 32, 64 * i + 34);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  ctx.strokeRect(0, 0, 64, 64 * name.length);
  return tex(c);
}

/** Calçada de terrazzo rosado (o lado dos hotéis). */
export function terrazzo(): THREE.CanvasTexture {
  const S = 128;
  const [c, ctx] = canvas(S);
  ctx.fillStyle = '#f2ddd6';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = pick(['#d9a8a0', '#ffffff', '#b8d8d0', '#c9b8a8', '#f6c6d4']);
    ctx.beginPath();
    ctx.arc(Math.random() * S, Math.random() * S, rnd(0.8, 2.4), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(90,70,60,0.3)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, S, S);
  return tex(c, true);
}

// ---------- hotel ----------

/** Hotel art déco de três ou quatro andares: frisos, a torrinha com o nome em pé e os néons. */
export function hotel(side: -1 | 1): Placed {
  const w = pick([8, 9, 10, 10, 11]);
  const D = pick([8, 9]);
  const floors = pick([3, 3, 4, 4, 5]);
  const [wall, trim, neon] = pick(DECO);
  const wallHex = hex(wall),
    trimHex = hex(trim);
  const name = pick(HOTEL_NAMES);
  const h = floors * FLOOR_H;
  const g = new THREE.Group();
  const body = mesh(box(D, h, w), col(wallHex));
  body.position.y = h / 2;
  g.add(body);
  const fx = -side * (D / 2);
  const out = -side; // para a rua
  g.add(front(w, FLOOR_H, 1, pooledTex(`decoterreo${w}|${wall}`, 3, () => decoGround(w, wall, trim, pick(CAFES))), side, fx, FLOOR_H / 2));
  const up = floors - 1;
  g.add(front(w, up * FLOOR_H, up, pooledTex(`decoandar${w}|${wall}`, 2, () => decoFloor(w, wall, trim)), side, fx, FLOOR_H + (up * FLOOR_H) / 2));
  // marquise da entrada, arredondada nas pontas
  const mq = mesh(rbox(1.5, 0.22, 3.2, 0.1), col(0xffffff));
  mq.position.set(fx + out * 0.75, FLOOR_H - 0.1, 0);
  g.add(mq);
  // as "sobrancelhas": a laje fininha que sai em cima das janelas de cada andar, dos dois lados da torrinha
  const half = (w - 1.6) / 2 - 0.2;
  for (let f = 1; f < floors; f++)
    for (const s of [-1, 1]) {
      const eb = mesh(box(0.55, 0.1, half), col(0xffffff));
      eb.position.set(fx + out * 0.27, f * FLOOR_H + 2.4, s * (0.8 + 0.1 + half / 2));
      g.add(eb);
    }
  // platibanda escalonada (o "zigurate"), mais alta no meio
  const lip = mesh(box(D + 0.1, 0.6, w + 0.1), col(wallHex));
  lip.position.y = h + 0.3;
  g.add(lip);
  for (const k of [0, 1]) {
    const step = mesh(box(D * 0.5, 0.7, w * (0.55 - k * 0.2)), col(k ? trimHex : wallHex));
    step.position.set(fx + out * (D * 0.25), h + 0.6 + 0.35 + k * 0.7, 0);
    g.add(step);
  }
  // friso colorido no alto da fachada
  const band = mesh(box(0.12, 0.35, w + 0.12), col(trimHex));
  band.position.set(fx + out * 0.06, h - 0.35, 0);
  g.add(band);
  // a torrinha no meio da fachada, que passa do telhado
  const th = h + 2.2;
  const tower = mesh(box(0.9, th, 1.6), col(trimHex));
  tower.position.set(fx + out * 0.45, th / 2, 0);
  g.add(tower);
  const cap = mesh(box(1.1, 0.3, 1.9), col(0xffffff));
  cap.position.set(fx + out * 0.45, th + 0.15, 0);
  g.add(cap);
  // a placa com o nome em pé, saindo da torrinha para a calçada: de frente para quem vem pela rua
  const bw = 0.95;
  const nh = Math.min(th - FLOOR_H - 0.6, name.length * 0.75);
  const bx = fx + out * (0.9 + bw / 2);
  const by = th - 0.3 - nh / 2;
  const blade = mesh(box(bw, nh + 0.3, 0.16), col(0xffffff));
  blade.position.set(bx, by, 0);
  g.add(blade);
  const face = cached(`decoblade${nh.toFixed(2)}`, () => new THREE.PlaneGeometry(bw - 0.16, nh));
  const nameTex = texMat(pooledTex(`deconome${name}${trim}`, 1, () => verticalName(name, trim)));
  for (const s of [1, -1]) {
    const f = mesh(face, nameTex, false);
    f.position.set(bx, by, s * 0.085);
    f.rotation.y = s === 1 ? 0 : Math.PI;
    f.userData.noOutline = true;
    g.add(f);
  }
  // os néons: contorno da placa e uma linha ao longo da platibanda
  const nm = neonMat(neon);
  for (const dx of [-1, 1]) {
    const v = mesh(box(0.07, nh + 0.3, 0.2), nm, false);
    v.position.set(bx + dx * (bw / 2 + 0.03), by, 0);
    v.userData.noOutline = true;
    g.add(v);
  }
  const line = mesh(box(0.08, 0.08, w - 0.2), nm, false);
  line.position.set(fx + out * 0.08, h + 0.05, 0);
  line.userData.noOutline = true;
  g.add(line);
  // o brilho, que só aparece quando escurece (ver lights no game.ts)
  const gl = glow(neon, 8);
  gl.position.set(bx, by, 0.4);
  gl.userData.neon = true;
  g.add(gl);
  const gl2 = glow(neon, 6);
  gl2.position.set(fx + out * 0.8, h + 0.1, 0);
  gl2.userData.neon = true;
  g.add(gl2);
  const o = finish(g);
  return { obj: o, x: side * (6.2 + D / 2), len: w };
}

// ---------- calçada e praia ----------

/** Mesinha de café com guarda-sol (na calçada dos hotéis). */
export function cafeMesa(): THREE.Object3D {
  const g = new THREE.Group();
  const top = mesh(cyl(0.45, 0.45, 0.05, 14), col(0xffffff));
  top.position.y = 0.75;
  g.add(top);
  const leg = mesh(cyl(0.04, 0.04, 0.75, 6), col(0x4a4a50));
  leg.position.y = 0.375;
  g.add(leg);
  const [a, b] = pick([
    ['#5fb8b0', '#ffffff'],
    ['#e86f8f', '#ffffff'],
    ['#f2a45c', '#fff6e0'],
    ['#3f9fc4', '#ffffff'],
  ]);
  const um = mesh(cached('cafeum', () => new THREE.ConeGeometry(1.2, 0.45, 10)), texMat(stripes(a, b, 10)));
  um.position.y = 2.35;
  g.add(um);
  const pole = mesh(cyl(0.03, 0.03, 2.2, 6), col(0xffffff));
  pole.position.y = 1.2;
  g.add(pole);
  for (let i = 0; i < 2; i++) {
    const ch = mesh(rbox(0.42, 0.85, 0.42, 0.06), col(pick([0xffffff, 0x2f8f8a, 0xe86f8f])));
    ch.position.set(Math.cos(i * Math.PI) * 0.7, 0.42, Math.sin(i * Math.PI) * 0.7);
    g.add(ch);
  }
  return finish(g, OUT_THIN);
}

/** Palmeira-real: tronco reto e liso, cinza claro, com o pescoço verde e o leque no alto. */
export function palmeira(): THREE.Object3D {
  const g = new THREE.Group();
  const h = rnd(7, 9);
  const trunk = mesh(cyl(0.18, 0.28, h, 9), col(0xcfc8bc));
  trunk.position.y = h / 2;
  g.add(trunk);
  const neck = mesh(cyl(0.2, 0.18, 1.3, 9), col(0x6f9e4f));
  neck.position.y = h + 0.6;
  g.add(neck);
  const leaf = cached('royalleaf', () => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.quadraticCurveTo(1.6, 0.4, 3.2, -0.9);
    shape.quadraticCurveTo(1.6, -0.1, 0, 0);
    const geo = new THREE.ShapeGeometry(shape, 6);
    geo.rotateX(-Math.PI / 2);
    return geo;
  });
  for (let i = 0; i < 8; i++) {
    const l = mesh(leaf, leafMat(i % 2 ? 0x4f8f3f : 0x5f9e4f), false);
    l.position.y = h + 1.2;
    l.rotation.set(rnd(-0.15, 0.15), (i / 8) * Math.PI * 2 + rnd(-0.2, 0.2), -0.25 - rnd(0, 0.35));
    g.add(l);
  }
  return finish(g, OUT_THIN);
}
/** Folha vista dos dois lados (fora do material de cor chapada, que só desenha a frente). */
const leafMat = (c: number) => keyed(`folha${c}`, () => cel({ color: c, side: THREE.DoubleSide }));

/** Guarita de salva-vidas: casinha colorida em cima de pernas, com rampa e bandeira. */
export function guarita(): THREE.Object3D {
  const g = new THREE.Group();
  const [a, b, c] = pick([
    [0xf6a6c0, 0x5fb8b0, 0xf2c14e],
    [0x6fc8e8, 0xf2c14e, 0xe86f8f],
    [0xf2c14e, 0xe86f8f, 0x5fb8b0],
    [0xb89fe0, 0xffffff, 0xf2a45c],
    [0x7fdcb0, 0xf6a6c0, 0x3f9fc4],
  ]);
  for (const [x, z] of [
    [-0.8, -0.9],
    [0.8, -0.9],
    [-0.8, 0.9],
    [0.8, 0.9],
  ]) {
    const leg = mesh(cyl(0.08, 0.1, 2, 6), col(0xf3efe6));
    leg.position.set(x, 1, z);
    g.add(leg);
  }
  const deck = mesh(box(2.4, 0.15, 2.6), col(0xf3efe6));
  deck.position.y = 2.05;
  g.add(deck);
  const cab = mesh(rbox(1.8, 1.5, 2, 0.12), col(a));
  cab.position.set(0.2, 2.9, 0);
  g.add(cab);
  // faixa de outra cor e a janela que olha para o mar
  const stripe = mesh(box(1.84, 0.3, 2.04), col(b));
  stripe.position.set(0.2, 2.45, 0);
  g.add(stripe);
  const win = mesh(box(0.05, 0.55, 1.4), col(0x3d5566));
  win.position.set(1.12, 3.1, 0);
  win.userData.noOutline = true;
  g.add(win);
  // telhado inclinado
  const roof = mesh(box(2.3, 0.14, 2.4), col(c));
  roof.position.set(0.2, 3.78, 0);
  roof.rotation.z = -0.12;
  g.add(roof);
  // rampa até a areia
  const ramp = mesh(box(0.9, 0.08, 3), col(0xf3efe6));
  ramp.position.set(-0.6, 1.05, -2.4);
  ramp.rotation.x = -0.72;
  g.add(ramp);
  const mast = mesh(cyl(0.03, 0.03, 1.5, 6), col(0xf3efe6));
  mast.position.set(-0.5, 4.5, 0.8);
  g.add(mast);
  const flag = mesh(box(0.04, 0.45, 0.7), col(pick([0xd94b3b, 0xf2c14e])));
  flag.position.set(-0.5, 5, 1.15);
  g.add(flag);
  return finish(g, OUT_THIN);
}

/** O gramado entre a calçada e a areia (do lado do mar). */
export function gramado(L: number, zc: number): THREE.Object3D[] {
  const grass = mesh(new THREE.PlaneGeometry(7, L), col(0x8cc46e), false);
  grass.rotation.x = -Math.PI / 2;
  grass.position.set(6.2 + 3.5, 0.175, zc);
  // a mureta baixa de pedra que separa a areia
  const wall = mesh(new THREE.BoxGeometry(0.5, 0.5, L), col(0xe8d8b8), false);
  wall.position.set(13.2, 0.25, zc);
  return [grass, wall];
}

/** Prédios altos de vidro ao longe (os condomínios de frente para o mar), do lado dos hotéis. */
export function condos(): THREE.Object3D {
  return farBuildings({
    key: 'condos',
    n: 60,
    x: [-240, 40],
    z: [-250, -180],
    w: [8, 18],
    d: [8, 14],
    h: () => rnd(30, 85),
    colors: [0xe8eef2, 0xd8e8ec, 0xf4f0e8, 0xbcd8e4, 0xc8dce8],
  });
}

// ---------- obstáculos com cara de Miami ----------

function rodas(g: THREE.Group, xs: number, zs: number[], r: number) {
  const geo = cached(`rodam${r}`, () => {
    const c = new THREE.CylinderGeometry(r, r, 0.24, 14);
    c.rotateZ(Math.PI / 2);
    return c;
  });
  for (const x of [-xs, xs])
    for (const z of zs) {
      const w = mesh(geo, col(0x2a2a2e));
      w.position.set(x, r, z);
      g.add(w);
      const hub = mesh(cyl(r * 0.55, r * 0.55, 0.26, 10), col(0xf3efe6));
      hub.rotation.z = Math.PI / 2;
      hub.position.copy(w.position);
      hub.userData.noOutline = true;
      g.add(hub);
    }
}

/** Conversível antigo, comprido e de capota abaixada, com rabo de peixe (no lugar da kombi). */
export function conversivel(): ObstacleModel {
  const g = new THREE.Group();
  const color = pick([0xf6a6c0, 0x6fc8e8, 0x7fdcb0, 0xf2c14e, 0xffffff, 0xe86f8f]);
  const body = mesh(rbox(1.8, 0.62, 4.05, 0.2), col(color));
  body.position.y = 0.66;
  g.add(body);
  // faixa cromada ao longo da lateral
  for (const s of [-1, 1]) {
    const chrome = mesh(box(0.03, 0.06, 3.6), col(0xe8e8ec));
    chrome.position.set(s * 0.91, 0.72, 0);
    chrome.userData.noOutline = true;
    g.add(chrome);
    // o rabo de peixe
    const tail = mesh(box(0.12, 0.35, 0.9), col(color));
    tail.position.set(s * 0.8, 1.08, -1.55);
    tail.rotation.x = 0.35;
    g.add(tail);
    const hl = mesh(cyl(0.13, 0.13, 0.06, 12), keyed('headlight', () => cel({ color: 0xfff4d0, emissive: 0xffe9a0, emissiveIntensity: 0.4 })));
    hl.rotation.x = Math.PI / 2;
    hl.position.set(s * 0.6, 0.75, 2.03);
    g.add(hl);
  }
  // os bancos (capota abaixada) e o para-brisa
  const seat = mesh(box(1.5, 0.12, 2.1), col(0xf7eedb));
  seat.position.set(0, 0.99, -0.3);
  g.add(seat);
  for (const z of [0.25, -0.9]) {
    const back = mesh(rbox(1.5, 0.55, 0.22, 0.08), col(0xf7eedb));
    back.position.set(0, 1.25, z);
    g.add(back);
  }
  const top = mesh(rbox(1.5, 0.3, 0.5, 0.12), col(0xd8cfc2));
  top.position.set(0, 1.12, -1.75);
  g.add(top);
  const ws = mesh(box(1.5, 0.48, 0.04), keyed('ccglass', () => cel({ color: 0xbfe2ee, transparent: true, opacity: 0.55 })), false);
  ws.position.set(0, 1.28, 0.85);
  ws.rotation.x = -0.3;
  ws.userData.noOutline = true;
  g.add(ws);
  const wheel = mesh(cyl(0.19, 0.19, 0.04, 12), col(0x2a2a2e));
  wheel.rotation.x = 1.1;
  wheel.position.set(-0.4, 1.2, 0.55);
  g.add(wheel);
  // prancha de surfe atravessada no banco de trás, às vezes
  if (Math.random() < 0.5) {
    const board = mesh(cached('prancha', () => new THREE.SphereGeometry(1, 12, 6).scale(0.28, 0.06, 1.15)), col(pick([0xf2c14e, 0xffffff, 0x5fb8b0, 0xe86f8f])));
    board.position.set(0, 1.62, -0.9);
    board.rotation.set(0.2, 0, 0.15);
    g.add(board);
  }
  const bumper = mesh(rbox(1.84, 0.14, 0.14, 0.05), col(0xe8e8ec));
  bumper.position.set(0, 0.38, 2.06);
  g.add(bumper);
  rodas(g, 0.82, [-1.35, 1.35], 0.34);
  return { obj: finish(g, OUT_THIN), kind: 'kombi', ...DIMS.kombi };
}

/** Barraca de suco de fruta (no lugar da barraca de feira). */
export function barracaSuco(): ObstacleModel {
  const g = new THREE.Group();
  const counter = mesh(rbox(1.7, 1.0, 1.2, 0.08), col(pick([0x5fb8b0, 0xf6a6c0, 0xf2c14e])));
  counter.position.y = 0.5;
  g.add(counter);
  for (const [x, z] of [
    [-0.8, -0.55],
    [0.8, -0.55],
    [-0.8, 0.55],
    [0.8, 0.55],
  ]) {
    const p = mesh(cyl(0.035, 0.035, 1.55, 6), col(0xffffff));
    p.position.set(x, 1.0 + 1.55 / 2, z);
    g.add(p);
  }
  const tarp = mesh(box(1.95, 0.06, 1.55), texMat(stripes('#e86f8f', '#ffffff')));
  tarp.position.y = 2.58;
  g.add(tarp);
  // frutas: abacaxi, melancia e laranjas
  const pine = mesh(cached('abacaxi', () => new THREE.SphereGeometry(0.18, 8, 6).scale(1, 1.5, 1)), col(0xe0a83a));
  pine.position.set(-0.5, 1.27, 0.1);
  g.add(pine);
  const crown = mesh(cached('coroa', () => new THREE.ConeGeometry(0.12, 0.3, 6)), col(0x4f8f3f));
  crown.position.set(-0.5, 1.6, 0.1);
  g.add(crown);
  const mel = mesh(cached('melancia', () => new THREE.SphereGeometry(0.26, 10, 8).scale(1.3, 1, 1)), col(0x4f8f3f));
  mel.position.set(0.25, 1.24, -0.1);
  g.add(mel);
  for (let k = 0; k < 4; k++) {
    const o = mesh(ball(0.1, 8), col(0xf08a24));
    o.position.set(0.55 + (k % 2) * 0.18, 1.1, 0.25 - Math.floor(k / 2) * 0.2);
    g.add(o);
  }
  return { obj: finish(g, OUT_THIN), kind: 'barraca', ...DIMS.barraca };
}

const MIAMI_BANNERS: Banner[] = [
  [['WELCOME', 'to', 'MIAMI'], '#f6a6c0', '#2f3a6a'],
  [['CAFECITO', 'na', 'janelinha'], '#5fb8b0', '#ffffff'],
  [['VÔLEI', 'sábado', '9 am'], '#f2c14e', '#3a2a30'],
  [['SURF', 'aula', 'aqui'], '#3f9fc4', '#f7eedb'],
  [['BIENVENIDOS', 'a la', 'playa'], '#ffffff', '#e86f8f'],
];

// ---------- a fase ----------

const pool = {
  hotel: (s: -1 | 1) => placed(`decohotel${s}`, 12, () => hotel(s)),
  mesa: () => proto('cafemesa', 6, cafeMesa),
  palmeira: () => proto('palmeira', 6, palmeira),
  guarita: () => proto('guarita', 5, guarita),
};

const calcada = once(terrazzo);

export const miami: Theme = {
  name: 'Miami',
  walk: (s) => (s === -1 ? calcada() : sidewalk()),
  ground: (s) => (s === 1 ? 0xf3e3b8 : 0xb9a88e),
  statics: (L, zc) => [...gramado(L, zc), ...B.sea(L, zc)],
  block(s) {
    if (s === -1) {
      // os hotéis colados um no outro, com mesinhas de café na calçada
      const b = pool.hotel(-1);
      const items: Block['items'] = [{ obj: b.obj, x: b.x, dz: 0 }];
      if (Math.random() < 0.6) {
        const n = b.len >= 10 ? 2 : 1;
        for (let i = 0; i < n; i++) items.push({ obj: pool.mesa(), x: -5.3, dz: (i - (n - 1) / 2) * 3 + rnd(-0.3, 0.3) });
      }
      return { len: b.len + 0.05, items };
    }
    // do lado do mar: palmeiras no gramado, a areia com guarda-sóis e, de vez em quando, a guarita
    const items: Block['items'] = [{ obj: pool.palmeira(), x: rnd(7.5, 9), dz: rnd(-1, 1) }];
    if (Math.random() < 0.5) items.push({ obj: Math.random() < 0.5 ? pool.palmeira() : B.pooledBeach.coqueiro(), x: rnd(10.5, 12.5), dz: rnd(-2, 2) });
    if (Math.random() < 0.3) items.push({ obj: pool.guarita(), x: rnd(17, 20), dz: 0 });
    for (let i = 0; i < 2; i++) if (Math.random() < 0.5) items.push({ obj: B.pooledBeach.guardaSol(), x: rnd(14.5, 22), dz: rnd(-3, 3) });
    return { len: rnd(7, 10), items };
  },
  backdrop: () => [condos()],
  obstacles: {
    kombi: [6, conversivel],
    barraca: [4, barracaSuco],
    carrinho: [2, B.carrinhoSorvete],
    cacamba: [3, B.cadeiras],
    varal: [5, B.varalCangas],
    faixa: [5, () => P.faixa(MIAMI_BANNERS)],
  },
};
