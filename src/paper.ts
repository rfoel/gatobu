// Papel de aquarela por cima da tela inteira. Fica fora de textures.ts (que puxa o three.js) para o menu
// aparecer antes de o 3D terminar de carregar.

/** Papel de aquarela para cobrir a tela inteira (aplicado em "multiply" por cima de tudo). */
export function paperDataURL(): string {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, S, S);
  // manchas repetidas nas bordas para a textura emendar sem costura
  for (let i = 0; i < 30; i++) {
    const x = Math.random() * S,
      y = Math.random() * S,
      r = 60 + Math.random() * 140;
    for (const dx of [-S, 0, S])
      for (const dy of [-S, 0, S]) {
        const g = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        g.addColorStop(0, 'rgba(120,90,60,0.035)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x + dx - r, y + dy - r, 2 * r, 2 * r);
      }
  }
  const n = Math.floor(S * S * 0.5 * 0.02);
  for (let i = 0; i < n; i++) {
    const v = Math.random() < 0.5 ? 0 : 255;
    ctx.fillStyle = `rgba(${v},${v},${v},${(0.07 * Math.random()).toFixed(3)})`;
    ctx.fillRect(Math.random() * S, Math.random() * S, 1.5, 1.5);
  }
  return c.toDataURL();
}
