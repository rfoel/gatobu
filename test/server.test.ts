// Corridas e ranking (server/app.ts) com o armazenamento em memória.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp, maxDistance, type User } from '../server/app';
import { MemoryStore } from '../server/memory-store';
import { distanceAt } from '../src/rules';

function setup() {
  let clock = Date.parse('2026-11-29T15:00:00Z');
  const codes: string[] = [];
  const app = createApp({
    store: new MemoryStore(),
    mailer: { sendLoginCode: async (_e, code) => void codes.push(code) },
    now: () => clock,
  });
  const tick = (ms: number) => (clock += ms);
  async function player(email: string, name: string): Promise<User> {
    await app.sendCode(email);
    const r = await app.login(email, codes.at(-1));
    assert.ok('session' in r);
    const u = await app.setUsername(r.user, name);
    assert.ok('user' in u);
    return u.user;
  }
  return { app, tick, player };
}

test('maxDistance é a mesma conta do jogo', () => {
  for (const t of [0, 10, 150, 400]) assert.equal(maxDistance(t), distanceAt(t));
});

test('corrida possível entra no ranking; impossível é recusada', async () => {
  const { app, tick, player } = setup();
  const u = await player('a@x.com', 'gata');
  const run = await app.startRun(u);
  assert.ok('id' in run);
  tick(60_000);
  const ok = await app.finishRun(u, run.id, Math.floor(distanceAt(60)), 40);
  assert.ok('rank' in ok);
  assert.equal(ok.rank.all, 1);
  assert.equal(ok.rank.seed, null, 'corrida livre não entra no desafio');

  const fast = await app.startRun(u);
  assert.ok('id' in fast);
  tick(10_000);
  assert.deepEqual(await app.finishRun(u, fast.id, 2000, 0), { error: 'run-invalid' });
});

test('uma corrida só fecha uma vez', async () => {
  const { app, tick, player } = setup();
  const u = await player('a@x.com', 'gata');
  const run = await app.startRun(u);
  assert.ok('id' in run);
  tick(20_000);
  assert.ok('rank' in (await app.finishRun(u, run.id, 200, 5)));
  assert.deepEqual(await app.finishRun(u, run.id, 200, 5), { error: 'run-unknown' });
});

test('desafio do dia tem ranking próprio, do dia em que a corrida começou', async () => {
  const { app, tick, player } = setup();
  const a = await player('a@x.com', 'gata');
  const b = await player('b@x.com', 'urubu');
  for (const [u, meters] of [
    [a, 300],
    [b, 500],
  ] as const) {
    const run = await app.startRun(u, 'desafio');
    assert.ok('id' in run);
    assert.equal(run.day, '2026-11-29');
    tick(40_000);
    const r = await app.finishRun(u, run.id, meters, 10);
    assert.ok('rank' in r);
    assert.ok(r.rank.seed !== null);
  }
  const board = await app.leaderboard('seed', a);
  assert.equal(board.board, 'seed');
  assert.deepEqual(
    board.entries.map((e) => [e.username, e.distance, !!e.me]),
    [
      ['urubu', 500, false],
      ['gata', 300, true],
    ],
  );
  // o desafio também conta no ranking de hoje e no geral
  assert.equal((await app.leaderboard('day', null)).entries.length, 2);
  assert.equal((await app.leaderboard('all', null)).entries.length, 2);
});
