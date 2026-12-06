// São Paulo: rua comum do centro e dos bairros (prédios de concreto, tijolinho e pastilha, padaria embaixo, banca de
// jornal na calçada, os fios) e, de vez em quando, um marco da cidade: cada um passa uma vez só por corrida (a
// fila fica no tema, no fim deste arquivo). Os obstáculos são os mesmos do bairro.
import * as THREE from 'three';
import { portaria } from './beach';
import { type Block, farBuildings, front, OPX, type Placed, placed, pooledTex, shuffle, type Theme } from './fase';
import * as P from './props';
import { kit } from './props';
import { canvas, facade, FLOOR_H, FONT_BOLD, INK, type Shop, SHOPS, sidewalk, tex } from './textures';
import { cel, col, keyed, mesh, proto, texMat } from './toon';

const { finish, cached, box, cyl, ball, OUT_THIN, rnd, pick } = kit;

// ---------- texturas ----------

const SP_WALLS = ['#c9c4ba', '#b8b4ac', '#d9cbb0', '#e8dcc4', '#a9b8bc', '#c7b8a0', '#f0ebe0', '#9fb5a8', '#d8c8c0', '#bfc8d0'];
const SP_NAMES = ['Ed. Ipiranga', 'Ed. Tietê', 'Ed. Garoa', 'Ed. Bela Vista', 'Ed. Cantareira', 'Ed. Jaraguá', 'Ed. São Bento', 'Ed. Anhangabaú', 'Ed. Piratininga', 'Ed. Consolação'];
const SP_SHOPS: Shop[] = [
  { name: 'Padaria Nova Aurora', kind: 'padaria', bg: '#8a2c2c', fg: '#f6cf5c' },
  { name: 'Panificadora Bela Vista', kind: 'padaria', bg: '#f7eedb', fg: '#2f5a8a' },
  { name: 'Pastelaria da Feira', kind: 'bar', bg: '#f2c14e', fg: '#9e3a2c', font: 'bold' },
  { name: 'Cantina Bella Nonna', kind: 'bar', bg: '#2f7a5f', fg: '#fbf1dc' },
  { name: 'Lanchonete Garoa', kind: 'bar', bg: '#c94f3d', fg: '#ffffff', font: 'bold' },
  { name: 'Drogaria Saúde', kind: 'loja', bg: '#2f6db5', fg: '#ffffff', font: 'bold' },
  { name: 'Chaveiro 24h', kind: 'loja', bg: '#f2c14e', fg: '#2e2226', font: 'bold' },
  { name: 'Sebo Página Virada', kind: 'loja', bg: '#5b3a6b', fg: '#f7eedb' },
  { name: 'Café Expresso', kind: 'bar', bg: '#3a2a22', fg: '#f6cf5c' },
  { name: 'Restaurante Prato Feito', kind: 'bar', bg: '#e0782a', fg: '#fff6e0', font: 'bold' },
  { name: 'Ótica Visão', kind: 'loja', bg: '#ffffff', fg: '#2f6db5', font: 'bold' },
  { name: 'Lavanderia Bolha', kind: 'loja', bg: '#9fd6e0', fg: '#2f6db5' },
];

type Style = 'janelas' | 'faixa' | 'tijolo';

function bricks(ctx: CanvasRenderingContext2D, W: number, H: number) {
  ctx.fillStyle = '#b5654a';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(240,225,200,0.55)';
  ctx.lineWidth = 1.5;
  for (let y = 0, r = 0; y < H; y += 7, r++) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
    for (let x = r % 2 ? 0 : 9; x < W; x += 18) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 7);
      ctx.stroke();
    }
  }
}

/** Um andar (a textura repete na altura do prédio). */
function spFloor(w: number, wall: string, style: Style): THREE.CanvasTexture {
  const W = w * OPX,
    H = FLOOR_H * OPX;
  const [c, ctx] = canvas(W, H);
  if (style === 'tijolo') bricks(ctx, W, H);
  else {
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, W, H);
    // manchas de fuligem e de chuva
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = 'rgba(60,55,50,0.07)';
      ctx.fillRect(rnd(0, W), 0, rnd(4, 16), H);
    }
  }
  const glass = (x: number, y: number, ww: number, h: number) => {
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#45566a');
    g.addColorStop(1, '#8ea6b8');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, ww, h);
  };
  if (style === 'faixa') {
    // janela corrida, com caixilho a cada 0,9
    const y = 0.7 * OPX,
      h = 1.35 * OPX;
    glass(0, y, W, h);
    ctx.strokeStyle = '#d9dde0';
    ctx.lineWidth = 4;
    for (let x = 0; x <= W; x += 0.9 * OPX) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + h);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(0, y + h * 0.4);
    ctx.lineTo(W, y + h * 0.4);
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.fillRect(0, y - 2, W, 3);
    ctx.fillRect(0, y + h - 1, W, 3);
  } else {
    const n = Math.max(2, Math.round(w / 1.8));
    const bay = W / n;
    for (let i = 0; i < n; i++) {
      const ww = bay * 0.62,
        x = bay * i + (bay - ww) / 2,
        y = 0.65 * OPX,
        h = 1.3 * OPX;
      glass(x, y, ww, h);
      // basculante
      ctx.strokeStyle = style === 'tijolo' ? '#ffffff' : '#d9dde0';
      ctx.lineWidth = 3;
      for (let k = 1; k < 4; k++) {
        ctx.beginPath();
        ctx.moveTo(x, y + (h * k) / 4);
        ctx.lineTo(x + ww, y + (h * k) / 4);
        ctx.stroke();
      }
      ctx.strokeRect(x, y, ww, h);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x - 3, y - 3, ww + 6, h + 6);
      // ar-condicionado embaixo de algumas
      if (Math.random() < 0.3) {
        ctx.fillStyle = '#eceae4';
        ctx.fillRect(x + ww - 30, y + h + 8, 28, 18);
        ctx.strokeRect(x + ww - 30, y + h + 8, 28, 18);
      }
    }
  }
  // laje
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(0, H - 6, W, 6);
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, 4, H);
  ctx.fillRect(W - 4, 0, 4, H);
  return tex(c, true);
}

/** Vidro escuro com caixilhos (o MASP). */
function glassGrid(): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 128);
  ctx.fillStyle = '#3d4a55';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = 'rgba(160,190,210,0.25)';
  ctx.fillRect(0, 0, 256, 50);
  ctx.strokeStyle = '#1f262c';
  ctx.lineWidth = 3;
  for (let x = 0; x <= 256; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 128);
    ctx.stroke();
  }
  for (let y = 0; y <= 128; y += 42) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  return tex(c);
}

/** Fachada art déco do Banespa: pilares claros e janelinhas. */
function decoTex(): THREE.CanvasTexture {
  const [c, ctx] = canvas(128, 256);
  ctx.fillStyle = '#ddd0b4';
  ctx.fillRect(0, 0, 128, 256);
  ctx.fillStyle = '#5a6470';
  for (let x = 8; x < 128; x += 16) for (let y = 6; y < 256; y += 14) ctx.fillRect(x, y, 8, 8);
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  for (let x = 2; x < 128; x += 16) ctx.fillRect(x, 0, 4, 256);
  return tex(c);
}

/** Mostrador de relógio (Estação da Luz). */
function clockFace(): THREE.CanvasTexture {
  const [c, ctx] = canvas(128);
  ctx.fillStyle = '#f7f2e4';
  ctx.beginPath();
  ctx.arc(64, 64, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.fillStyle = INK;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.fillRect(64 + Math.cos(a) * 48 - 3, 64 + Math.sin(a) * 48 - 3, 6, 6);
  }
  ctx.lineCap = 'round';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(64, 64);
  ctx.lineTo(64, 26);
  ctx.moveTo(64, 64);
  ctx.lineTo(90, 72);
  ctx.stroke();
  return tex(c);
}

/** Rosácea da catedral. */
function rose(): THREE.CanvasTexture {
  const [c, ctx] = canvas(128);
  ctx.fillStyle = '#2f4a7a';
  ctx.beginPath();
  ctx.arc(64, 64, 60, 0, Math.PI * 2);
  ctx.fill();
  const cols = ['#c94f3d', '#f2c14e', '#6aa0d8', '#6aa84f'];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.fillStyle = cols[i % 4];
    ctx.beginPath();
    ctx.arc(64 + Math.cos(a) * 36, 64 + Math.sin(a) * 36, 12, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#e8e2d6';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(64, 64, 60, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(64, 64, 18, 0, Math.PI * 2);
  ctx.stroke();
  return tex(c);
}

/** Revistas penduradas na banca. */
function magazines(): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 96);
  ctx.fillStyle = '#2a2a2e';
  ctx.fillRect(0, 0, 256, 96);
  const cols = ['#c94f3d', '#f2c14e', '#2f6db5', '#6aa84f', '#d46bb0', '#ffffff', '#e0782a'];
  for (let y = 4; y < 92; y += 30)
    for (let x = 4; x < 252; x += 21) {
      ctx.fillStyle = pick(cols);
      ctx.fillRect(x, y, 18, 26);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(x + 2, y + 4, 14, 4);
    }
  return tex(c);
}

// ---------- rua comum ----------

/** Prédio paulistano comum: térreo com comércio ou portaria e de 3 a 15 andares em cima. */
export function predioSP(side: -1 | 1): Placed {
  const w = pick([6, 7, 8, 9, 10]);
  const D = pick([8, 10, 12]);
  const floors = pick([4, 5, 6, 7, 8, 10, 12, 14, 16]);
  const style = pick<Style>(['janelas', 'janelas', 'faixa', 'tijolo']);
  const wall = style === 'tijolo' ? '#b5654a' : pick(SP_WALLS);
  const wallHex = parseInt(wall.slice(1), 16);
  const up = floors - 1;
  const h = floors * FLOOR_H;
  const g = new THREE.Group();
  const body = mesh(box(D, h, w), col(wallHex));
  body.position.y = h / 2;
  g.add(body);
  const fx = -side * (D / 2);
  const shop = Math.random() < 0.6 ? pick(Math.random() < 0.75 ? SP_SHOPS : SHOPS) : undefined;
  const groundWall = style === 'tijolo' ? '#d9cbb0' : wall;
  const ground = shop
    ? pooledTex(`sploja${w}`, 6, () => facade({ w, floors: 1, wall: groundWall, shop, door: pick(['open', 'open', 'half'] as const), brickTop: false }))
    : pooledTex(`spport${w}`, 3, () => portaria(w, groundWall, SP_NAMES));
  g.add(front(w, FLOOR_H, 1, ground, side, fx, FLOOR_H / 2));
  const apt = pooledTex(`spapt${w}|${wall}|${style}`, 2, () => spFloor(w, wall, style));
  g.add(front(w, up * FLOOR_H, up, apt, side, fx, FLOOR_H + (up * FLOOR_H) / 2));
  // marquise de concreto
  const mq = mesh(box(0.5, 0.2, w), col(0xc9c4ba));
  mq.position.set(fx - side * 0.25, FLOOR_H - 0.05, 0);
  g.add(mq);
  // sacadinhas de concreto em alguns
  if (style === 'janelas' && Math.random() < 0.3) {
    for (let f = 1; f < floors; f++) {
      const b = mesh(box(0.5, 1, w * 0.35), col(0xe8e2d6));
      b.position.set(fx - side * 0.25, f * FLOOR_H + 0.4, w * 0.25);
      g.add(b);
    }
  }
  // platibanda, casa de máquinas, caixa d'água e antena
  const lip = mesh(box(D + 0.1, 0.4, w + 0.1), col(0xd9d4cc));
  lip.position.y = h + 0.2;
  g.add(lip);
  const cm = mesh(box(3, 2.4, 3), col(0xc9c4ba));
  cm.position.set(side * rnd(0.5, 2), h + 1.2, rnd(-w / 2 + 1.6, w / 2 - 1.6));
  g.add(cm);
  if (Math.random() < 0.6) {
    const mast = mesh(cyl(0.05, 0.05, 4, 6), col(0x8a8a90));
    mast.position.set(cm.position.x, h + 4.4, cm.position.z);
    g.add(mast);
    for (let i = 0; i < 3; i++) {
      const bar = mesh(box(0.04, 0.04, 1.2 - i * 0.3), col(0x8a8a90));
      bar.position.set(cm.position.x, h + 4.6 + i * 0.6, cm.position.z);
      g.add(bar);
    }
  }
  const out = finish(g);
  return { obj: out, len: w, x: side * (6.2 + D / 2) };
}

/** Banca de jornal verde, na calçada. */
export function banca(side: -1 | 1): THREE.Object3D {
  const g = new THREE.Group();
  const body = mesh(box(1.5, 2.2, 2.8), col(0x2f6a4a));
  body.position.y = 1.1;
  g.add(body);
  const roof = mesh(box(1.9, 0.14, 3.2), col(0x2f6a4a));
  roof.position.y = 2.3;
  g.add(roof);
  // vitrine de revistas virada para a rua
  const mag = mesh(cached('bancamag', () => new THREE.PlaneGeometry(2.6, 1.1)), texMat(pooledTex('bancamag', 2, magazines)), false);
  mag.position.set(-side * 0.77, 1.35, 0);
  mag.rotation.y = -side * (Math.PI / 2);
  mag.userData.noOutline = true;
  g.add(mag);
  const sign = mesh(cached('bancasign', () => new THREE.PlaneGeometry(2.4, 0.4)), texMat(pooledTex('bancasign', 1, bancaSign)), false);
  sign.position.set(-side * 0.96, 2.05, 0);
  sign.rotation.y = -side * (Math.PI / 2);
  sign.userData.noOutline = true;
  g.add(sign);
  return finish(g, OUT_THIN);
}
function bancaSign(): THREE.CanvasTexture {
  const [c, ctx] = canvas(240, 40);
  ctx.fillStyle = '#f2c14e';
  ctx.fillRect(0, 0, 240, 40);
  ctx.fillStyle = INK;
  ctx.font = `800 28px ${FONT_BOLD}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BANCA • JORNAIS • REVISTAS', 120, 22, 228);
  return tex(c);
}

/** Prédios ao longe, cinza-azulados, no lugar dos morros. */
export function skyline(): THREE.Object3D {
  return farBuildings({
    key: 'skyline',
    n: 140,
    x: [-230, 230],
    z: [-260, -190],
    w: [6, 16],
    d: [6, 14],
    h: (x) => rnd(12, 70) * (1 - Math.abs(x) / 400),
    colors: [0x9aa6b8, 0xa8b2c2, 0x8e9aae, 0xb4bcc8, 0x9ca2ae],
  });
}

// ---------- marcos da cidade ----------

/** Viga reta de `a` até `b` (cabos da ponte). */
function beam(a: THREE.Vector3, b: THREE.Vector3, r: number, color: number): THREE.Mesh {
  const d = b.clone().sub(a);
  const m = mesh(new THREE.CylinderGeometry(r, r, d.length(), 5), col(color));
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}

/** Praça de chão claro sob o marco. */
function plaza(g: THREE.Group, w: number, len: number, color = 0xcfc8bc) {
  const p = mesh(box(w, 0.1, len), col(color), false);
  p.position.y = 0.05;
  g.add(p);
}

/** MASP: a caixa de vidro pendurada em dois pórticos vermelhos, com o vão livre embaixo. */
function masp(side: -1 | 1): Placed {
  const g = new THREE.Group();
  const L = 30,
    W = 12,
    red = 0xd42a1f;
  plaza(g, W + 4, L + 4);
  for (const x of [-W / 2 + 0.6, W / 2 - 0.6]) {
    for (const z of [-L / 2 + 0.8, L / 2 - 0.8]) {
      const p = mesh(box(1.2, 12, 1.6), col(red));
      p.position.set(x, 6, z);
      g.add(p);
    }
    const top = mesh(box(1.2, 1.8, L), col(red));
    top.position.set(x, 12.9, 0);
    g.add(top);
  }
  const glass = mesh(box(W - 1.4, 5.6, L - 3.4), texMat(pooledTex('maspglass', 1, glassGrid)));
  glass.position.y = 9;
  g.add(glass);
  // a laje de baixo e o caixão de concreto da caixa
  const under = mesh(box(W - 1.2, 0.4, L - 3), col(0x9a9890));
  under.position.y = 6;
  g.add(under);
  const roof = mesh(box(W - 1.2, 0.4, L - 3), col(0x9a9890));
  roof.position.y = 12;
  g.add(roof);
  return { obj: finish(g), len: L + 4, x: side * (6.2 + W / 2 + 2) };
}

/** Copan: a fachada em onda com os brises corridos. */
function copan(side: -1 | 1): Placed {
  const g = new THREE.Group();
  const L = 34,
    A = 2.6,
    T = 4,
    H = 36;
  const wave = (t: number, off: number) => {
    const s = new THREE.Shape();
    const N = 40;
    for (let i = 0; i <= N; i++) {
      const z = -L / 2 + (L * i) / N;
      const x = A * Math.sin((z / L) * Math.PI * 2.2) + T / 2 + off;
      if (i === 0) s.moveTo(x, z);
      else s.lineTo(x, z);
    }
    for (let i = N; i >= 0; i--) {
      const z = -L / 2 + (L * i) / N;
      s.lineTo(A * Math.sin((z / L) * Math.PI * 2.2) - T / 2 - off, z);
    }
    const geo = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    return geo;
  };
  const body = mesh(wave(H, 0), col(0x8e949c));
  g.add(body);
  const fin = wave(0.22, 0.35);
  for (let y = 3.2; y < H; y += 0.9) {
    const f = mesh(fin, col(0xf1eee6));
    f.position.y = y;
    g.add(f);
  }
  // térreo de galeria
  const base = mesh(wave(3, 0.6), col(0xc9c4ba));
  g.add(base);
  return { obj: finish(g), len: L + 2, x: side * (6.2 + T / 2 + A + 1.5) };
}

/** Banespa (Altino Arantes): a torre escalonada com a antena no alto. */
function banespa(side: -1 | 1): Placed {
  const g = new THREE.Group();
  const mat = texMat(pooledTex('deco', 1, decoTex));
  let y = 0;
  for (const [w, d, h] of [
    [12, 14, 20],
    [9, 10, 12],
    [7, 8, 9],
    [5, 6, 6],
    [3.4, 4, 4],
  ]) {
    const b = mesh(box(w, h, d), mat);
    b.position.y = y + h / 2;
    g.add(b);
    const lip = mesh(box(w + 0.3, 0.35, d + 0.3), col(0xece3cc));
    lip.position.y = y + h;
    g.add(lip);
    y += h;
  }
  const spire = mesh(cyl(0.3, 1.2, 5, 8), col(0xece3cc));
  spire.position.y = y + 2.5;
  g.add(spire);
  for (let i = 0; i < 5; i++) {
    const seg = mesh(cyl(0.1, 0.1, 1, 6), col(i % 2 ? 0xffffff : 0xd42a1f));
    seg.position.y = y + 5.5 + i;
    g.add(seg);
  }
  return { obj: finish(g), len: 18, x: side * (6.2 + 6 + 1) };
}

/** Catedral da Sé: as duas torres de ponta verde, o domo e a rosácea virada para quem chega. */
function se(side: -1 | 1): Placed {
  const g = new THREE.Group();
  const W = 14,
    L = 26,
    stone = 0xb9b2a6,
    green = 0x5f9e8a;
  plaza(g, W + 6, L + 10, 0xd8d0c2);
  const nave = mesh(box(W - 4, 13, L), col(stone));
  nave.position.set(0, 6.5, -2);
  g.add(nave);
  const roof = mesh(cached('seroof', () => new THREE.CylinderGeometry(0.01, (W - 4) / 2 / Math.cos(Math.PI / 4), 4, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 1)), col(0x7a7f86));
  roof.scale.set(1, 1, L / (W - 4));
  roof.position.set(0, 15, -2);
  g.add(roof);
  // domo sobre o cruzeiro
  const drum = mesh(cyl(4, 4, 4, 16), col(stone));
  drum.position.set(0, 15, -6);
  g.add(drum);
  const dome = mesh(cached('sedome', () => new THREE.SphereGeometry(4.2, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2)), col(green));
  dome.position.set(0, 17, -6);
  g.add(dome);
  const lantern = mesh(cyl(0.6, 0.8, 2.4, 8), col(green));
  lantern.position.set(0, 22.2, -6);
  g.add(lantern);
  // torres na frente (lado +z, de frente para quem vem)
  const fz = L / 2 - 2 + 1.5;
  for (const x of [-W / 2 + 2.2, W / 2 - 2.2]) {
    const t = mesh(box(4.4, 26, 4.4), col(stone));
    t.position.set(x, 13, fz);
    g.add(t);
    const spire = mesh(cached('sespire', () => new THREE.ConeGeometry(2.6, 11, 8)), col(green));
    spire.position.set(x, 26 + 5.5, fz);
    g.add(spire);
    for (const dx of [-1.6, 1.6]) {
      const pin = mesh(cached('sepin', () => new THREE.ConeGeometry(0.4, 2.6, 6)), col(stone));
      pin.position.set(x + dx, 27.3, fz + 1.6);
      g.add(pin);
    }
  }
  // empena da fachada e a rosácea
  const gable = mesh(box(W - 4.2, 4, 0.6), col(stone));
  gable.position.set(0, 14, fz + 1);
  g.add(gable);
  const r = mesh(cached('serose', () => new THREE.CircleGeometry(2.4, 24)), texMat(pooledTex('serose', 1, rose)), false);
  r.position.set(0, 9.5, fz + 0.75);
  r.userData.noOutline = true;
  g.add(r);
  const door = mesh(box(2.6, 4.4, 0.3), col(0x5a3a2a));
  door.position.set(0, 2.2, fz + 0.6);
  g.add(door);
  return { obj: finish(g), len: L + 10, x: side * (6.2 + W / 2 + 3) };
}

/** Ponte estaiada: o mastro em X sobre o rio, com os cabos em leque. */
function estaiada(side: -1 | 1): Placed {
  const g = new THREE.Group();
  const L = 50,
    white = 0xf3efe6;
  const river = mesh(new THREE.PlaneGeometry(18, L), col(0x5a8a8a), false);
  river.rotation.x = -Math.PI / 2;
  river.position.y = 0.08;
  g.add(river);
  // mastro em X (no plano x-y, de frente para quem vem pela rua)
  for (const s of [-1, 1]) g.add(beam(new THREE.Vector3(-s * 5, 0, 0), new THREE.Vector3(s * 4, 44, 0), 0.7, white));
  const deck = mesh(box(4, 0.8, L), col(0xd9d4cc));
  deck.position.y = 7;
  g.add(deck);
  for (const z of [-L / 2 + 2, L / 2 - 2]) {
    const p = mesh(cyl(0.6, 0.6, 7, 8), col(0xc9c4ba));
    p.position.set(0, 3.5, z);
    g.add(p);
  }
  // cabos: do alto do mastro até o tabuleiro, para os dois lados
  for (let i = 0; i < 9; i++) {
    const yTop = 26 + i * 2;
    // cada leque sai de uma perna do X (acima do cruzamento as pernas se abrem)
    for (const dz of [-1, 1]) {
      const xTop = dz * (-5 + (9 * yTop) / 44);
      const zDeck = dz * (5 + i * 2.3);
      g.add(beam(new THREE.Vector3(xTop, yTop, 0), new THREE.Vector3(0, 7.4, zDeck), 0.05, 0xe8e4dc));
    }
  }
  return { obj: finish(g), len: L, x: side * 22 };
}

/** Estação da Luz: tijolinho com frisos claros e a torre do relógio. */
function luz(side: -1 | 1): Placed {
  const g = new THREE.Group();
  const L = 32,
    D = 10,
    brick = 0xb5543c,
    cream = 0xf0e2c4;
  const body = mesh(box(D, 10, L), col(brick));
  body.position.y = 5;
  g.add(body);
  for (const y of [3.2, 6.6, 10]) {
    const f = mesh(box(D + 0.2, 0.35, L + 0.2), col(cream));
    f.position.y = y;
    g.add(f);
  }
  // arcos das janelas na frente (para a rua)
  const fx = -side * (D / 2 + 0.05);
  for (let z = -L / 2 + 2; z <= L / 2 - 2; z += 2.6) {
    const win = mesh(box(0.12, 2.2, 1.3), col(0x3d4a55));
    win.position.set(fx, 5, z);
    g.add(win);
    const lintel = mesh(box(0.2, 0.4, 1.7), col(cream));
    lintel.position.set(fx, 6.25, z);
    g.add(lintel);
  }
  const roof = mesh(box(D - 1, 1.6, L - 1), col(0x4f6a5a));
  roof.position.y = 10.8;
  g.add(roof);
  // torre do relógio na ponta de quem chega
  const tz = L / 2 - 2.5;
  const tower = mesh(box(4.4, 30, 4.4), col(brick));
  tower.position.set(-side * 1.5, 15, tz);
  g.add(tower);
  const band = mesh(box(4.8, 0.5, 4.8), col(cream));
  band.position.set(-side * 1.5, 25, tz);
  g.add(band);
  const cap = mesh(cached('luzcap', () => new THREE.ConeGeometry(3.4, 5, 4).rotateY(Math.PI / 4)), col(0x4f6a5a));
  cap.position.set(-side * 1.5, 32.5, tz);
  g.add(cap);
  const face = cached('luzclock', () => new THREE.CircleGeometry(1.6, 24));
  const cm = texMat(pooledTex('luzclock', 1, clockFace));
  const f1 = mesh(face, cm, false);
  f1.position.set(-side * 1.5 - side * 2.22, 27.6, tz);
  f1.rotation.y = -side * (Math.PI / 2);
  f1.userData.noOutline = true;
  g.add(f1);
  const f2 = mesh(face, cm, false);
  f2.position.set(-side * 1.5, 27.6, tz + 2.22);
  f2.userData.noOutline = true;
  g.add(f2);
  return { obj: finish(g), len: L + 2, x: side * (6.2 + D / 2 + 1) };
}

/** Obelisco do Ibirapuera numa praça gramada. */
function obelisco(side: -1 | 1): Placed {
  const g = new THREE.Group();
  plaza(g, 22, 24, 0x7fb07a);
  const base = mesh(box(7, 1.2, 7), col(0xd9d4cc));
  base.position.y = 0.6;
  g.add(base);
  const shaft = mesh(cached('obshaft', () => new THREE.CylinderGeometry(1.2, 2.4, 36, 4, 1).rotateY(Math.PI / 4)), col(0xece6d8));
  shaft.position.y = 1.2 + 18;
  g.add(shaft);
  const tip = mesh(cached('obtip', () => new THREE.ConeGeometry(1.7, 3, 4).rotateY(Math.PI / 4)), col(0xece6d8));
  tip.position.y = 1.2 + 36 + 1.5;
  g.add(tip);
  for (const [x, z] of [
    [-7, -8],
    [7, 8],
    [-8, 7],
    [8, -7],
  ]) {
    const t = mesh(ball(1.8, 8), col(0x4f8f3f));
    t.position.set(x, 3.4, z);
    g.add(t);
    const tr = mesh(cyl(0.18, 0.22, 2, 6), col(0x7a5a3c));
    tr.position.set(x, 1, z);
    g.add(tr);
  }
  return { obj: finish(g), len: 26, x: side * (6.2 + 11 + 1) };
}

/** Poste suzuran da Liberdade: haste vermelha com três luminárias brancas. */
function suzuran(): THREE.Group {
  const g = new THREE.Group();
  const red = 0xc8312a;
  const post = mesh(cyl(0.09, 0.12, 4.6, 8), col(red));
  post.position.y = 2.3;
  g.add(post);
  const top = mesh(cyl(0.05, 0.05, 1.1, 6), col(red));
  top.position.y = 4.9;
  g.add(top);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const arm = mesh(box(0.7, 0.06, 0.06), col(red));
    arm.position.set(Math.cos(a) * 0.35, 4.7, Math.sin(a) * 0.35);
    arm.rotation.y = -a;
    g.add(arm);
    const lamp = mesh(cached('suzlamp', () => new THREE.SphereGeometry(0.26, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.75)), keyed('suzlampmat', () => cel({ color: 0xfff6e0, emissive: 0xffe2a0, emissiveIntensity: 0.35 })));
    lamp.position.set(Math.cos(a) * 0.7, 4.45, Math.sin(a) * 0.7);
    lamp.rotation.x = Math.PI;
    g.add(lamp);
  }
  const cap = mesh(cached('suzcap', () => new THREE.ConeGeometry(0.22, 0.4, 8)), col(red));
  cap.position.y = 5.6;
  g.add(cap);
  return g;
}

/**
 * Liberdade: o viaduto da Galvão Bueno com o portal vermelho atravessando a rua, bem acima dos fios, e os postes
 * suzuran no guarda-corpo. Dos lados não tem prédio colado: lá embaixo passa a avenida, e a cidade fica longe.
 */
function liberdade(): Placed {
  const g = new THREE.Group();
  const L = 44,
    red = 0xc8312a,
    X = 5.6;
  // a avenida lá embaixo, dos dois lados do viaduto
  for (const s of [-1, 1]) {
    const road = mesh(new THREE.PlaneGeometry(22, L + 6), col(0x5a5660), false);
    road.rotation.x = -Math.PI / 2;
    road.position.set(s * 18, 0.19, 0);
    g.add(road);
    for (const lx of [-4, 4])
      for (let z = -L / 2; z < L / 2; z += 6) {
        const d = mesh(new THREE.PlaneGeometry(0.25, 2.4), col(0xf3efe6), false);
        d.rotation.x = -Math.PI / 2;
        d.position.set(s * 18 + lx, 0.2, z);
        g.add(d);
      }
    // a lateral do viaduto e o guarda-corpo
    const side = mesh(box(0.6, 1.2, L), col(0xc9c4ba));
    side.position.set(s * 6.5, 0.6, 0);
    g.add(side);
    const wall = mesh(box(0.3, 1.1, L), col(0xd9d4cc));
    wall.position.set(s * 6.35, 1.75, 0);
    g.add(wall);
    const rail = mesh(box(0.14, 0.14, L), col(red));
    rail.position.set(s * 6.35, 2.35, 0);
    g.add(rail);
    for (let z = -L / 2 + 4; z <= L / 2 - 4; z += 6) {
      const l = suzuran();
      l.position.set(s * 5.6, 0, z);
      g.add(l);
    }
  }
  // o portal (torii) no meio
  for (const x of [-X, X]) {
    const p = mesh(cyl(0.42, 0.48, 11.4, 12), col(red));
    p.position.set(x, 5.7, 0);
    g.add(p);
    const foot = mesh(cyl(0.6, 0.6, 0.6, 12), col(0x2e2226));
    foot.position.set(x, 0.3, 0);
    g.add(foot);
  }
  const nuki = mesh(box(2 * X + 1.6, 0.55, 0.5), col(red));
  nuki.position.y = 9.6;
  g.add(nuki);
  const kasagi = mesh(box(2 * X + 3, 0.7, 0.9), col(red));
  kasagi.position.y = 11.2;
  g.add(kasagi);
  const cap = mesh(box(2 * X + 3.6, 0.35, 1.1), col(0x2e2226));
  cap.position.y = 11.7;
  g.add(cap);
  const tie = mesh(box(0.6, 1.2, 0.4), col(red));
  tie.position.y = 10.4;
  g.add(tie);
  return { obj: finish(g), len: L, x: 0 };
}

export const LANDMARKS: Record<string, (side: -1 | 1) => Placed> = { masp, copan, banespa, se, estaiada, luz, obelisco, liberdade };
/** Marcos que atravessam a rua (x = 0): o lado que o chama continua com os prédios comuns atrás. */
export const STREET_WIDE = new Set(['liberdade']);

// ---------- a fase ----------

const pool = {
  predio: (s: -1 | 1) => placed(`sppredio${s}`, 16, () => predioSP(s)),
  banca: (s: -1 | 1) => proto(`banca${s}`, 1, () => banca(s)),
  landmark: (id: string, s: -1 | 1) =>
    placed(`marco-${id}${s}`, 1, () => {
      const b = LANDMARKS[id](s);
      b.obj.userData.landmark = id;
      return b;
    }),
};

/** Os marcos que ainda vão passar nesta corrida, e quanto falta de rua até o próximo. */
let landmarks: string[] = [];
let untilLandmark = 0;
let clear: { from: number; to: number } | null = null;

export const sp: Theme = {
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
    const wide = STREET_WIDE.has(landmarks[0]);
    // o marco largo começa onde o lado mais adiantado está, para não pegar prédio já posto do outro lado (se este
    // lado está muito atrás, como no começo da fase, segue com prédios até chegar perto)
    if (landmarks.length && untilLandmark <= 0 && !(wide && z0 - front > 12)) {
      if (wide && z0 > front + 0.01) return { len: z0 - front, items: [] };
      const id = landmarks.shift()!;
      const m = pool.landmark(id, s);
      untilLandmark = rnd(160, 280);
      const items: Block['items'] = [{ obj: m.obj, x: m.x, dz: 0 }];
      if (wide) {
        clear = { from: z0, to: z0 - m.len };
        // a cidade ao longe, dos dois lados do viaduto
        for (const side of [-1, 1] as const)
          for (let z = -m.len / 2; z < m.len / 2 - 6; ) {
            const b = pool.predio(side);
            items.push({ obj: b.obj, x: side * rnd(30, 36), dz: z + b.len / 2 });
            z += b.len + rnd(2, 6);
          }
      }
      return { len: m.len, items };
    }
    const b = pool.predio(s);
    const gap = Math.random() < 0.25 ? rnd(0.3, 1.5) : 0.05;
    const items: Block['items'] = [{ obj: b.obj, x: b.x, dz: gap / 2 }];
    const r = Math.random();
    if (r < 0.3) {
      // árvore menor e perto do meio-fio, para a copa não entrar na marquise
      const t = P.pooled.tree();
      t.scale.setScalar(0.85);
      items.push({ obj: t, x: s * 4.3, dz: rnd(-1, 1) });
    } else if (r < 0.38) items.push({ obj: pool.banca(s), x: s * 5.2, dz: 0 });
    else if (r < 0.46) items.push({ obj: P.pooled.orelhao(s), x: s * 5.6, dz: 0 });
    else if (r < 0.56) items.push({ obj: P.pooled.bin(), x: s * 4.1, dz: 0 });
    untilLandmark -= (b.len + gap) / 2;
    return { len: b.len + gap, items };
  },
  poles: true,
  backdrop: () => [skyline()],
  reset(shown) {
    landmarks = shuffle(Object.keys(LANDMARKS).filter((id) => !shown.includes(id)));
    untilLandmark = rnd(40, 90);
    if (!shown.length) clear = null;
  },
};
