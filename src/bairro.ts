// Fase do bairro: sobrados coloridos com comércio embaixo (bar, mercadinho, padaria), muro com propaganda, árvore,
// orelhão, mesa de bar na calçada, fiação e bandeirinhas. Os objetos ficam em src/props.ts (as outras fases usam).
import { type Block, rnd, type Theme } from './fase';
import * as P from './props';
import { sidewalk } from './textures';

export const bairro: Theme = {
  name: 'Bairro',
  walk: () => sidewalk(),
  ground: () => 0xb9a88e,
  block(s) {
    const b = Math.random() < 0.12 ? P.pooled.wallLot(s) : P.pooled.building(s);
    const items: Block['items'] = [{ obj: b.obj, x: s * 9.2, dz: 0 }];
    const shop = b.obj.userData.shop as string | null;
    if (shop === 'bar' && Math.random() < 0.85) {
      const n = b.len > 4 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const t = P.pooled.barTable();
        t.rotation.y = rnd(0, 1);
        items.push({ obj: t, x: s * 5.3, dz: (i - (n - 1) / 2) * 1.9 });
      }
    } else if (Math.random() < 0.25) items.push({ obj: P.pooled.tree(), x: s * 4.5, dz: rnd(-1, 1) });
    else if (Math.random() < 0.1) items.push({ obj: P.pooled.orelhao(s), x: s * 5.6, dz: 0 });
    else if (Math.random() < 0.15) items.push({ obj: P.pooled.bin(), x: s * 4.1, dz: 0 });
    return { len: b.len + (Math.random() < 0.15 ? rnd(0.3, 1.2) : 0.05), items };
  },
  poles: true,
  flags: true,
  hills: [
    [-60, -215, 34, 0x8fbf9a],
    [10, -235, 44, 0x9cc7a2],
    [75, -210, 30, 0x86b894],
    [-120, -240, 40, 0xa3ccaa],
  ],
};
