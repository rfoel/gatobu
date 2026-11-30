// A lojinha: enfeites do gato e do urubu comprados com peixinhos. O catálogo fica aqui porque o servidor
// (server/app.ts) confere preço e posse com ele, e o jogo (src/rider.ts) desenha com as cores daqui.

export type Slot = 'gato' | 'lenco' | 'oculos' | 'chapeu' | 'urubu';

export interface Item {
  id: string;
  slot: Slot;
  name: string;
  /** Preço em peixinhos (0 = já vem com a conta). */
  price: number;
  /** Cor principal (lenço, lente dos óculos, chapéu), o pelo do gato ou as penas do urubu. */
  color: number;
  /** Pelagem: as listras (rajado) e a barriga, o focinho e as patas. */
  shade?: number;
  light?: number;
  /** Penas de metal (o urubu de ouro): brilho e reflexo em vez da cor chapada. */
  metal?: boolean;
}

export const SLOTS: { slot: Slot; name: string }[] = [
  { slot: 'gato', name: 'Gato' },
  { slot: 'lenco', name: 'Lenço' },
  { slot: 'oculos', name: 'Óculos' },
  { slot: 'chapeu', name: 'Chapéu' },
  { slot: 'urubu', name: 'Urubu' },
];

export const ITEMS: Item[] = [
  { id: 'gato-caramelo', slot: 'gato', name: 'Caramelo', price: 0, color: 0xe8994a, shade: 0xc0702e, light: 0xf8e6c6 },
  { id: 'gato-creme', slot: 'gato', name: 'Creme', price: 120, color: 0xf0d09a, shade: 0xd8a868, light: 0xfbf2e2 },
  { id: 'gato-cinza', slot: 'gato', name: 'Cinza rajado', price: 150, color: 0x9a989e, shade: 0x5e5a62, light: 0xeeeae4 },
  { id: 'gato-frajola', slot: 'gato', name: 'Frajola', price: 200, color: 0x37323a, shade: 0x26222a, light: 0xf7f4ec },
  { id: 'gato-branco', slot: 'gato', name: 'Branco', price: 200, color: 0xf4f0e8, shade: 0xe2d9cc, light: 0xffffff },
  { id: 'gato-pretinho', slot: 'gato', name: 'Pretinho', price: 250, color: 0x2e2a30, shade: 0x221e24, light: 0x5a5258 },
  // o mais caro da lojinha: gato de ouro, metal como o urubu dourado
  { id: 'gato-dourado', slot: 'gato', name: 'Dourado', price: 1200, color: 0xe6ad24, shade: 0xb07a12, light: 0xf8d866, metal: true },

  { id: 'lenco-vermelho', slot: 'lenco', name: 'Vermelho', price: 0, color: 0xd94b3b },
  { id: 'lenco-azul', slot: 'lenco', name: 'Azul', price: 40, color: 0x2f6db5 },
  { id: 'lenco-verde', slot: 'lenco', name: 'Verde', price: 40, color: 0x2f9a5f },
  { id: 'lenco-amarelo', slot: 'lenco', name: 'Amarelo', price: 40, color: 0xf2c14e },
  { id: 'lenco-roxo', slot: 'lenco', name: 'Roxo', price: 80, color: 0x8e3b9b },
  { id: 'lenco-branco', slot: 'lenco', name: 'Branco', price: 80, color: 0xf7f4ec },

  { id: 'oculos-azul', slot: 'oculos', name: 'Lente azul', price: 0, color: 0x9fd6e0 },
  { id: 'oculos-verde', slot: 'oculos', name: 'Lente verde', price: 60, color: 0x9fe0a8 },
  { id: 'oculos-rosa', slot: 'oculos', name: 'Lente rosa', price: 60, color: 0xf2a6c4 },
  { id: 'oculos-dourado', slot: 'oculos', name: 'Espelhado', price: 150, color: 0xf2c14e },

  { id: 'chapeu-nenhum', slot: 'chapeu', name: 'Sem chapéu', price: 0, color: 0 },
  { id: 'chapeu-bone', slot: 'chapeu', name: 'Boné', price: 120, color: 0x2f6db5 },
  { id: 'chapeu-palha', slot: 'chapeu', name: 'Chapéu de palha', price: 180, color: 0xe2c17a },
  { id: 'chapeu-coroa', slot: 'chapeu', name: 'Coroa', price: 500, color: 0xf2c14e },

  { id: 'urubu-preto', slot: 'urubu', name: 'Preto', price: 0, color: 0x34303a },
  { id: 'urubu-marrom', slot: 'urubu', name: 'Marrom', price: 250, color: 0x5a4030 },
  { id: 'urubu-azulado', slot: 'urubu', name: 'Azulado', price: 250, color: 0x34405a },
  { id: 'urubu-dourado', slot: 'urubu', name: 'Dourado', price: 800, color: 0xe3a91f, shade: 0x8c5a0a, light: 0xf6cf52, metal: true },
];

/**
 * O capacete da lojinha: não é enfeite, é gasto. Compra um (só um por vez) e a próxima corrida já começa com ele,
 * que aguenta uma batida. O servidor desconta quando a corrida abre.
 */
export const HELMET = { id: 'capacete', name: 'Capacete', price: 150, max: 1 } as const;

export type Look = Record<Slot, string>;

export const DEFAULT_LOOK: Look = { gato: 'gato-caramelo', lenco: 'lenco-vermelho', oculos: 'oculos-azul', chapeu: 'chapeu-nenhum', urubu: 'urubu-preto' };

export const itemById = (id: string): Item | undefined => ITEMS.find((i) => i.id === id);

/** Os de graça já são de todo mundo. */
export const owns = (owned: readonly string[], id: string) => itemById(id)?.price === 0 || owned.includes(id);

/** Visual válido: cada parte com um item daquela parte que a pessoa tem; o resto, o padrão. */
export function cleanLook(look: unknown, owned: readonly string[] = []): Look {
  const out = { ...DEFAULT_LOOK };
  if (look && typeof look === 'object')
    for (const { slot } of SLOTS) {
      const id = (look as Record<string, unknown>)[slot];
      const it = typeof id === 'string' ? itemById(id) : undefined;
      if (it && it.slot === slot && owns(owned, id as string)) out[slot] = id as string;
    }
  return out;
}

/** O item de um pedaço do visual (o padrão, se o id não existir). */
export const lookItem = (look: Look, slot: Slot): Item => itemById(look[slot]) ?? itemById(DEFAULT_LOOK[slot])!;
/** Cor de um pedaço do visual. */
export const lookColor = (look: Look, slot: Slot) => lookItem(look, slot).color;
