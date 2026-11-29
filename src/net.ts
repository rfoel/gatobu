import type { MissionView } from './missions';
import type { Look } from './shop';
import type { Input } from './sim';

// Conversa com a API (server/api.ts). No dev o Vite repassa /v1 para o servidor local; em produção o endereço
// vem de VITE_API_URL. A sessão fica no navegador (localStorage).

const BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '');
const KEY = 'gatobu:session';

export interface Profile {
  username: string | null;
  email: string;
  runs: number;
  fish: number;
  meters: number;
  best: { distance: number; fish: number } | null;
  /** Peixinhos para gastar na lojinha. */
  wallet: number;
  owned: string[];
  look: Look;
  /** Capacetes guardados (comprados na lojinha). */
  helmets: number;
  /** Dias seguidos no desafio do dia. */
  streak: number;
  missions: MissionView[];
}
export interface BoardEntry {
  rank: number;
  username: string;
  distance: number;
  fish: number;
  me?: boolean;
}
export type BoardKind = 'day' | 'all' | 'seed';
export interface Board {
  board: BoardKind;
  day: string;
  entries: BoardEntry[];
  me: BoardEntry | null;
}
export interface RunResult {
  /** O que valeu, refeito no servidor a partir da semente e dos comandos. */
  distance: number;
  fish: number;
  best: { all: boolean; day: boolean; seed: boolean };
  /** seed: posição no desafio do dia (null se a corrida não era do desafio). */
  rank: { all: number | null; day: number | null; seed: number | null };
  missions: MissionView[];
  completed: { id: string; text: string; reward: number }[];
  wallet: number;
  streak: number;
}

export class ApiError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

function session(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
function setSession(s: string | null) {
  try {
    if (s) localStorage.setItem(KEY, s);
    else localStorage.removeItem(KEY);
  } catch {
    /* sem armazenamento: a sessão dura até fechar a aba */
  }
}

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const s = session();
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(s ? { authorization: `Bearer ${s}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('offline');
  }
  const type = res.headers.get('content-type') ?? '';
  if (!type.includes('application/json')) throw new ApiError('offline');
  const data = await res.json();
  if (!res.ok) throw new ApiError(data.error ?? 'error');
  return data as T;
}

export const api = {
  get loggedIn() {
    return !!session();
  },
  me: () => call<{ user: Profile | null }>('GET', '/v1/me'),
  sendCode: (email: string) => call<{ ok: true; devCode?: string }>('POST', '/v1/login/code', { email }),
  async login(email: string, code: string) {
    const r = await call<{ session: string; user: Profile }>('POST', '/v1/login', { email, code });
    setSession(r.session);
    return r.user;
  },
  async logout() {
    await call('POST', '/v1/logout').catch(() => {});
    setSession(null);
  },
  setUsername: (name: string) => call<{ user: Profile }>('POST', '/v1/username', { name }),
  startRun: (mode: 'livre' | 'desafio', helmet: boolean) => call<{ id: string; day: string; seed: number; helmet: boolean; helmets: number }>('POST', '/v1/runs', { mode, helmet }),
  finishRun: (id: string, run: { inputs: [number, Input][]; tutorial: boolean }) => call<RunResult>('POST', `/v1/runs/${id}`, run),
  buy: (item: string) => call<{ user: Profile }>('POST', '/v1/shop/buy', { item }),
  equip: (item: string) => call<{ user: Profile }>('POST', '/v1/shop/equip', { item }),
  leaderboard: (board: BoardKind) => call<Board>('GET', `/v1/leaderboard?board=${board}`),
  forget: () => setSession(null),
};

/** Mensagem para a pessoa a partir do código de erro da API. */
export function errorText(code: string): string {
  return (
    {
      offline: 'Sem conexão com o servidor. Tente de novo daqui a pouco.',
      'bad-email': 'Esse email não parece certo.',
      'wait-to-resend': 'Espere uns segundos antes de pedir outro código.',
      'email-failed': 'Não deu para mandar o email agora. Tente de novo.',
      'code-expired': 'O código venceu. Peça outro.',
      'too-many-attempts': 'Muitas tentativas. Peça outro código.',
      'bad-code': 'Código errado.',
      'name-invalid': 'Use de 3 a 16 letras, números, ponto ou _.',
      'name-taken': 'Esse nome já tem dono.',
      'need-login': 'Entre de novo.',
      'run-invalid': 'Essa corrida não pôde ser salva.',
      'not-enough-fish': 'Faltam peixinhos para esse.',
      'already-owned': 'Esse já é seu.',
      'not-owned': 'Esse ainda não é seu.',
      'item-unknown': 'Esse item não existe mais.',
      'helmet-full': 'Já tem o máximo de capacetes guardados.',
      'no-helmet': 'Acabaram os capacetes.',
    } as Record<string, string>
  )[code] ?? 'Algo deu errado. Tente de novo.';
}
