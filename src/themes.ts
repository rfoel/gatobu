// As fases do jogo, na ordem das abas do menu. A chave é o id (vai no localStorage e no analytics: não mude a de uma
// fase que já existe). Para fazer uma fase nova, veja o começo de src/fase.ts.
import { bairro } from './bairro';
import { praia } from './beach';
import { type Theme } from './fase';
import { miami } from './miami';
import { sp } from './saopaulo';

export const THEMES = { bairro, praia, sp, miami } satisfies Record<string, Theme>;

export type ThemeId = keyof typeof THEMES;
export type { Theme };

export const THEME_IDS = Object.keys(THEMES) as ThemeId[];
export const isThemeId = (id: unknown): id is ThemeId => typeof id === 'string' && Object.hasOwn(THEMES, id);
