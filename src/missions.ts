// Missões do dia (três por dia, as mesmas para todo mundo, sorteadas pela data) e a sequência de dias seguidos
// no desafio do dia. Conta igual no servidor (que dá os peixinhos de prêmio para quem tem conta) e no navegador
// (que mostra o andamento de quem joga sem conta).
import { makeRng, seedOf } from './rules';
import type { RunStats } from './sim';

type Stat = 'fish' | 'best' | 'under' | 'over' | 'buses' | 'saved' | 'runs' | 'desafio' | 'powers';

interface Def {
  stat: Stat;
  targets: number[];
  reward: number;
  text: (n: number) => string;
}

const DEFS: Def[] = [
  { stat: 'fish', targets: [60, 100, 150], reward: 30, text: (n) => `Pegue ${n} peixinhos` },
  { stat: 'best', targets: [400, 700, 1000], reward: 40, text: (n) => `Voe ${n} m numa corrida só` },
  { stat: 'under', targets: [6, 10, 15], reward: 30, text: (n) => `Passe por baixo de ${n} varais ou faixas` },
  { stat: 'over', targets: [12, 20, 30], reward: 30, text: (n) => `Passe por cima de ${n} obstáculos` },
  { stat: 'buses', targets: [5, 8, 12], reward: 30, text: (n) => `Deixe ${n} ônibus para trás` },
  { stat: 'saved', targets: [1, 2], reward: 40, text: (n) => (n === 1 ? 'Seja salvo pelo capacete' : `Seja salvo pelo capacete ${n} vezes`) },
  { stat: 'powers', targets: [2, 3], reward: 30, text: (n) => `Pegue ${n} lata${n > 1 ? 's' : ''} ou capacete${n > 1 ? 's' : ''}` },
  { stat: 'runs', targets: [3, 5], reward: 20, text: (n) => `Faça ${n} corridas` },
  { stat: 'desafio', targets: [1], reward: 25, text: () => 'Jogue o desafio do dia' },
];

export interface Mission {
  id: string;
  text: string;
  stat: Stat;
  target: number;
  reward: number;
}

/** As três missões do dia (AAAA-MM-DD). */
export function dailyMissions(day: string): Mission[] {
  const rand = makeRng(seedOf(`gatobu:missoes:${day}`));
  const pool = DEFS.slice();
  const out: Mission[] = [];
  for (let i = 0; i < 3; i++) {
    const def = pool.splice(Math.floor(rand() * pool.length), 1)[0];
    const target = def.targets[Math.floor(rand() * def.targets.length)];
    out.push({ id: `${def.stat}-${target}`, text: def.text(target), stat: def.stat, target, reward: def.reward });
  }
  return out;
}

export interface MissionProgress {
  day: string;
  /** Andamento de cada missão (pelo id). */
  values: Record<string, number>;
  /** Já cumpridas (o prêmio sai uma vez só). */
  done: string[];
}

export interface MissionView extends Mission {
  value: number;
  done: boolean;
}

export function viewMissions(day: string, p: MissionProgress | null): MissionView[] {
  const cur = p && p.day === day ? p : null;
  return dailyMissions(day).map((m) => ({ ...m, value: Math.min(m.target, cur?.values[m.id] ?? 0), done: !!cur?.done.includes(m.id) }));
}

/** Soma uma corrida no andamento do dia. Devolve o andamento novo e as missões que acabaram de ser cumpridas. */
export function applyRun(prev: MissionProgress | null, day: string, stats: RunStats, mode: 'livre' | 'desafio'): { progress: MissionProgress; completed: Mission[] } {
  const p: MissionProgress = prev && prev.day === day ? { day, values: { ...prev.values }, done: [...prev.done] } : { day, values: {}, done: [] };
  const gain: Record<Stat, number> = {
    fish: stats.fish,
    best: stats.distance,
    under: stats.under,
    over: stats.over,
    buses: stats.buses,
    saved: stats.saved,
    powers: stats.powers,
    runs: 1,
    desafio: mode === 'desafio' ? 1 : 0,
  };
  const completed: Mission[] = [];
  for (const m of dailyMissions(day)) {
    const before = p.values[m.id] ?? 0;
    p.values[m.id] = m.stat === 'best' ? Math.max(before, gain.best) : before + gain[m.stat];
    if (!p.done.includes(m.id) && p.values[m.id] >= m.target) {
      p.done.push(m.id);
      completed.push(m);
    }
  }
  return { progress: p, completed };
}

// ---------- dias seguidos ----------

export interface Streak {
  /** Último dia em que jogou o desafio. */
  day: string;
  count: number;
}

export function dayBefore(day: string): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

/** Jogou o desafio de `day`: mesmo dia não muda, dia seguinte soma, pulou um dia recomeça. */
export function nextStreak(prev: Streak | null, day: string): Streak {
  if (prev?.day === day) return prev;
  if (prev && prev.day === dayBefore(day)) return { day, count: prev.count + 1 };
  return { day, count: 1 };
}

/** Quantos dias seguidos valem hoje (se parou antes de ontem, a sequência já era). */
export function currentStreak(s: Streak | null, today: string): number {
  if (!s) return 0;
  return s.day === today || s.day === dayBefore(today) ? s.count : 0;
}
