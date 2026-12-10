// API HTTP do site (/v1), igual no Node local e na Lambda. O navegador manda a sessão em
// "Authorization: Bearer gs_...".
//
//   GET  /v1/me                      → { user: perfil | null }
//   POST /v1/login/code  {email}     → { ok, devCode? }      manda o código por email
//   POST /v1/login       {email,code}→ { session, user }
//   POST /v1/logout
//   POST /v1/username    {name}      → { user }              uma vez só
//   POST /v1/runs        {mode?,helmet?} → { id, day, seed, helmet, helmets }
//                                                            abre uma corrida (mode "desafio" = desafio do dia;
//                                                            helmet = gasta um capacete guardado)
//   POST /v1/runs/<id>   {inputs,tutorial} → { distance, fish, best, rank, missions, wallet, streak }
//                                                            fecha a corrida (o servidor refaz com a semente)
//   POST /v1/shop/buy    {item}      → { user }              compra um enfeite (ou "capacete") com peixinhos
//   POST /v1/shop/equip  {item}      → { user }              veste um enfeite que já tem
//   GET  /v1/leaderboard?board=day|all|seed → { entries, me }
import type { App } from './app';

export interface HttpIn {
  method: string;
  path: string;
  headers: Record<string, string | undefined>;
  query: Record<string, string | undefined>;
  body: string | null;
}
export interface HttpOut {
  status: number;
  headers: Record<string, string>;
  body: string;
}

/** O site (gatobu.com) chama a API em outro domínio (api.gatobu.com): precisa de CORS. Quem responde é a Lambda, não o
 * API Gateway: o CORS dele ignora a origem "null" do frame da Cassette (cassette.gg), onde o jogo também roda. */
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-max-age': '86400',
};

const json = (status: number, data: unknown): HttpOut => ({
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*' },
  body: JSON.stringify(data),
});

const STATUS: Record<string, number> = {
  'need-login': 401,
  'wait-to-resend': 429,
  'too-many-attempts': 429,
  'email-failed': 502,
  'name-taken': 409,
  'already-owned': 409,
  'not-enough-fish': 402,
  'helmet-full': 409,
};
const fail = (error: string) => json(STATUS[error] ?? 400, { error });

export function createApi(app: App) {
  async function http(req: HttpIn): Promise<HttpOut> {
    // preflight do navegador: a rota $default do API Gateway manda o OPTIONS para cá também, e ele precisa de 2xx
    if (req.method === 'OPTIONS') return { status: 204, headers: CORS, body: '' };
    let body: Record<string, unknown> = {};
    if (req.body) {
      try {
        body = JSON.parse(req.body);
      } catch {
        return fail('bad-json');
      }
    }
    const auth = req.headers.authorization ?? req.headers.Authorization ?? '';
    const session = auth.startsWith('Bearer ') ? auth.slice(7) : null;
    const user = await app.userOfSession(session);
    const { method, path } = req;
    if (method === 'POST' && (path === '/v1/username' || path.startsWith('/v1/runs') || path.startsWith('/v1/shop')) && !user) return fail('need-login');

    if (method === 'GET' && path === '/v1/me') return json(200, { user: user ? await app.profile(user) : null });
    if (method === 'POST' && path === '/v1/login/code') {
      const r = await app.sendCode(body.email);
      return 'error' in r ? fail(r.error) : json(200, { ok: true, devCode: r.devCode });
    }
    if (method === 'POST' && path === '/v1/login') {
      const r = await app.login(body.email, body.code);
      return 'error' in r ? fail(r.error) : json(200, { session: r.session, user: await app.profile(r.user) });
    }
    if (method === 'POST' && path === '/v1/logout') {
      await app.logout(session);
      return json(200, { ok: true });
    }
    if (method === 'POST' && path === '/v1/username') {
      const r = await app.setUsername(user!, body.name);
      return 'error' in r ? fail(r.error) : json(200, { user: await app.profile(r.user) });
    }
    if (method === 'POST' && path === '/v1/runs') {
      const r = await app.startRun(user!, body.mode, body.helmet);
      return 'error' in r ? fail(r.error) : json(200, r);
    }
    const run = path.match(/^\/v1\/runs\/([\w-]+)$/);
    if (method === 'POST' && run) {
      const r = await app.finishRun(user!, run[1], body);
      return 'error' in r ? fail(r.error) : json(200, r);
    }
    if (method === 'POST' && (path === '/v1/shop/buy' || path === '/v1/shop/equip')) {
      const r = path.endsWith('buy') ? await app.buy(user!, body.item) : await app.equip(user!, body.item);
      return 'error' in r ? fail(r.error) : json(200, { user: await app.profile(r.user) });
    }
    if (method === 'GET' && path === '/v1/leaderboard') return json(200, await app.leaderboard(req.query.board, user));
    return json(404, { error: 'not-found' });
  }
  return { http };
}
