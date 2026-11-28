// Texturas desenhadas em canvas: asfalto, calçada, fachadas (porta de aço, letreiro, janela com grade, laje de
// tijolinho), toldos, faixas e o papel de aquarela que cobre a tela.
import * as THREE from 'three';

export const INK = '#3a2a30';
export const FONT_SIGN = '"Young Serif", Georgia, serif';
export const FONT_BOLD = '"Barlow Condensed", "Arial Narrow", sans-serif';

function canvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  return [c, c.getContext('2d')!];
}

function tex(c: HTMLCanvasElement, wrap = false): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)];

function grain(ctx: CanvasRenderingContext2D, w: number, h: number, density: number, alpha: number) {
  const n = Math.floor(w * h * density * 0.02);
  for (let i = 0; i < n; i++) {
    const v = Math.random() < 0.5 ? 0 : 255;
    ctx.fillStyle = `rgba(${v},${v},${v},${(alpha * Math.random()).toFixed(3)})`;
    ctx.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
  }
}

function blotch(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
}

function shadeCss(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (sh: number) => Math.max(0, Math.min(255, Math.round(((n >> sh) & 255) * k)));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

/** Texto centralizado que encolhe até caber na largura. */
function fitText(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, maxW: number, size: number, font: string) {
  // `font` pode vir com o peso na frente ("800 Barlow…"): no canvas o peso tem de vir antes do tamanho
  const m = font.match(/^(\d{3})\s+(.*)$/);
  const [weight, family] = m ? [m[1], m[2]] : ['400', font];
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (ctx.measureText(text).width > maxW && s > 8) {
    s -= 1;
    ctx.font = `${weight} ${s}px ${family}`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy);
}

/** Papel de aquarela para cobrir a tela inteira (aplicado em "multiply" por cima de tudo). */
export function paperDataURL(): string {
  const S = 512;
  const [c, ctx] = canvas(S);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, S, S);
  // manchas repetidas nas bordas para a textura emendar sem costura
  for (let i = 0; i < 30; i++) {
    const x = Math.random() * S,
      y = Math.random() * S,
      r = 60 + Math.random() * 140;
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) blotch(ctx, x + dx, y + dy, r, 'rgba(120,90,60,0.035)');
  }
  grain(ctx, S, S, 0.5, 0.07);
  return c.toDataURL();
}

// ---------- rua ----------

/** Asfalto de 3 faixas: 6,4 de largura por 8 de comprimento (repete no comprimento). */
export function asphalt(): THREE.CanvasTexture {
  const PX = 40;
  const [c, ctx] = canvas(6.4 * PX, 8 * PX);
  ctx.fillStyle = '#6a6670';
  ctx.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 14; i++) blotch(ctx, rnd(0, c.width), rnd(0, c.height), rnd(20, 60), 'rgba(40,30,50,0.10)');
  // remendo de asfalto
  ctx.fillStyle = 'rgba(50,46,56,0.35)';
  ctx.fillRect(rnd(40, 160), rnd(20, 200), rnd(40, 70), rnd(30, 60));
  grain(ctx, c.width, c.height, 1.2, 0.18);
  // faixas brancas: tracejadas entre as faixas, contínuas nas beiradas
  ctx.fillStyle = '#f3efe4';
  for (const x of [-1, 1]) {
    const px = (x + 3.2) * PX - 3;
    for (let y = 0; y < c.height; y += 4 * PX) ctx.fillRect(px, y + PX * 0.5, 6, 2 * PX);
  }
  ctx.fillStyle = '#f2c14e';
  ctx.fillRect(0.12 * PX, 0, 5, c.height);
  ctx.fillRect(c.width - 0.12 * PX - 5, 0, 5, c.height);
  return tex(c, true);
}

/** Calçada de cimento em placas, 2 × 2 (repete). */
export function sidewalk(): THREE.CanvasTexture {
  const S = 128;
  const [c, ctx] = canvas(S);
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 2; j++) {
      const v = Math.round(rnd(212, 226));
      ctx.fillStyle = `rgb(${v},${v - 6},${v - 16})`;
      ctx.fillRect(i * 64, j * 64, 64, 64);
    }
  grain(ctx, S, S, 1, 0.12);
  ctx.strokeStyle = 'rgba(90,70,60,0.45)';
  ctx.lineWidth = 2;
  for (let k = 0; k <= 2; k++) {
    ctx.beginPath();
    ctx.moveTo(k * 64, 0);
    ctx.lineTo(k * 64, S);
    ctx.moveTo(0, k * 64);
    ctx.lineTo(S, k * 64);
    ctx.stroke();
  }
  // rachadura
  ctx.strokeStyle = 'rgba(90,70,60,0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(70, 80);
  ctx.lineTo(84, 92);
  ctx.lineTo(80, 108);
  ctx.stroke();
  return tex(c, true);
}

// ---------- fachadas ----------

export type ShopKind = 'bar' | 'mercado' | 'padaria' | 'loja';
export interface Shop {
  name: string;
  kind: ShopKind;
  bg: string;
  fg: string;
  font?: 'sign' | 'bold';
}

export const SHOPS: Shop[] = [
  { name: 'Bar do Zé', kind: 'bar', bg: '#c94f3d', fg: '#fbf1dc' },
  { name: 'Boteco Amarelinho', kind: 'bar', bg: '#f2c14e', fg: '#3a2a30' },
  { name: 'Bar e Lanches Estrela', kind: 'bar', bg: '#2f7a5f', fg: '#f7eedb' },
  { name: 'Mercadinho São Jorge', kind: 'mercado', bg: '#2f6db5', fg: '#ffffff', font: 'bold' },
  { name: 'Mercearia Dois Irmãos', kind: 'mercado', bg: '#e9d7b8', fg: '#9e3a2c', font: 'bold' },
  { name: 'Padaria Pão Nosso', kind: 'padaria', bg: '#8a5a3c', fg: '#f6cf5c' },
  { name: 'Panificadora Trigo Bom', kind: 'padaria', bg: '#f7eedb', fg: '#8a5a3c' },
  { name: 'Açougue Boi Bom', kind: 'loja', bg: '#9e3a2c', fg: '#ffffff', font: 'bold' },
  { name: 'Salão da Neide', kind: 'loja', bg: '#d46bb0', fg: '#ffffff' },
  { name: 'Bazar R$ 1,99', kind: 'loja', bg: '#f2c14e', fg: '#c94f3d', font: 'bold' },
  { name: 'Pastelaria Bom Sabor', kind: 'bar', bg: '#e0782a', fg: '#fff6e0' },
  { name: 'Papelaria & Xerox', kind: 'loja', bg: '#3f7fb5', fg: '#f6cf5c', font: 'bold' },
  { name: 'Borracharia do Tião', kind: 'loja', bg: '#2e2226', fg: '#f2c14e', font: 'bold' },
  { name: 'Quitanda da Dona Rosa', kind: 'mercado', bg: '#6aa84f', fg: '#ffffff' },
  { name: 'Adega 24h', kind: 'bar', bg: '#5b3a6b', fg: '#f6cf5c', font: 'bold' },
  { name: 'Sorveteria Pinguim', kind: 'loja', bg: '#9fd6e0', fg: '#2f6db5' },
];

export const WALLS = ['#f4b6a6', '#f6d98a', '#a8d5c2', '#b9cbe8', '#f0e2c4', '#e8a87c', '#c9e0a0', '#f1c6d8', '#ffffff', '#d7c4e8', '#f7cf9b'];

export interface FacadeSpec {
  /** Largura (unidades do mundo). */
  w: number;
  floors: number;
  wall: string;
  shop?: Shop;
  /** Porta de aço: aberta, meio fechada ou fechada. */
  door: 'open' | 'half' | 'closed';
  /** Último andar sem reboco (tijolinho à mostra). */
  brickTop: boolean;
}

const PX = 56;
export const FLOOR_H = 3;

function bricks(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = '#c8b9a6';
  ctx.fillRect(x, y, w, h);
  const bw = 26,
    bh = 12;
  for (let r = 0; r * bh < h; r++)
    for (let k = -1; k * bw < w; k++) {
      const bx = x + k * bw + (r % 2 ? bw / 2 : 0);
      ctx.fillStyle = pick(['#c0603e', '#b85a3a', '#cc6b45', '#b0533a']);
      ctx.fillRect(Math.max(x, bx + 1), y + r * bh + 1, Math.min(bw - 2, x + w - bx - 1), Math.min(bh - 2, y + h - (y + r * bh) - 1));
    }
}

function windowAt(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, style: number) {
  // moldura
  ctx.fillStyle = '#f7f3ea';
  ctx.fillRect(x - 5, y - 5, w + 10, h + 10);
  ctx.fillStyle = '#7fa9c0';
  ctx.fillRect(x, y, w, h);
  // reflexo
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.moveTo(x + w * 0.15, y + h);
  ctx.lineTo(x + w * 0.45, y);
  ctx.lineTo(x + w * 0.6, y);
  ctx.lineTo(x + w * 0.3, y + h);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;
  if (style === 0) {
    // grade
    for (let gx = x + 9; gx < x + w; gx += 10) {
      ctx.beginPath();
      ctx.moveTo(gx, y);
      ctx.lineTo(gx, y + h);
      ctx.stroke();
    }
  } else if (style === 1) {
    // basculante
    for (let gy = y + h / 4; gy < y + h; gy += h / 4) {
      ctx.beginPath();
      ctx.moveTo(x, gy);
      ctx.lineTo(x + w, gy);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w / 2, y + h);
    ctx.stroke();
  } else {
    // veneziana de madeira meio aberta
    ctx.fillStyle = pick(['#5f8f5a', '#8a5a3c', '#2f6db5']);
    ctx.fillRect(x, y, w * 0.45, h);
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    for (let gy = y + 6; gy < y + h; gy += 7) {
      ctx.beginPath();
      ctx.moveTo(x, gy);
      ctx.lineTo(x + w * 0.45, gy);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.strokeRect(x - 5, y - 5, w + 10, h + 10);
  // ar-condicionado ou vaso de planta embaixo
  const r = Math.random();
  if (r < 0.2) {
    ctx.fillStyle = '#eceae4';
    ctx.fillRect(x + w - 34, y + h + 8, 30, 20);
    ctx.strokeRect(x + w - 34, y + h + 8, 30, 20);
  } else if (r < 0.45) {
    ctx.fillStyle = '#c0603e';
    ctx.fillRect(x + 4, y + h + 6, w - 8, 10);
    ctx.strokeRect(x + 4, y + h + 6, w - 8, 10);
    for (let px = x + 10; px < x + w - 6; px += 12) blotch(ctx, px, y + h + 4, 9, 'rgba(90,150,70,0.9)');
  }
}

function shopFront(ctx: CanvasRenderingContext2D, W: number, bottom: number, spec: FacadeSpec) {
  const shop = spec.shop!;
  const x0 = 0.35 * PX,
    x1 = W - 0.35 * PX;
  const top = bottom - 2.25 * PX;
  // interior
  ctx.fillStyle = '#3b2e2a';
  ctx.fillRect(x0, top, x1 - x0, bottom - top);
  // prateleiras com produtos coloridos
  const colors =
    shop.kind === 'bar' ? ['#7a4a22', '#3f7f3f', '#e8e0cf', '#c94f3d'] : shop.kind === 'padaria' ? ['#e0a860', '#f6cf5c', '#c98a4a'] : ['#e94f3d', '#2f6db5', '#f2c14e', '#6aa84f', '#ffffff'];
  for (let sy = top + 0.35 * PX; sy < bottom - 0.9 * PX; sy += 0.42 * PX) {
    ctx.fillStyle = '#8a5a3c';
    ctx.fillRect(x0 + 6, sy + 0.25 * PX, x1 - x0 - 12, 4);
    for (let sx = x0 + 10; sx < x1 - 12; sx += 9) {
      ctx.fillStyle = pick(colors);
      ctx.fillRect(sx, sy + 0.25 * PX - rnd(8, 16), 6, 16);
    }
  }
  // balcão
  ctx.fillStyle = shop.kind === 'bar' ? '#e9d7b8' : '#d9d4cc';
  ctx.fillRect(x0 + (x1 - x0) * 0.1, bottom - 0.8 * PX, (x1 - x0) * 0.8, 0.8 * PX);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(x0 + (x1 - x0) * 0.1, bottom - 0.8 * PX, (x1 - x0) * 0.8, 0.8 * PX);
  // porta de aço de enrolar
  const closed = spec.door === 'closed' ? 1 : spec.door === 'half' ? 0.45 : 0.08;
  const doorBottom = top + (bottom - top) * closed;
  ctx.fillStyle = '#b4b8bb';
  ctx.fillRect(x0, top, x1 - x0, doorBottom - top);
  ctx.strokeStyle = 'rgba(60,60,70,0.45)';
  ctx.lineWidth = 1.5;
  for (let y = top + 5; y < doorBottom; y += 6) {
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
  }
  if (spec.door === 'closed') {
    // pichação inofensiva: coraçãozinho e um nome
    ctx.fillStyle = 'rgba(201,79,61,0.75)';
    ctx.font = `28px ${FONT_BOLD}`;
    ctx.textAlign = 'center';
    ctx.fillText(pick(['♥', 'ALUGA-SE', 'FECHADO', '☺']), (x0 + x1) / 2, top + (bottom - top) * 0.55);
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.strokeRect(x0, top, x1 - x0, bottom - top);
  // letreiro
  const sy0 = bottom - 2.95 * PX,
    sh = 0.58 * PX;
  ctx.fillStyle = shop.bg;
  ctx.fillRect(0.18 * PX, sy0, W - 0.36 * PX, sh);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.strokeRect(0.18 * PX, sy0, W - 0.36 * PX, sh);
  ctx.fillStyle = shop.fg;
  const font = shop.font === 'bold' ? `800 ${FONT_BOLD}` : FONT_SIGN;
  fitText(ctx, shop.font === 'bold' ? shop.name.toUpperCase() : shop.name, W / 2, sy0 + sh / 2 + 1, W - 0.7 * PX, 26, font);
}

function houseFront(ctx: CanvasRenderingContext2D, W: number, bottom: number) {
  // portão de ferro
  const gw = Math.min(1.8 * PX, W * 0.45);
  const gx = 0.3 * PX;
  const gt = bottom - 1.9 * PX;
  const gc = pick(['#2f6db5', '#2f7a5f', '#c94f3d', '#3a2a30', '#e8e4dc']);
  ctx.fillStyle = 'rgba(40,30,30,0.55)';
  ctx.fillRect(gx, gt, gw, bottom - gt);
  ctx.strokeStyle = gc;
  ctx.lineWidth = 4;
  for (let x = gx + 6; x < gx + gw; x += 11) {
    ctx.beginPath();
    ctx.moveTo(x, gt);
    ctx.lineTo(x, bottom);
    ctx.stroke();
  }
  ctx.fillStyle = gc;
  ctx.fillRect(gx, gt, gw, 8);
  ctx.fillRect(gx, gt + (bottom - gt) * 0.5, gw, 6);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.strokeRect(gx, gt, gw, bottom - gt);
  // número da casa
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(gx + gw + 10, gt - 4, 34, 22);
  ctx.strokeRect(gx + gw + 10, gt - 4, 34, 22);
  ctx.fillStyle = INK;
  ctx.font = `700 16px ${FONT_BOLD}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(Math.floor(rnd(12, 990))), gx + gw + 27, gt + 7);
  // janela
  const ww = Math.min(1.2 * PX, W - gw - 1.2 * PX);
  if (ww > 30) windowAt(ctx, W - ww - 0.45 * PX, bottom - 1.9 * PX, ww, 0.95 * PX, 0);
}

/** Fachada de um sobrado: térreo com comércio (ou portão de casa) e andares com janelas. */
export function facade(spec: FacadeSpec): THREE.CanvasTexture {
  const W = spec.w * PX,
    H = spec.floors * FLOOR_H * PX;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = spec.wall;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 6; i++) blotch(ctx, rnd(0, W), rnd(0, H), rnd(20, 70), 'rgba(90,60,40,0.07)');
  // escorrido de chuva embaixo da laje
  ctx.fillStyle = 'rgba(80,60,50,0.08)';
  for (let i = 0; i < 5; i++) ctx.fillRect(rnd(0, W), 0, rnd(4, 14), rnd(20, 90));
  grain(ctx, W, H, 0.6, 0.08);
  if (spec.brickTop && spec.floors > 1) bricks(ctx, 0, 0, W, FLOOR_H * PX);
  for (let f = 0; f < spec.floors; f++) {
    const bottom = H - f * FLOOR_H * PX;
    if (f === 0) {
      // rodapé
      ctx.fillStyle = shadeCss(spec.wall.startsWith('#') ? spec.wall : '#cccccc', 0.78);
      ctx.fillRect(0, bottom - 0.3 * PX, W, 0.3 * PX);
      if (spec.shop) shopFront(ctx, W, bottom, spec);
      else houseFront(ctx, W, bottom);
    } else if (!(spec.brickTop && f === spec.floors - 1)) {
      const n = Math.max(1, Math.floor(spec.w / 2.3));
      const style = Math.floor(Math.random() * 3);
      const ww = 1.15 * PX,
        wh = 1.05 * PX;
      for (let i = 0; i < n; i++) {
        const cx = (W / n) * (i + 0.5);
        windowAt(ctx, cx - ww / 2, bottom - 2.2 * PX, ww, wh, style);
      }
      // faixa entre andares
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(0, bottom - 6, W, 6);
    } else {
      // laje: janela sem acabamento
      ctx.fillStyle = '#4a3a36';
      const ww = 1.0 * PX;
      ctx.fillRect(W / 2 - ww / 2, bottom - 2.1 * PX, ww, 0.9 * PX);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.strokeRect(W / 2 - ww / 2, bottom - 2.1 * PX, ww, 0.9 * PX);
    }
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  ctx.strokeRect(0, 0, W, H);
  return tex(c);
}

/** Muro pintado com anúncio (como os de "disk entulho" e "aluga-se"). */
export function wallAd(w: number, h: number): THREE.CanvasTexture {
  return pool(`ad${w}x${h}`, 5, () => drawWallAd(w, h));
}
function drawWallAd(w: number, h: number): THREE.CanvasTexture {
  const [c, ctx] = canvas(w * PX, h * PX);
  const bg = pick(['#f7eedb', '#ffffff', '#f6d98a', '#a8d5c2']);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 5; i++) blotch(ctx, rnd(0, c.width), rnd(0, c.height), rnd(20, 60), 'rgba(90,60,40,0.08)');
  grain(ctx, c.width, c.height, 0.6, 0.08);
  const ad = pick([
    ['DISK GÁS', 'entrega rápida'],
    ['ALUGA-SE', 'tratar no bar'],
    ['AULAS DE', 'VIOLÃO'],
    ['FRETES E', 'MUDANÇAS'],
    ['CONSERTO DE', 'GELADEIRA'],
    ['VENDE-SE', 'açaí na tigela'],
    ['PROIBIDO', 'jogar lixo'],
  ]);
  ctx.fillStyle = pick(['#c94f3d', '#2f6db5', '#2f7a5f', '#3a2a30']);
  fitText(ctx, ad[0], c.width / 2, c.height * 0.38, c.width * 0.85, 46, `800 ${FONT_BOLD}`);
  ctx.fillStyle = INK;
  fitText(ctx, ad[1], c.width / 2, c.height * 0.68, c.width * 0.8, 30, FONT_SIGN);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  ctx.strokeRect(0, 0, c.width, c.height);
  return tex(c);
}

const memo = new Map<string, THREE.CanvasTexture>();
function once(key: string, make: () => THREE.CanvasTexture): THREE.CanvasTexture {
  let t = memo.get(key);
  if (!t) memo.set(key, (t = make()));
  return t;
}
const pools = new Map<string, THREE.CanvasTexture[]>();
/** Até `n` variações sorteadas, depois reaproveita. */
function pool(key: string, n: number, make: () => THREE.CanvasTexture): THREE.CanvasTexture {
  let p = pools.get(key);
  if (!p) pools.set(key, (p = []));
  if (p.length < n) {
    const t = make();
    p.push(t);
    return t;
  }
  return pick(p);
}

/** Toldo listrado. */
export function stripes(a: string, b: string, n = 8, vertical = true): THREE.CanvasTexture {
  return once(`stripes${a}${b}${n}${vertical}`, () => drawStripes(a, b, n, vertical));
}
function drawStripes(a: string, b: string, n: number, vertical: boolean): THREE.CanvasTexture {
  const [c, ctx] = canvas(128, 64);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = i % 2 ? b : a;
    if (vertical) ctx.fillRect((i * 128) / n, 0, 128 / n + 1, 64);
    else ctx.fillRect(0, (i * 64) / n, 128, 64 / n + 1);
  }
  grain(ctx, 128, 64, 0.8, 0.1);
  return tex(c);
}

/** Faixa de pano com recado escrito à mão. */
export function banner(lines: string[], bg: string, fg: string): THREE.CanvasTexture {
  return once(`banner${lines.join('|')}`, () => drawBanner(lines, bg, fg));
}
function drawBanner(lines: string[], bg: string, fg: string): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 360);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 360);
  for (let i = 0; i < 6; i++) blotch(ctx, rnd(0, 256), rnd(0, 360), rnd(20, 60), 'rgba(90,60,40,0.08)');
  grain(ctx, 256, 360, 0.6, 0.1);
  ctx.fillStyle = fg;
  const step = 300 / lines.length;
  lines.forEach((l, i) => fitText(ctx, l, 128, 40 + step * (i + 0.5), 220, i === 0 ? 52 : 40, i === 0 ? `800 ${FONT_BOLD}` : FONT_SIGN));
  ctx.strokeStyle = INK;
  ctx.lineWidth = 8;
  ctx.strokeRect(0, 0, 256, 360);
  return tex(c);
}

/** Lençol estampado do varal. */
export function sheet(): THREE.CanvasTexture {
  return pool('sheet', 8, drawSheet);
}
function drawSheet(): THREE.CanvasTexture {
  const [c, ctx] = canvas(128, 256);
  const bg = pick(['#f7eedb', '#b9cbe8', '#f1c6d8', '#f6d98a', '#ffffff', '#a8d5c2']);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 128, 256);
  const fg = pick(['#c94f3d', '#2f6db5', '#2f7a5f', '#e0782a', '#d46bb0']);
  const kind = Math.floor(Math.random() * 3);
  ctx.fillStyle = fg;
  if (kind === 0) for (let y = 0; y < 256; y += 32) ctx.fillRect(0, y, 128, 12);
  else if (kind === 1)
    for (let y = 16; y < 256; y += 32)
      for (let x = 16 + ((y / 32) % 2) * 16; x < 128; x += 32) {
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.fill();
      }
  else
    for (let y = 0; y < 256; y += 32)
      for (let x = (y / 32) % 2 ? 0 : 32; x < 128; x += 64) ctx.fillRect(x, y, 32, 32);
  grain(ctx, 128, 256, 0.6, 0.1);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  ctx.strokeRect(0, 0, 128, 256);
  return tex(c);
}

/** Letreiro de destino do ônibus. */
export function busSign(text: string): THREE.CanvasTexture {
  return once(`bus${text}`, () => drawBusSign(text));
}
function drawBusSign(text: string): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 48);
  ctx.fillStyle = '#1f1a1c';
  ctx.fillRect(0, 0, 256, 48);
  ctx.fillStyle = '#ffb347';
  fitText(ctx, text, 128, 26, 236, 34, `800 ${FONT_BOLD}`);
  return tex(c);
}

/** Rótulo da lata de sardinha. */
export function canLabel(): THREE.CanvasTexture {
  return once('can', drawCanLabel);
}
function drawCanLabel(): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 64);
  ctx.fillStyle = '#c94f3d';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#f2c14e';
  ctx.fillRect(0, 6, 256, 6);
  ctx.fillRect(0, 52, 256, 6);
  ctx.fillStyle = '#fbf1dc';
  fitText(ctx, 'SARDINHA', 128, 33, 230, 30, `800 ${FONT_BOLD}`);
  return tex(c);
}
