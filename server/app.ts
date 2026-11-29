// Base do servidor, igual no Node local (server/index.ts) e na Lambda (server/lambda.ts): contas (login por código
// no email), sessões, corridas e ranking. Mesmo desenho da Retrucada (../zap/server/app.ts), sem agentes de IA.
//
// Tudo num armazenamento chave/valor no formato da tabela do DynamoDB (single-table, pk/sk):
//   usuário     USER#<id>              USER     email, username, createdAt, runs, fish, meters (somas)
//   email       EMAIL#<email>          EMAIL    userId (um usuário por email)
//   nome        NAME#<minúsculo>       NAME     userId (nome único)
//   login       LOGIN#<email>          LOGIN    codeHash, attempts, sentAt, expiresAt (código de 10 min)
//   sessão      SESSION#<hash>         SESSION  userId, expiresAt (o token em si fica só no navegador)
//   corrida     RUN#<id>               RUN      userId, startedAt, expiresAt, mode, day (aberta no começo, fechada no fim)
//   recorde     BEST#<userId>          ALL      lb = "ALL", rating, distance, fish, username, at
//   do dia      BEST#<userId>          DAY#<data>  lb = "DAY#<data>", rating, …, expiresAt (some em 8 dias)
//   desafio     BEST#<userId>          SEED#<data> lb = "SEED#<data>", rating, …, expiresAt (desafio do dia, mesmo percurso)
// Itens com lb + rating entram no índice Leaderboard (ver sst.config.ts).
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { dayKey, distanceAt } from '../src/rules';

export { dayKey };

export interface Item {
  pk: string;
  sk: string;
  [field: string]: unknown;
}

/** Condição de escrita: o item não existe, existe, ou um campo tem certo valor. */
export type Cond = { absent: true } | { exists: true } | { field: string; equals: unknown };

export interface Store {
  get(pk: string, sk: string): Promise<Item | null>;
  /** false = a condição não bateu (nada foi gravado). */
  put(item: Item, cond?: Cond): Promise<boolean>;
  remove(pk: string, sk: string, cond?: Cond): Promise<boolean>;
  /** Soma (add) e define (set) campos de uma vez, sem corrida. Devolve o item novo. */
  update(pk: string, sk: string, change: { add?: Record<string, number>; set?: Record<string, unknown> }): Promise<Item>;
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
  | 'run-invalid';

const K = {
  user: (id: string) => ({ pk: `USER#${id}`, sk: 'USER' }),
  email: (email: string) => ({ pk: `EMAIL#${email}`, sk: 'EMAIL' }),
  name: (name: string) => ({ pk: `NAME#${name.toLowerCase()}`, sk: 'NAME' }),
  login: (email: string) => ({ pk: `LOGIN#${email}`, sk: 'LOGIN' }),
  session: (hash: string) => ({ pk: `SESSION#${hash}`, sk: 'SESSION' }),
  run: (id: string) => ({ pk: `RUN#${id}`, sk: 'RUN' }),
  best: (userId: string, board: string) => ({ pk: `BEST#${userId}`, sk: board }),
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

/** Nota do ranking: distância e, no empate, peixinhos. */
const rating = (distance: number, fish: number) => distance * 1000 + Math.min(fish, 999);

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
    if (!(await store.put({ ...K.name(name), userId: user.id }, { absent: true }))) return { error: 'name-taken' };
    return { user: (await store.update(user.pk, user.sk, { set: { username: name } })) as User };
  }

  // ---------- corridas ----------

  /** Abre uma corrida: o servidor guarda a hora para conferir a distância no fim. */
  async function startRun(user: User, rawMode?: unknown): Promise<{ id: string; day: string } | { error: ErrorCode }> {
    if (!user.username) return { error: 'need-username' };
    const mode: RunMode = rawMode === 'desafio' ? 'desafio' : 'livre';
    const id = randomBytes(16).toString('base64url');
    // o dia do desafio é o do começo: quem começa antes da meia-noite fecha no desafio de ontem
    const day = dayKey(now());
    await store.put({ ...K.run(id), userId: user.id, startedAt: now(), expiresAt: ttl(now(), RUN_TTL), mode, day });
    return { id, day };
  }

  /** Fecha a corrida: confere, soma nas estatísticas e atualiza os recordes (geral e do dia). */
  async function finishRun(
    user: User,
    rawId: unknown,
    rawDistance: unknown,
    rawFish: unknown,
  ): Promise<{ best: { all: boolean; day: boolean; seed: boolean }; rank: { all: number | null; day: number | null; seed: number | null } } | { error: ErrorCode }> {
    if (typeof rawId !== 'string' || !RUN_RE.test(rawId)) return { error: 'run-unknown' };
    const key = K.run(rawId);
    const run = await store.get(key.pk, key.sk);
    if (expired(run, now()) || run!.userId !== user.id) return { error: 'run-unknown' };
    // uma corrida só fecha uma vez
    if (!(await store.remove(key.pk, key.sk, { field: 'userId', equals: user.id }))) return { error: 'run-unknown' };
    const distance = Math.floor(Number(rawDistance));
    const fish = Math.floor(Number(rawFish));
    const seconds = (now() - (run!.startedAt as number)) / 1000;
    if (!Number.isFinite(distance) || !Number.isFinite(fish) || distance < 0 || fish < 0) return { error: 'run-invalid' };
    // folga para a latência do envio; peixinhos: no máximo 6 por fileira, e as fileiras vêm a cada ~20 m
    if (distance > maxDistance(seconds) * 1.08 + 30 || fish > distance / 2 + 10) return { error: 'run-invalid' };

    await store.update(user.pk, user.sk, { add: { runs: 1, fish, meters: distance } });
    const r = rating(distance, fish);
    const day = dayKey(now());
    const entry = { distance, fish, username: user.username, at: now(), rating: r };
    const seedBoard = run!.mode === 'desafio' ? `SEED#${run!.day as string}` : null;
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
      best,
      rank: { all: await rankOf(user, 'ALL'), day: await rankOf(user, `DAY#${day}`), seed: seedBoard ? await rankOf(user, seedBoard) : null },
    };
  }

  async function rankOf(user: User, board: string): Promise<number | null> {
    const it = await store.get(`BEST#${user.id}`, board);
    if (!it) return null;
    return (await store.countAbove(it.rating as number, board)) + 1;
  }

  /** Ranking (hoje, geral ou desafio do dia): os primeiros e, se a pessoa estiver fora deles, a posição dela. */
  async function leaderboard(which: unknown, user: User | null, limit = 50): Promise<{ board: Board; day: string; entries: BoardEntry[]; me: BoardEntry | null }> {
    const kind: Board = which === 'all' ? 'all' : which === 'seed' ? 'seed' : 'day';
    const day = dayKey(now());
    const board = kind === 'all' ? 'ALL' : kind === 'seed' ? `SEED#${day}` : `DAY#${day}`;
    const top = await store.topRated(limit, board);
    const entries: BoardEntry[] = top.map((it, i) => ({
      rank: i + 1,
      username: it.username as string,
      distance: it.distance as number,
      fish: it.fish as number,
      me: !!user && it.pk === `BEST#${user.id}`,
    }));
    let me = entries.find((e) => e.me) ?? null;
    if (!me && user) {
      const it = await store.get(`BEST#${user.id}`, board);
      if (it) me = { rank: (await store.countAbove(it.rating as number, board)) + 1, username: it.username as string, distance: it.distance as number, fish: it.fish as number, me: true };
    }
    return { board: kind, day, entries, me };
  }

  /** O que o site mostra da conta (nunca o email de outra pessoa). */
  async function profile(user: User) {
    const all = await store.get(`BEST#${user.id}`, 'ALL');
    return {
      username: user.username,
      email: user.email,
      runs: user.runs ?? 0,
      fish: user.fish ?? 0,
      meters: user.meters ?? 0,
      best: all ? { distance: all.distance as number, fish: all.fish as number } : null,
    };
  }

  return { userOfSession, sendCode, login, logout, setUsername, startRun, finishRun, leaderboard, profile };
}

export type App = ReturnType<typeof createApp>;
