// Base do servidor, igual no Node local (server/index.ts) e na Lambda (server/lambda.ts): contas (login por código
// no email), sessões, corridas e ranking. Mesmo desenho da Retrucada (../zap/server/app.ts), sem agentes de IA.
//
// Tudo num armazenamento chave/valor no formato da tabela do DynamoDB (single-table, pk/sk):
//   usuário     USER#<id>              USER     email, username, createdAt, runs, fish, meters (somas)
//   email       EMAIL#<email>          EMAIL    userId (um usuário por email)
//   nome        NAME#<minúsculo>       NAME     userId (nome único)
//   login       LOGIN#<email>          LOGIN    codeHash, attempts, sentAt, expiresAt (código de 10 min)
//   sessão      SESSION#<hash>         SESSION  userId, expiresAt (o token em si fica só no navegador)
//   corrida     RUN#<id>               RUN      userId, startedAt, expiresAt, mode, day, seed, helmet (aberta no começo, fechada no fim)
//   usuário também tem: bonus (prêmios das missões), spent (gasto na lojinha), owned, look, streak {day, count},
//               helmets (capacetes guardados)
//   missões     MISSION#<userId>       DAY#<data>  progress {day, values, done}, expiresAt
//   recorde     BEST#<userId>          ALL      lb = "ALL", rating, distance, fish, username, at
//   do dia      BEST#<userId>          DAY#<data>  lb = "DAY#<data>", rating, …, expiresAt (some em 8 dias)
//   desafio     BEST#<userId>          SEED#<data> lb = "SEED#<data>", rating, …, expiresAt (desafio do dia, mesmo percurso)
// Itens com lb + rating entram no índice Leaderboard (ver sst.config.ts).
// Os bots do ranking (server/bots.ts) não ficam na tabela: entram na hora de montar o ranking e contar a posição.
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { applyRun, currentStreak, type MissionProgress, type MissionView, nextStreak, type Streak, viewMissions } from '../src/missions';
import { dailySeed, dayKey, distanceAt } from '../src/rules';
import { cleanLook, HELMET, itemById, owns } from '../src/shop';
import { replay } from '../src/sim';
import { botBoard, isBotName } from './bots';

export { dayKey };

export interface Item {
  pk: string;
  sk: string;
  [field: string]: unknown;
}

/** Condição de escrita: o item não existe, existe, ou um campo tem certo valor (undefined = o campo não existe). */
export type Cond = { absent: true } | { exists: true } | { field: string; equals: unknown };

export interface Store {
  get(pk: string, sk: string): Promise<Item | null>;
  /** false = a condição não bateu (nada foi gravado). */
  put(item: Item, cond?: Cond): Promise<boolean>;
  remove(pk: string, sk: string, cond?: Cond): Promise<boolean>;
  /** Soma (add) e define (set) campos de uma vez, sem corrida. Devolve o item novo, ou null se a condição falhou. */
  update(pk: string, sk: string, change: { add?: Record<string, number>; set?: Record<string, unknown> }, cond?: Cond): Promise<Item | null>;
  /** Ranking: maiores notas de uma lista (campo lb). */
  topRated(limit: number, board: string): Promise<Item[]>;
  /** Quantos na lista têm nota maior que essa. */
  countAbove(rating: number, board: string): Promise<number>;
}

export interface Mailer {
  sendLoginCode(email: string, code: string): Promise<void>;
}

export interface Backend {
  store: Store;
  mailer: Mailer;
  /** Só no servidor local de desenvolvimento: devolve o código de login na resposta. */
  devCodes?: boolean;
  /** Bots no ranking (server/bots.ts). */
  bots?: boolean;
  now?: () => number;
}

export type ErrorCode =
  | 'bad-email'
  | 'wait-to-resend'
  | 'email-failed'
  | 'code-expired'
  | 'too-many-attempts'
  | 'bad-code'
  | 'name-invalid'
  | 'name-taken'
  | 'need-login'
  | 'need-username'
  | 'run-unknown'
  | 'run-invalid'
  | 'item-unknown'
  | 'already-owned'
  | 'not-enough-fish'
  | 'not-owned'
  | 'helmet-full';

const K = {
  user: (id: string) => ({ pk: `USER#${id}`, sk: 'USER' }),
  email: (email: string) => ({ pk: `EMAIL#${email}`, sk: 'EMAIL' }),
  name: (name: string) => ({ pk: `NAME#${name.toLowerCase()}`, sk: 'NAME' }),
  login: (email: string) => ({ pk: `LOGIN#${email}`, sk: 'LOGIN' }),
  session: (hash: string) => ({ pk: `SESSION#${hash}`, sk: 'SESSION' }),
  run: (id: string) => ({ pk: `RUN#${id}`, sk: 'RUN' }),
  best: (userId: string, board: string) => ({ pk: `BEST#${userId}`, sk: board }),
  missions: (userId: string, day: string) => ({ pk: `MISSION#${userId}`, sk: `DAY#${day}` }),
};

/** Sessão do navegador: "gs_" + 32 bytes. */
export const SESSION_RE = /^gs_[\w-]{43}$/;
const RUN_RE = /^[\w-]{22}$/;

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const CODE_TTL = 10 * MIN;
const RESEND_AFTER = 30_000;
const MAX_ATTEMPTS = 5;
const SESSION_TTL = 365 * DAY;
const RUN_TTL = 3 * 60 * MIN;

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
/** expiresAt em segundos (é o que o TTL do DynamoDB usa). */
const ttl = (now: number, ms: number) => Math.floor((now + ms) / 1000);
const expired = (item: Item | null, now: number) => !item || (typeof item.expiresAt === 'number' && item.expiresAt * 1000 < now);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const normEmail = (e: unknown) =>
  String(e ?? '')
    .trim()
    .toLowerCase();

/** 3 a 16 letras, números, ponto ou sublinhado. */
export function validUsername(n: unknown): n is string {
  return typeof n === 'string' && /^[A-Za-z0-9_.]{3,16}$/.test(n);
}

/**
 * Maior distância possível voando `t` segundos: a mesma conta de velocidade do jogo (src/rules.ts), então
 * mudar a velocidade lá já vale aqui. Serve para recusar corrida impossível.
 */
export const maxDistance = distanceAt;

export type RunMode = 'livre' | 'desafio';
export type Board = 'day' | 'all' | 'seed';

/** Peixinhos para gastar: os pegos nas corridas mais os prêmios das missões, menos o que já foi gasto. */
export const wallet = (u: Item) => ((u.fish as number) ?? 0) + ((u.bonus as number) ?? 0) - ((u.spent as number) ?? 0);

export interface FinishResult {
  /** O que valeu, refeito no servidor. */
  distance: number;
  fish: number;
  best: { all: boolean; day: boolean; seed: boolean };
  rank: { all: number | null; day: number | null; seed: number | null };
  missions: MissionView[];
  /** Missões cumpridas nesta corrida (com o prêmio). */
  completed: { id: string; text: string; reward: number }[];
  wallet: number;
  streak: number;
}

/** Nota do ranking: distância e, no empate, peixinhos. */
export const rating = (distance: number, fish: number) => distance * 1000 + Math.min(fish, 999);

export interface User extends Item {
  id: string;
  email: string;
  username: string | null;
  createdAt: number;
  runs?: number;
  fish?: number;
  meters?: number;
}

export interface BoardEntry {
  rank: number;
  username: string;
  distance: number;
  fish: number;
  me?: boolean;
}

export function createApp(b: Backend) {
  const { store } = b;
  const now = b.now ?? Date.now;

  /** Os bots de um ranking agora, com a nota. */
  const bots = (board: string) => (b.bots ? botBoard(board, now()).map((e) => ({ ...e, rating: rating(e.distance, e.fish) })) : []);
  /** Quantos (gente e bots) têm nota maior que essa. */
  const above = async (r: number, board: string) => (await store.countAbove(r, board)) + bots(board).filter((e) => e.rating > r).length;

  async function getUser(id: string) {
    return (await store.get(K.user(id).pk, 'USER')) as User | null;
  }

  async function userOfSession(session: unknown): Promise<User | null> {
    if (typeof session !== 'string' || !SESSION_RE.test(session)) return null;
    const s = await store.get(K.session(sha256(session)).pk, 'SESSION');
    if (expired(s, now())) return null;
    return getUser(s!.userId as string);
  }

  async function sendCode(rawEmail: unknown): Promise<{ email: string; devCode?: string } | { error: ErrorCode }> {
    const email = normEmail(rawEmail);
    if (!EMAIL_RE.test(email) || email.length > 254) return { error: 'bad-email' };
    const key = K.login(email);
    const prev = await store.get(key.pk, key.sk);
    if (!expired(prev, now()) && now() - (prev!.sentAt as number) < RESEND_AFTER) return { error: 'wait-to-resend' };
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await store.put({ ...key, codeHash: sha256(`${email}:${code}`), attempts: 0, sentAt: now(), expiresAt: ttl(now(), CODE_TTL) });
    try {
      await b.mailer.sendLoginCode(email, code);
    } catch (e) {
      console.error('falha ao mandar email', e);
      await store.remove(key.pk, key.sk);
      return { error: 'email-failed' };
    }
    return { email, devCode: b.devCodes ? code : undefined };
  }

  /** Confere o código, cria a conta se for a primeira vez e abre uma sessão. */
  async function login(rawEmail: unknown, rawCode: unknown): Promise<{ session: string; user: User } | { error: ErrorCode }> {
    const email = normEmail(rawEmail);
    const code = String(rawCode ?? '').replace(/\D/g, '');
    const key = K.login(email);
    const item = await store.get(key.pk, key.sk);
    if (expired(item, now())) return { error: 'code-expired' };
    if ((item!.attempts as number) >= MAX_ATTEMPTS) return { error: 'too-many-attempts' };
    if (item!.codeHash !== sha256(`${email}:${code}`)) {
      await store.update(key.pk, key.sk, { add: { attempts: 1 } });
      return { error: 'bad-code' };
    }
    await store.remove(key.pk, key.sk);
    let user: User | null = null;
    const link = await store.get(K.email(email).pk, 'EMAIL');
    if (link) user = await getUser(link.userId as string);
    if (!user) {
      const id = randomUUID();
      if (await store.put({ ...K.email(email), userId: id }, { absent: true })) {
        user = { ...K.user(id), id, email, username: null, createdAt: now() };
        await store.put(user);
      } else {
        user = await getUser((await store.get(K.email(email).pk, 'EMAIL'))!.userId as string);
      }
    }
    const session = `gs_${randomBytes(32).toString('base64url')}`;
    await store.put({ ...K.session(sha256(session)), userId: user!.id, expiresAt: ttl(now(), SESSION_TTL) });
    return { session, user: user! };
  }

  async function logout(session: unknown) {
    if (typeof session === 'string' && SESSION_RE.test(session)) await store.remove(K.session(sha256(session)).pk, 'SESSION');
  }

  /** Escolhe o nome (uma vez só). */
  async function setUsername(user: User, name: unknown): Promise<{ user: User } | { error: ErrorCode }> {
    if (user.username) return { user };
    if (!validUsername(name)) return { error: 'name-invalid' };
    if (isBotName(name)) return { error: 'name-taken' };
    if (!(await store.put({ ...K.name(name), userId: user.id }, { absent: true }))) return { error: 'name-taken' };
    return { user: (await store.update(user.pk, user.sk, { set: { username: name } })) as User };
  }

  // ---------- corridas ----------

  /**
   * Abre uma corrida: o servidor sorteia a semente (no desafio, a do dia) e guarda a hora. No fim, refaz a
   * corrida com essa semente e os comandos que o jogo mandar.
   */
  async function startRun(user: User, rawMode?: unknown, rawHelmet?: unknown): Promise<{ id: string; day: string; seed: number; helmet: boolean; helmets: number } | { error: ErrorCode }> {
    if (!user.username) return { error: 'need-username' };
    const mode: RunMode = rawMode === 'desafio' ? 'desafio' : 'livre';
    // de capacete: gasta o comprado agora (a corrida que não fechar perde o capacete, como quem bate); se não tem
    // mais (gastou em outra aba), corre sem
    let helmets = (user.helmets as number | undefined) ?? 0;
    let helmet = false;
    if (rawHelmet === true) {
      const r = await useHelmet(user);
      if (r !== null) [helmet, helmets] = [true, r];
    }
    const id = randomBytes(16).toString('base64url');
    // o dia do desafio é o do começo: quem começa antes da meia-noite fecha no desafio de ontem
    const day = dayKey(now());
    const seed = mode === 'desafio' ? dailySeed(day) : randomInt(0, 2 ** 32 - 1);
    await store.put({ ...K.run(id), userId: user.id, startedAt: now(), expiresAt: ttl(now(), RUN_TTL), mode, day, seed, helmet });
    return { id, day, seed, helmet, helmets };
  }

  /** Tira um capacete do estoque (conferindo que ninguém gastou no meio tempo). Devolve quantos sobraram ou null. */
  async function useHelmet(user: User, tries = 3): Promise<number | null> {
    const have = (user.helmets as number | undefined) ?? 0;
    if (have <= 0) return null;
    const r = await store.update(user.pk, user.sk, { add: { helmets: -1 } }, { field: 'helmets', equals: have });
    if (r) return r.helmets as number;
    return tries > 0 ? useHelmet((await getUser(user.id))!, tries - 1) : null;
  }

  /**
   * Fecha a corrida: refaz com a semente e os comandos (src/sim.ts), e vale o que deu lá, não o que o navegador
   * disse. Soma nas estatísticas, nas missões do dia e na sequência do desafio, e atualiza os recordes.
   */
  async function finishRun(user: User, rawId: unknown, body: { inputs?: unknown; tutorial?: unknown }): Promise<FinishResult | { error: ErrorCode }> {
    if (typeof rawId !== 'string' || !RUN_RE.test(rawId)) return { error: 'run-unknown' };
    const key = K.run(rawId);
    const run = await store.get(key.pk, key.sk);
    if (expired(run, now()) || run!.userId !== user.id) return { error: 'run-unknown' };
    // uma corrida só fecha uma vez
    if (!(await store.remove(key.pk, key.sk, { field: 'userId', equals: user.id }))) return { error: 'run-unknown' };
    const seconds = (now() - (run!.startedAt as number)) / 1000;
    // passos possíveis no tempo que passou (com folga para a latência); a pausa só deixa a conta mais folgada
    const maxSteps = Math.ceil(seconds * 60 * 1.05) + 300;
    const stats = replay({ seed: run!.seed as number, tutorial: body.tutorial === true, helmet: run!.helmet === true }, body.inputs, maxSteps);
    if (!stats) return { error: 'run-invalid' };
    const { distance, fish } = stats;
    const mode = run!.mode as RunMode;
    const day = dayKey(now());

    // missões do dia (o dia de agora) e sequência do desafio (o dia do desafio jogado)
    const mk = K.missions(user.id, day);
    const prevMissions = await store.get(mk.pk, mk.sk);
    const { progress, completed } = applyRun(prevMissions ? (prevMissions.progress as MissionProgress) : null, day, stats, mode);
    await store.put({ ...mk, progress, expiresAt: ttl(now(), 3 * DAY) });
    const bonus = completed.reduce((a, m) => a + m.reward, 0);
    const set: Record<string, unknown> = {};
    if (mode === 'desafio') {
      // a sequência do registro atual (o `user` pode ser de antes de outra corrida fechar)
      const cur = (await getUser(user.id))!;
      set.streak = nextStreak((cur.streak as Streak | undefined) ?? null, run!.day as string);
    }
    const fresh = (await store.update(user.pk, user.sk, { add: { runs: 1, fish, meters: distance, bonus }, set }))! as User;

    const r = rating(distance, fish);
    const entry = { distance, fish, username: user.username, at: now(), rating: r };
    const seedBoard = mode === 'desafio' ? `SEED#${run!.day as string}` : null;
    const best = { all: false, day: false, seed: false };
    const boards: [keyof typeof best, string, object][] = [
      ['all', 'ALL', {}],
      ['day', `DAY#${day}`, { expiresAt: ttl(now(), 8 * DAY) }],
    ];
    if (seedBoard) boards.push(['seed', seedBoard, { expiresAt: ttl(now(), 8 * DAY) }]);
    for (const [name, board, extra] of boards) {
      const k = K.best(user.id, board);
      const prev = await store.get(k.pk, k.sk);
      if (!prev || (prev.rating as number) < r) {
        await store.put({ ...k, lb: board, ...entry, ...extra });
        best[name] = true;
      }
    }
    return {
      distance,
      fish,
      best,
      rank: { all: await rankOf(user, 'ALL'), day: await rankOf(user, `DAY#${day}`), seed: seedBoard ? await rankOf(user, seedBoard) : null },
      missions: viewMissions(day, progress),
      completed: completed.map((m) => ({ id: m.id, text: m.text, reward: m.reward })),
      wallet: wallet(fresh),
      streak: currentStreak((fresh.streak as Streak | undefined) ?? null, day),
    };
  }

  async function rankOf(user: User, board: string): Promise<number | null> {
    const it = await store.get(`BEST#${user.id}`, board);
    if (!it) return null;
    return (await above(it.rating as number, board)) + 1;
  }

  /** Ranking (hoje, geral ou desafio do dia): os primeiros e, se a pessoa estiver fora deles, a posição dela. */
  async function leaderboard(which: unknown, user: User | null, limit = 50): Promise<{ board: Board; day: string; entries: BoardEntry[]; me: BoardEntry | null }> {
    const kind: Board = which === 'all' ? 'all' : which === 'seed' ? 'seed' : 'day';
    const day = dayKey(now());
    const board = kind === 'all' ? 'ALL' : kind === 'seed' ? `SEED#${day}` : `DAY#${day}`;
    const people = (await store.topRated(limit, board)).map((it) => ({
      username: it.username as string,
      distance: it.distance as number,
      fish: it.fish as number,
      rating: it.rating as number,
      me: !!user && it.pk === `BEST#${user.id}`,
    }));
    // gente e bots juntos; no empate, gente primeiro (a ordem do sort é estável)
    const top = [...people, ...bots(board).map((e) => ({ ...e, me: false }))].sort((x, y) => y.rating - x.rating).slice(0, limit);
    const entries: BoardEntry[] = top.map((it, i) => ({ rank: i + 1, username: it.username, distance: it.distance, fish: it.fish, me: it.me }));
    let me = entries.find((e) => e.me) ?? null;
    if (!me && user) {
      const it = await store.get(`BEST#${user.id}`, board);
      if (it) me = { rank: (await above(it.rating as number, board)) + 1, username: it.username as string, distance: it.distance as number, fish: it.fish as number, me: true };
    }
    return { board: kind, day, entries, me };
  }

  // ---------- lojinha ----------

  /** Compra um enfeite com os peixinhos (só se der: a escrita confere que ninguém gastou no meio tempo). */
  async function buy(user: User, rawItem: unknown, tries = 3): Promise<{ user: User } | { error: ErrorCode }> {
    if (rawItem === HELMET.id) return buyHelmet(user, tries);
    const item = typeof rawItem === 'string' ? itemById(rawItem) : undefined;
    if (!item) return { error: 'item-unknown' };
    const owned = (user.owned as string[] | undefined) ?? [];
    if (owns(owned, item.id)) return { error: 'already-owned' };
    if (wallet(user) < item.price) return { error: 'not-enough-fish' };
    const look = cleanLook({ ...cleanLook(user.look, owned), [item.slot]: item.id }, [...owned, item.id]);
    const r = await store.update(user.pk, user.sk, { add: { spent: item.price }, set: { owned: [...owned, item.id], look } }, { field: 'spent', equals: user.spent });
    // alguém gastou ao mesmo tempo (outra aba): tenta de novo com a conta atualizada
    if (!r) return tries > 0 ? buy((await getUser(user.id))!, rawItem, tries - 1) : { error: 'not-enough-fish' };
    return { user: r as User };
  }

  /** Compra o capacete da próxima corrida (um por vez). */
  async function buyHelmet(user: User, tries: number): Promise<{ user: User } | { error: ErrorCode }> {
    if (((user.helmets as number | undefined) ?? 0) >= HELMET.max) return { error: 'helmet-full' };
    if (wallet(user) < HELMET.price) return { error: 'not-enough-fish' };
    // a condição no spent também barra duas compras juntas passando do máximo
    const r = await store.update(user.pk, user.sk, { add: { spent: HELMET.price, helmets: 1 } }, { field: 'spent', equals: user.spent });
    if (!r) return tries > 0 ? buyHelmet((await getUser(user.id))!, tries - 1) : { error: 'not-enough-fish' };
    return { user: r as User };
  }

  /** Veste um enfeite que já é da pessoa. */
  async function equip(user: User, rawItem: unknown): Promise<{ user: User } | { error: ErrorCode }> {
    const item = typeof rawItem === 'string' ? itemById(rawItem) : undefined;
    if (!item) return { error: 'item-unknown' };
    const owned = (user.owned as string[] | undefined) ?? [];
    if (!owns(owned, item.id)) return { error: 'not-owned' };
    const look = cleanLook({ ...cleanLook(user.look, owned), [item.slot]: item.id }, owned);
    return { user: (await store.update(user.pk, user.sk, { set: { look } }))! as User };
  }

  /** O que o site mostra da conta (nunca o email de outra pessoa). */
  async function profile(user: User) {
    const all = await store.get(`BEST#${user.id}`, 'ALL');
    const day = dayKey(now());
    const mk = K.missions(user.id, day);
    const m = await store.get(mk.pk, mk.sk);
    const owned = (user.owned as string[] | undefined) ?? [];
    return {
      username: user.username,
      email: user.email,
      runs: user.runs ?? 0,
      fish: user.fish ?? 0,
      meters: user.meters ?? 0,
      best: all ? { distance: all.distance as number, fish: all.fish as number } : null,
      wallet: wallet(user),
      owned,
      look: cleanLook(user.look, owned),
      helmets: (user.helmets as number | undefined) ?? 0,
      streak: currentStreak((user.streak as Streak | undefined) ?? null, day),
      missions: viewMissions(day, m ? (m.progress as MissionProgress) : null),
    };
  }

  return { userOfSession, sendCode, login, logout, setUsername, startRun, finishRun, leaderboard, buy, equip, profile };
}

export type App = ReturnType<typeof createApp>;
