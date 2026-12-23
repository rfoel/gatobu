// Imagem do cupom do fim da corrida, para mandar no WhatsApp ou nos stories (1080 × 1350, retrato).

export interface ShareCard {
  distance: number;
  fish: number;
  best: number;
  /** "desafio do dia 29/11" ou "cupom não fiscal". */
  sub: string;
  stamp: string;
  record: boolean;
}

const W = 1080,
  H = 1350;
const INK = '#2b2a2e';

/** Desenha o cupom e devolve o PNG (ou null se o navegador não deixar). */
export async function cardImage(c: ShareCard): Promise<Blob | null> {
  await Promise.all(['700 40px "Space Mono"', '80px "Luckiest Guy"'].map((f) => document.fonts.load(f).catch(() => null)));
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  // céu
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#6fb9e0');
  sky.addColorStop(0.55, '#a9d8ec');
  sky.addColorStop(1, '#dcecec');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // papel do cupom com a borda serrilhada embaixo
  const x0 = 150,
    x1 = W - 150,
    y0 = 150,
    y1 = 1120;
  ctx.save();
  ctx.shadowColor = 'rgba(30,26,28,0.28)';
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = '#fbf8ef';
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y0);
  ctx.lineTo(x1, y1);
  for (let x = x1, up = true; x > x0; x -= 18, up = !up) ctx.lineTo(x - 18, up ? y1 + 18 : y1);
  ctx.lineTo(x0, y0);
  ctx.fill();
  ctx.restore();

  const mono = (size: number) => `700 ${size}px "Space Mono", ui-monospace, monospace`;
  const center = (text: string, y: number, font: string, color = INK, alpha = 1) => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.fillText(text, W / 2, y);
    ctx.globalAlpha = 1;
  };
  const row = (left: string, right: string, y: number, size = 40) => {
    ctx.fillStyle = INK;
    ctx.font = mono(size);
    ctx.textAlign = 'left';
    ctx.fillText(left, x0 + 60, y);
    ctx.textAlign = 'right';
    ctx.fillText(right, x1 - 60, y);
  };
  const dashes = (y: number) => center('-'.repeat(30), y, mono(34), INK, 0.35);

  center('MERCADINHO DO URUBU', y0 + 100, mono(44));
  center(c.sub.toUpperCase(), y0 + 150, mono(28), INK, 0.6);
  center('Gatobu', y0 + 290, '120px "Luckiest Guy", sans-serif');
  dashes(y0 + 360);
  row('METROS VOADOS', `${c.distance.toLocaleString('pt-BR')} M`, y0 + 440);
  row('PEIXINHOS', c.fish.toLocaleString('pt-BR'), y0 + 510);
  dashes(y0 + 580);
  row('RECORDE', `${c.best.toLocaleString('pt-BR')} M`, y0 + 660, 50);
  if (c.record) center('RECORDE NOVO', y0 + 730, mono(36));
  // código de barras
  ctx.fillStyle = INK;
  let bx = x0 + 90;
  for (let i = 0; bx < x1 - 90; i++) {
    const w = [4, 8, 2, 6, 4, 2][i % 6];
    if (i % 2 === 0) ctx.fillRect(bx, y0 + 790, w, 90);
    bx += w + 4;
  }
  center('consegue mais? play.rfoel.dev/gatobu', y0 + 940, mono(34), INK, 0.7);
  // carimbo
  ctx.save();
  ctx.translate(x1 - 170, y0 + 210);
  ctx.rotate(-0.21);
  ctx.globalAlpha = 0.85;
  ctx.strokeStyle = ctx.fillStyle = '#c8322a';
  ctx.lineWidth = 8;
  ctx.font = '64px Bungee, "Luckiest Guy", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(c.stamp.toUpperCase()).width + 50;
  ctx.strokeRect(-w / 2, -50, w, 100);
  ctx.fillText(c.stamp.toUpperCase(), 0, 6);
  ctx.restore();
  return new Promise((r) => cv.toBlob((b) => r(b), 'image/png'));
}
