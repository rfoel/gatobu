// O cofre (src/cofre.ts): peixinhos, missões e lojinha guardados no navegador.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buy, type Cofre, equip, finishRun, openCofre } from '../src/cofre';
import { dailyMissions } from '../src/missions';
import { DEFAULT_LOOK, HELMET } from '../src/shop';
import type { RunStats } from '../src/sim';

const day = '2026-11-29';
const run = (o: Partial<RunStats> = {}): RunStats => ({ distance: 100, fish: 10, seconds: 10, obstacle: 'kombi', lane: 'meio', height: 'normal', under: 0, over: 0, buses: 0, saved: 0, powers: 0, ...o });
const ok = (r: Cofre | string): Cofre => {
  assert.equal(typeof r, 'object', `recusou: ${String(r)}`);
  return r as Cofre;
};

test('nada guardado, ou guardado estragado, vira um cofre vazio', () => {
  const empty = { wallet: 0, owned: [], look: DEFAULT_LOOK, helmets: 0, missions: null, streak: null };
  for (const bad of [null, undefined, 'x', 3, [], { wallet: -5, owned: 'a', look: 1, helmets: NaN, missions: {}, streak: 2 }]) assert.deepEqual(openCofre(bad), empty);
});

test('o que foi gravado volta igual', () => {
  let c = openCofre({ wallet: 1000 });
  c = ok(buy(c, 'gato-creme'));
  c = ok(buy(c, HELMET.id));
  c = finishRun(c, run(), 'desafio', day, day).cofre;
  assert.deepEqual(openCofre(JSON.parse(JSON.stringify(c))), c);
});

test('a corrida paga os peixinhos e cada missão paga uma vez só', () => {
  let c = openCofre(null);
  const big = run({ distance: 2000, fish: 200, under: 50, over: 50, buses: 50, saved: 5, powers: 5 });
  for (let i = 0; i < 6; i++) c = finishRun(c, big, 'desafio', day, day).cofre;
  const prizes = dailyMissions(day).reduce((sum, m) => sum + m.reward, 0);
  assert.equal(c.wallet, 6 * 200 + prizes);
  assert.equal(c.streak?.count, 1);
});

test('comprar desconta, já veste, e não vende duas vezes nem fiado', () => {
  const c = ok(buy(openCofre({ wallet: 130 }), 'gato-creme'));
  assert.equal(c.wallet, 10);
  assert.equal(c.look.gato, 'gato-creme');
  assert.equal(buy(c, 'gato-creme'), 'already-owned');
  assert.equal(buy(c, 'gato-cinza'), 'not-enough-fish');
  assert.equal(buy(c, 'nada'), 'item-unknown');
  assert.equal(equip(c, 'gato-cinza'), 'not-owned');
  assert.equal(ok(equip(c, 'gato-caramelo')).look.gato, 'gato-caramelo');
});

test('um capacete por vez', () => {
  const c = ok(buy(openCofre({ wallet: 400 }), HELMET.id));
  assert.deepEqual([c.wallet, c.helmets], [400 - HELMET.price, 1]);
  assert.equal(buy(c, HELMET.id), 'helmet-full');
});

test('visual de item que não é seu volta ao padrão', () => {
  assert.equal(openCofre({ look: { ...DEFAULT_LOOK, gato: 'gato-dourado' } }).look.gato, DEFAULT_LOOK.gato);
});
