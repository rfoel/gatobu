// O cofre: o que é de quem joga (peixinhos, enfeites, capacete, missões e dias seguidos), guardado só neste
// navegador (localStorage). Não há conta nem servidor. Contas puras, sem DOM: src/main.ts lê e grava.
import { applyRun, type Mission, type MissionProgress, nextStreak, type Streak } from './missions';
import type { RunStats } from './sim';
import { cleanLook, HELMET, itemById, type Look, owns } from './shop';

export interface Cofre {
  /** Peixinhos para gastar (os pegos nas corridas mais os prêmios das missões, menos as compras). */
  wallet: number;
  owned: string[];
  look: Look;
  /** Capacetes guardados para a próxima corrida. */
  helmets: number;
  missions: MissionProgress | null;
  streak: Streak | null;
}

export type BuyError = 'not-enough-fish' | 'already-owned' | 'not-owned' | 'item-unknown' | 'helmet-full';

export const BUY_ERRORS: Record<BuyError, string> = {
  'not-enough-fish': 'Faltam peixinhos para esse.',
  'already-owned': 'Esse já é seu.',
  'not-owned': 'Esse ainda não é seu.',
  'item-unknown': 'Esse item não existe mais.',
  'helmet-full': 'Você já tem um capacete para a próxima corrida.',
};

const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** O cofre guardado, com o que estiver faltando ou estragado no padrão. */
export function openCofre(saved: unknown): Cofre {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Partial<Cofre>;
  const owned = Array.isArray(s.owned) ? s.owned.filter((id) => typeof id === 'string' && !!itemById(id)) : [];
  const m = s.missions;
  const k = s.streak;
  return {
    wallet: count(s.wallet),
    owned,
    look: cleanLook(s.look, owned),
    helmets: Math.min(HELMET.max, count(s.helmets)),
    missions: m && typeof m.day === 'string' && m.values && Array.isArray(m.done) ? m : null,
    streak: k && typeof k.day === 'string' ? { day: k.day, count: count(k.count) } : null,
  };
}

/** Fim de corrida: soma os peixinhos, anda as missões de hoje (com o prêmio) e os dias seguidos no desafio. */
export function finishRun(c: Cofre, stats: RunStats, mode: 'livre' | 'desafio', today: string, runDay: string): { cofre: Cofre; completed: Mission[] } {
  const { progress, completed } = applyRun(c.missions, today, stats, mode);
  const prize = completed.reduce((sum, m) => sum + m.reward, 0);
  return {
    cofre: { ...c, wallet: c.wallet + stats.fish + prize, missions: progress, streak: mode === 'desafio' ? nextStreak(c.streak, runDay) : c.streak },
    completed,
  };
}

/** Compra e já veste (o capacete fica guardado para a próxima corrida). */
export function buy(c: Cofre, id: string): Cofre | BuyError {
  if (id === HELMET.id) {
    if (c.helmets >= HELMET.max) return 'helmet-full';
    if (c.wallet < HELMET.price) return 'not-enough-fish';
    return { ...c, wallet: c.wallet - HELMET.price, helmets: c.helmets + 1 };
  }
  const item = itemById(id);
  if (!item) return 'item-unknown';
  if (owns(c.owned, id)) return 'already-owned';
  if (c.wallet < item.price) return 'not-enough-fish';
  return { ...c, wallet: c.wallet - item.price, owned: [...c.owned, id], look: { ...c.look, [item.slot]: id } };
}

export function equip(c: Cofre, id: string): Cofre | BuyError {
  const item = itemById(id);
  if (!item) return 'item-unknown';
  if (!owns(c.owned, id)) return 'not-owned';
  return { ...c, look: { ...c.look, [item.slot]: id } };
}
