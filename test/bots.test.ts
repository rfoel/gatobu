// Bots do ranking (server/bots.ts): sempre os mesmos para o mesmo dia, aparecendo ao longo do dia, e misturados
// com a gente no ranking e na posição.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp, validUsername } from '../server/app';
import { BOTS, botBoard, botDay } from '../server/bots';
import { MemoryStore } from '../server/memory-store';

const at = (iso: string) => Date.parse(iso);

test('nomes dos bots são nomes válidos e sem repetir', () => {
  for (const b of BOTS) assert.ok(validUsername(b.name), b.name);
  assert.equal(new Set(BOTS.map((b) => b.name.toLowerCase())).size, BOTS.length);
});

test('o dia de um bot é sempre o mesmo', () => {
  for (const b of BOTS) assert.deepEqual(botDay(b, '2026-12-03'), botDay({ ...b }, '2026-12-03'));
});

test('o ranking do dia enche ao longo do dia e nunca piora', () => {
  const day = '2026-12-03';
  let prev = new Map<string, number>();
  for (let h = 0; h < 24; h++) {
    const now = Date.parse(`${day}T${String(h).padStart(2, '0')}:30:00-03:00`);
    const cur = new Map(botBoard(`DAY#${day}`, now).map((e) => [e.username, e.distance]));
    for (const [name, d] of prev) assert.ok((cur.get(name) ?? 0) >= d, `${name} piorou às ${h}h`);
    prev = cur;
  }
  assert.ok(prev.size >= 8, `poucos bots no dia: ${prev.size}`);
  const seed = botBoard(`SEED#${day}`, Date.parse(`${day}T23:59:00-03:00`));
  assert.ok(seed.length >= 5, `poucos bots no desafio: ${seed.length}`);
  for (const e of seed) assert.ok(e.distance <= prev.get(e.username)!, 'o desafio também conta no Hoje');
  // antes do lançamento e no futuro, nada
  assert.equal(botBoard('DAY#2026-11-01', at('2026-11-01T20:00:00Z')).length, 0);
  assert.equal(botBoard('DAY#2026-12-04', at('2026-12-03T20:00:00Z')).length, 0);
});

test('bots entram no ranking e na posição; ninguém pega o nome de um bot', async () => {
  const clock = at('2026-12-03T23:00:00Z');
  const codes: string[] = [];
  const store = new MemoryStore();
  const app = createApp({ store, mailer: { sendLoginCode: async (_e, c) => void codes.push(c) }, now: () => clock, bots: true });
  await app.sendCode('a@x.com');
  const r = await app.login('a@x.com', codes.at(-1));
  assert.ok('session' in r);
  assert.deepEqual(await app.setUsername(r.user, BOTS[0].name.toUpperCase()), { error: 'name-taken' });

  const board = await app.leaderboard('day', null);
  assert.ok(board.entries.length > 0);
  assert.deepEqual(
    board.entries.map((e) => e.rank),
    board.entries.map((_, i) => i + 1),
  );
  for (let i = 1; i < board.entries.length; i++) assert.ok(board.entries[i - 1].distance >= board.entries[i].distance);

  // alguém no meio do ranking: a posição conta os bots na frente
  const named = await app.setUsername(r.user, 'gata');
  assert.ok('user' in named);
  const mid = board.entries[Math.floor(board.entries.length / 2)];
  const day = '2026-12-03';
  await store.put({ pk: `BEST#${named.user.id}`, sk: `DAY#${day}`, lb: `DAY#${day}`, rating: mid.distance * 1000 - 1, distance: mid.distance - 1, fish: 0, username: 'gata' });
  const mine = await app.leaderboard('day', named.user, 5);
  assert.equal(mine.entries.length, 5);
  assert.equal(mine.me?.rank, board.entries.filter((e) => e.distance >= mid.distance).length + 1);
});
