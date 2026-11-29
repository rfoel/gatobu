// Missões do dia e dias seguidos (src/missions.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyRun, currentStreak, dailyMissions, dayBefore, nextStreak } from '../src/missions';
import type { RunStats } from '../src/sim';

const run = (o: Partial<RunStats> = {}): RunStats => ({ distance: 100, fish: 10, seconds: 10, obstacle: 'kombi', lane: 'meio', height: 'normal', under: 1, over: 2, buses: 1, saved: 0, powers: 0, ...o });

test('três missões diferentes por dia, as mesmas para todos', () => {
  const a = dailyMissions('2026-11-29');
  assert.equal(a.length, 3);
  assert.equal(new Set(a.map((m) => m.stat)).size, 3);
  assert.deepEqual(a, dailyMissions('2026-11-29'));
});

test('andamento soma e o prêmio sai uma vez só', () => {
  const day = '2026-11-29';
  let p = null;
  let paid = 0;
  for (let i = 0; i < 40; i++) {
    const r = applyRun(p, day, run({ distance: 1200, fish: 50, under: 5, over: 10, buses: 4, saved: 1, powers: 1 }), 'desafio');
    p = r.progress;
    paid += r.completed.length;
  }
  assert.equal(paid, 3, 'cada missão paga uma vez');
  assert.equal(p!.done.length, 3);
  // outro dia começa do zero
  assert.deepEqual(applyRun(p, '2026-11-30', run(), 'livre').progress.day, '2026-11-30');
});

test('dias seguidos', () => {
  assert.equal(dayBefore('2026-03-01'), '2026-02-28');
  let s = nextStreak(null, '2026-11-28');
  s = nextStreak(s, '2026-11-28');
  assert.equal(s.count, 1);
  s = nextStreak(s, '2026-11-29');
  assert.equal(s.count, 2);
  assert.equal(currentStreak(s, '2026-11-30'), 2, 'ainda dá para continuar hoje');
  assert.equal(currentStreak(s, '2026-12-01'), 0, 'pulou um dia');
  assert.equal(nextStreak(s, '2026-12-01').count, 1);
});
