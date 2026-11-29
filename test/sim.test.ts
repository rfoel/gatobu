// A corrida sem desenho (src/sim.ts): mesma semente e mesmos comandos dão sempre o mesmo resultado.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { replay, Sim } from '../src/sim';
import { botRun } from './bot';

test('refazer com os mesmos comandos dá o mesmo resultado', () => {
  for (const seed of [1, 42, 2026, 99999]) {
    const sim = botRun({ seed, tutorial: false });
    assert.equal(sim.phase, 'over');
    assert.deepEqual(replay({ seed, tutorial: false }, sim.inputs, sim.steps + 10), sim.stats());
  }
});

test('o piloto automático passa do aquecimento e conta o que passou', () => {
  const sim = botRun({ seed: 7, tutorial: false });
  const s = sim.stats();
  assert.ok(s.distance > 260, `voou ${s.distance} m`);
  assert.ok(s.over + s.under + s.buses > 0);
});

test('sem comandos bate cedo, e no tutorial a dica espera (câmera lenta)', () => {
  const sim = new Sim({ seed: 3, tutorial: true });
  let slow = 0;
  while (sim.phase !== 'over') {
    sim.step();
    if (sim.timeScale < 0.5) slow++;
  }
  assert.ok(slow > 30, 'ficou em câmera lenta esperando o gesto');
  assert.equal(sim.stats().obstacle, 'onibus', 'a primeira fileira do tutorial é o ônibus no meio');
});

test('replay recusa corrida que não acaba no limite', () => {
  const sim = botRun({ seed: 5, tutorial: false });
  assert.equal(replay({ seed: 5, tutorial: false }, sim.inputs, Math.floor(sim.steps / 2)), null);
});

test('de capacete, a primeira batida não acaba a corrida', () => {
  const plain = new Sim({ seed: 3, tutorial: false });
  while (plain.phase !== 'over') plain.step();
  const sim = new Sim({ seed: 3, tutorial: false, helmet: true });
  assert.equal(sim.shield, true);
  while (sim.phase !== 'over') sim.step();
  assert.equal(sim.stats().saved, 1);
  assert.ok(sim.stats().distance > plain.stats().distance);
  assert.deepEqual(replay({ seed: 3, tutorial: false, helmet: true }, [], sim.steps + 10), sim.stats());
});
