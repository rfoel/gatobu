// Corridas, missões e lojinha (server/app.ts) com o armazenamento em memória. As corridas são de verdade: o
// piloto automático (test/bot.ts) joga com a semente que o servidor manda, e o servidor refaz com os comandos.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp, maxDistance, type User } from '../server/app';
import { MemoryStore } from '../server/memory-store';
import { distanceAt } from '../src/rules';
import { HELMET } from '../src/shop';
import { Sim } from '../src/sim';
import { botRun } from './bot';

function setup() {
  let clock = Date.parse('2026-11-29T15:00:00Z');
  const codes: string[] = [];
  const store = new MemoryStore();
  const app = createApp({ store, mailer: { sendLoginCode: async (_e, code) => void codes.push(code) }, now: () => clock });
  const tick = (ms: number) => (clock += ms);
  async function player(email: string, name: string): Promise<User> {
    await app.sendCode(email);
    const r = await app.login(email, codes.at(-1));
    assert.ok('session' in r);
    const u = await app.setUsername(r.user, name);
    assert.ok('user' in u);
    return u.user;
  }
  /** Abre, joga com o piloto automático (o relógio anda o tempo da corrida) e fecha. */
  async function play(u: User, mode: 'livre' | 'desafio' = 'livre') {
    const run = await app.startRun(u, mode);
    assert.ok('id' in run);
    const sim = botRun({ seed: run.seed, tutorial: false });
    tick((sim.steps / 60) * 1000 + 500);
    const r = await app.finishRun(u, run.id, { inputs: sim.inputs, tutorial: false });
    return { run, sim, r };
  }
  return { app, store, tick, player, play };
}

test('maxDistance é a mesma conta do jogo', () => {
  for (const t of [0, 10, 150, 400]) assert.equal(maxDistance(t), distanceAt(t));
});

test('o servidor refaz a corrida e vale o resultado dele', async () => {
  const { player, play } = setup();
  const u = await player('a@x.com', 'gata');
  const { sim, r } = await play(u);
  assert.ok('rank' in r, JSON.stringify(r));
  assert.equal(r.distance, sim.stats().distance);
  assert.equal(r.fish, sim.fish);
  assert.equal(r.rank.all, 1);
  assert.equal(r.rank.seed, null, 'corrida livre não entra no desafio');
});

test('corrida mais rápida que o relógio é recusada', async () => {
  const { app, player } = setup();
  const u = await player('a@x.com', 'gata');
  const run = await app.startRun(u);
  assert.ok('id' in run);
  const sim = botRun({ seed: run.seed, tutorial: false });
  assert.ok(sim.steps > 400, 'o piloto voa mais de 7 s');
  // nenhum tempo passou no servidor
  assert.deepEqual(await app.finishRun(u, run.id, { inputs: sim.inputs }), { error: 'run-invalid' });
});

test('comandos que não fecham com a corrida são recusados', async () => {
  const { app, tick, player } = setup();
  const u = await player('a@x.com', 'gata');
  for (const inputs of ['lixo', [[5, 'x']], [[10, 'l'], [3, 'r']], [[99999, 'u']]]) {
    const run = await app.startRun(u);
    assert.ok('id' in run);
    tick(120_000);
    assert.deepEqual(await app.finishRun(u, run.id, { inputs }), { error: 'run-invalid' }, JSON.stringify(inputs));
  }
});

test('uma corrida só fecha uma vez', async () => {
  const { app, tick, player } = setup();
  const u = await player('a@x.com', 'gata');
  const run = await app.startRun(u);
  assert.ok('id' in run);
  const sim = new Sim({ seed: run.seed, tutorial: false });
  while (sim.phase !== 'over') sim.step();
  tick(60_000);
  assert.ok('rank' in (await app.finishRun(u, run.id, { inputs: [] })));
  assert.deepEqual(await app.finishRun(u, run.id, { inputs: [] }), { error: 'run-unknown' });
});

test('desafio do dia: mesma semente para todos, ranking próprio e dias seguidos', async () => {
  const { app, player, play, tick } = setup();
  const a = await player('a@x.com', 'gata');
  const b = await player('b@x.com', 'urubu');
  const ra = await play(a, 'desafio');
  const rb = await play(b, 'desafio');
  assert.equal(ra.run.seed, rb.run.seed);
  assert.ok('rank' in ra.r && 'rank' in rb.r);
  assert.ok(ra.r.rank.seed !== null);
  assert.equal(ra.r.streak, 1);
  const board = await app.leaderboard('seed', a);
  assert.equal(board.entries.length, 2);
  // amanhã de novo: dois dias seguidos
  tick(24 * 3600_000);
  const again = await play(a, 'desafio');
  assert.ok('streak' in again.r);
  assert.equal(again.r.streak, 2);
  assert.notEqual(again.run.seed, ra.run.seed, 'outro dia, outro percurso');
});

test('missões dão peixinhos e a lojinha cobra certo', async () => {
  const { app, store, player, play } = setup();
  const u = await player('a@x.com', 'gata');
  const { r } = await play(u);
  assert.ok('missions' in r);
  assert.equal(r.missions.length, 3);
  // "Faça N corridas" e afins: o andamento aparece no perfil
  const prof = await app.profile((await app.userOfSession(null)) ?? (await store.get(u.pk, u.sk) as User));
  assert.equal(prof.missions.length, 3);

  assert.deepEqual(await app.buy(u, 'chapeu-coroa'), { error: 'not-enough-fish' });
  assert.deepEqual(await app.buy(u, 'nada'), { error: 'item-unknown' });
  await store.update(u.pk, u.sk, { add: { fish: 600 } });
  const fresh = (await store.get(u.pk, u.sk)) as User;
  const before = (await app.profile(fresh)).wallet;
  const bought = await app.buy(fresh, 'chapeu-coroa');
  assert.ok('user' in bought);
  const after = await app.profile(bought.user);
  assert.equal(after.wallet, before - 500);
  assert.equal(after.look.chapeu, 'chapeu-coroa', 'comprou, já veste');
  assert.deepEqual(await app.buy(bought.user, 'chapeu-coroa'), { error: 'already-owned' });
  assert.deepEqual(await app.equip(bought.user, 'urubu-dourado'), { error: 'not-owned' });
  const back = await app.equip(bought.user, 'chapeu-nenhum');
  assert.ok('user' in back);
  assert.equal((await app.profile(back.user)).look.chapeu, 'chapeu-nenhum');
});

test('duas compras ao mesmo tempo não gastam o mesmo peixinho', async () => {
  const { app, store, player } = setup();
  const u = await player('a@x.com', 'gata');
  await store.update(u.pk, u.sk, { add: { fish: 300 } });
  const fresh = (await store.get(u.pk, u.sk)) as User;
  // 300 peixinhos dão para um urubu de 250, não para dois
  const [a, b] = await Promise.all([app.buy(fresh, 'urubu-marrom'), app.buy(fresh, 'urubu-azulado')]);
  const ok = [a, b].filter((x) => 'user' in x);
  assert.equal(ok.length, 1, JSON.stringify([a, b]));
  const end = (await store.get(u.pk, u.sk)) as User;
  assert.equal((await app.profile(end)).wallet, 50);
});

test('capacete da lojinha: compra um e a próxima corrida começa com ele', async () => {
  const { app, store, tick, player } = setup();
  const u = await player('a@x.com', 'gata');
  const none = await app.startRun(u, 'livre', true);
  assert.ok('id' in none);
  assert.equal(none.helmet, false, 'sem capacete comprado, corre sem');
  await store.update(u.pk, u.sk, { add: { fish: HELMET.price * (HELMET.max + 1) } });
  let cur = (await store.get(u.pk, u.sk)) as User;
  for (let i = 0; i < HELMET.max; i++) {
    const r = await app.buy(cur, HELMET.id);
    assert.ok('user' in r, JSON.stringify(r));
    cur = r.user;
  }
  assert.deepEqual(await app.buy(cur, HELMET.id), { error: 'helmet-full' });
  const prof = await app.profile(cur);
  assert.equal(prof.helmets, HELMET.max);
  assert.equal(prof.wallet, HELMET.price);

  // abre de capacete: gasta um, e o servidor refaz a corrida com ele
  const run = await app.startRun(cur, 'livre', true);
  assert.ok('id' in run);
  assert.equal(run.helmet, true);
  assert.equal(run.helmets, HELMET.max - 1);
  const sim = new Sim({ seed: run.seed, tutorial: false, helmet: true });
  while (sim.phase !== 'over') sim.step();
  tick((sim.steps / 60) * 1000 + 500);
  const r = await app.finishRun(cur, run.id, { inputs: [], tutorial: false });
  assert.ok('distance' in r, JSON.stringify(r));
  assert.equal(r.distance, sim.stats().distance);

  // sem pedir, não gasta
  const run2 = await app.startRun((await store.get(u.pk, u.sk)) as User, 'livre');
  assert.ok('id' in run2);
  assert.equal(run2.helmet, false);
  assert.equal(run2.helmets, HELMET.max - 1);
});
