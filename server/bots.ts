// Bots do ranking: jogadores de mentira que aparecem no Hoje, no Geral e no Desafio para o ranking não ficar vazio.
// Não ficam na tabela: o que cada um "jogou" sai de uma conta com semente (o nome e o dia), então é sempre o mesmo
// em toda Lambda e não custa nada. Cada bot tem um nível, um jeito (quantos dias joga, se faz o desafio) e um
// horário preferido; as corridas do dia vão "acontecendo" ao longo do dia, e o ranking muda com a hora.
// Nada aqui mexe na corrida (src/sim.ts): é só o ranking. Os nomes ficam reservados (ninguém pode escolher).
import { dayKey, makeRng, type Rng, seedOf } from '../src/rules';

export interface BotRun {
  /** Hora em que a corrida termina (ms). */
  at: number;
  distance: number;
  fish: number;
  desafio: boolean;
}

interface Bot {
  name: string;
  /** Distância típica de uma corrida boa (m). */
  skill: number;
  /** Chance de jogar num dia. */
  active: number;
  /** Chance de, jogando, fazer o desafio do dia. */
  desafio: number;
  /** Hora preferida (horário de Brasília). */
  hour: number;
}

/** Primeiro dia dos bots (o lançamento): o Geral deles conta daqui. */
export const BOT_EPOCH = '2026-11-28';

// nome, distância típica, chance de jogar no dia, chance de fazer o desafio, hora preferida
const LIST: [string, number, number, number, number][] = [
  ['neide.souza', 410, 0.8, 0.9, 9],
  ['jake.r', 740, 0.7, 0.6, 21],
  ['gabriel2009', 580, 0.85, 0.7, 20],
  ['cida.ferreira', 350, 0.6, 0.8, 15],
  ['thiagorj', 470, 0.5, 0.4, 18],
  ['joaovitor_07', 900, 0.55, 0.7, 22],
  ['bia.lima', 530, 0.75, 0.8, 12],
  ['emily_w', 390, 0.5, 0.3, 7],
  ['lucia.m', 320, 0.65, 0.9, 10],
  ['jujuh', 640, 0.8, 0.6, 19],
  ['vini77', 1050, 0.45, 0.8, 23],
  ['ghost_br', 560, 0.6, 0.5, 13],
  ['leozinho_', 450, 0.55, 0.4, 16],
  ['nandaoliveira', 700, 0.7, 0.7, 11],
  ['noob_master', 300, 0.9, 0.3, 17],
  ['carolcosta', 600, 0.5, 0.6, 8],
  ['mike_93', 820, 0.6, 0.9, 20],
  ['sunnyday', 370, 0.45, 0.5, 22],
  ['nightowl', 490, 0.65, 0.6, 14],
  ['mel_rocha', 620, 0.75, 0.8, 21],
  ['xXshadowXx', 1250, 0.35, 0.9, 0],
  ['regina.c', 420, 0.6, 0.7, 6],
  ['dudu123', 340, 0.7, 0.4, 15],
  ['ryan.k', 540, 0.5, 0.5, 23],
  ['nina.araujo', 480, 0.7, 0.8, 7],
];

export const BOTS: readonly Bot[] = LIST.map(([name, skill, active, desafio, hour]) => ({ name, skill, active, desafio, hour }));

const NAMES = new Set(BOTS.map((b) => b.name.toLowerCase()));
export const isBotName = (name: string) => NAMES.has(name.toLowerCase());

const HOUR = 3_600_000;
/** Meia-noite de Brasília do dia (sem horário de verão desde 2019). */
const dayStart = (day: string) => Date.parse(`${day}T00:00:00-03:00`);
const nextDay = (day: string) => dayKey(dayStart(day) + 30 * HOUR);
const daysBetween = (a: string, b: string) => Math.round((dayStart(b) - dayStart(a)) / (24 * HOUR));

/** Uma corrida: quase sempre perto do nível, às vezes bem abaixo (bateu cedo), raramente acima. */
function runDistance(bot: Bot, day: string, rand: Rng) {
  // vai melhorando com os dias (até 15% a mais), como quem joga todo dia
  const practice = 1 + Math.min(0.15, Math.max(0, daysBetween(BOT_EPOCH, day)) * 0.003);
  const u = rand();
  const f = 0.15 + 1.25 * u * u * (1.5 - 0.5 * u); // 0,15 a 1,4, mais perto do meio
  // nenhum bot passa de 2 km: o topo do ranking fica para quem joga de verdade
  return Math.min(1990, Math.max(74, Math.round(bot.skill * practice * f)));
}

const cache = new Map<string, BotRun[]>();

/** As corridas do bot no dia inteiro (sempre as mesmas para o mesmo nome e dia). */
export function botDay(bot: Bot, day: string): BotRun[] {
  const key = `${bot.name}|${day}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const rand = makeRng(seedOf(`gatobu:bot:${bot.name}:${day}`));
  const runs: BotRun[] = [];
  if (day >= BOT_EPOCH && rand() < bot.active) {
    const n = 1 + Math.floor(rand() * 6);
    const challenge = rand() < bot.desafio;
    const start = dayStart(day);
    for (let i = 0; i < n; i++) {
      // em volta da hora preferida, ±4 h, dentro do dia
      const h = Math.min(23.95, Math.max(0.05, bot.hour + (rand() + rand() - 1) * 4));
      const distance = runDistance(bot, day, rand);
      const fish = Math.round(distance * (0.05 + 0.04 * rand()));
      // quem faz o desafio faz uma ou duas vezes; o resto é corrida livre
      runs.push({ at: start + h * HOUR, distance, fish, desafio: challenge && i < 2 });
    }
    runs.sort((a, b) => a.at - b.at);
  }
  if (cache.size > 20_000) cache.clear();
  cache.set(key, runs);
  return runs;
}

/** Melhor corrida (maior distância, peixinhos desempatam) entre as que já terminaram. */
function bestOf(runs: BotRun[], now: number, only?: (r: BotRun) => boolean): BotRun | null {
  let best: BotRun | null = null;
  for (const r of runs) {
    if (r.at > now || (only && !only(r))) continue;
    if (!best || r.distance > best.distance || (r.distance === best.distance && r.fish > best.fish)) best = r;
  }
  return best;
}

export interface BotEntry {
  username: string;
  distance: number;
  fish: number;
}

/** O que os bots têm num ranking agora: "ALL", "DAY#<data>" ou "SEED#<data>" (igual às listas da tabela). */
export function botBoard(board: string, now: number): BotEntry[] {
  const today = dayKey(now);
  const out: BotEntry[] = [];
  for (const bot of BOTS) {
    let best: BotRun | null = null;
    if (board === 'ALL') {
      for (let d = BOT_EPOCH; d <= today; d = nextDay(d)) {
        const b = bestOf(botDay(bot, d), now);
        if (b && (!best || b.distance > best.distance || (b.distance === best.distance && b.fish > best.fish))) best = b;
      }
    } else {
      const [kind, day] = board.split('#');
      // o Hoje e o Desafio só existem por 8 dias, como os da tabela
      if (!day || day > today || daysBetween(day, today) > 8) continue;
      best = bestOf(botDay(bot, day), now, kind === 'SEED' ? (r) => r.desafio : undefined);
    }
    if (best) out.push({ username: bot.name, distance: best.distance, fish: best.fish });
  }
  return out;
}
