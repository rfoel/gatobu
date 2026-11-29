// Regras do percurso (src/rules.ts): velocidade, semente e as fileiras.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Course, dailySeed, distanceAt, makeRng, speedAt, timeAt, TUTORIAL_ROWS, WARMUP } from '../src/rules';

test('distanceAt é a integral de speedAt', () => {
  // soma em passos de 1/60 s, como o jogo faz quadro a quadro
  let s = 0;
  const dt = 1 / 60;
  for (let t = 0; t < 400; t += dt) {
    s += speedAt(t) * dt;
    if (Math.abs(t - Math.round(t)) < dt / 2 && Math.round(t) % 50 === 0) assert.ok(Math.abs(s - distanceAt(t + dt)) < 2, `t=${t}: ${s} vs ${distanceAt(t + dt)}`);
  }
});

test('timeAt desfaz distanceAt', () => {
  for (const t of [0, 1, 30, 149.9, 150, 151, 300, 900]) assert.ok(Math.abs(timeAt(distanceAt(t)) - t) < 1e-6, `t=${t}`);
});

test('mesma semente, mesmo percurso', () => {
  const plan = (seed: number) => {
    const c = new Course(makeRng(seed));
    let d = 75;
    return Array.from({ length: 200 }, () => {
      const r = c.next(d);
      d += r.gap;
      return r;
    });
  };
  assert.deepEqual(plan(dailySeed('2026-11-29')), plan(dailySeed('2026-11-29')));
  assert.notDeepEqual(plan(dailySeed('2026-11-29')), plan(dailySeed('2026-11-30')));
});

test('nenhuma fileira fecha as três faixas e o começo é tranquilo', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const c = new Course(makeRng(seed));
    let d = 75;
    for (let i = 0; i < 400; i++) {
      const r = c.next(d);
      const used = r.kinds.filter(Boolean).length;
      const buses = r.kinds.filter((k) => k === 'onibus').length;
      // ônibus só se passa trocando de faixa: precisa sobrar uma faixa sem ônibus, e com as três ocupadas, só um
      assert.ok(buses < 3 && (used < 3 || buses <= 1), `semente ${seed}, fileira ${i}: ${r.kinds}`);
      assert.ok(r.gap > 10, `fileiras perto demais: ${r.gap}`);
      if (d < WARMUP) {
        assert.equal(used, 1, 'no começo, uma coisa por fileira');
        assert.ok(r.vz.every((v) => v === 0), 'no começo, nada andando');
      }
      if (r.power) assert.equal(r.kinds[r.pickupLane], null, 'poder só em faixa livre');
      d += r.gap;
    }
  }
});

test('tutorial: três fileiras com dica, depois o percurso normal', () => {
  const c = new Course(makeRng(7), true);
  let d = 75;
  const hints = [];
  for (let i = 0; i < 6; i++) {
    const r = c.next(d);
    hints.push(r.hint);
    d += r.gap;
  }
  assert.deepEqual(hints, ['lado', 'cima', 'baixo', null, null, null]);
  assert.equal(TUTORIAL_ROWS, 3);
});

test('capacete é raro: nada nos primeiros 2 km e longe um do outro', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const c = new Course(makeRng(seed));
    let d = 75;
    let last = -Infinity;
    for (let i = 0; i < 400; i++) {
      const r = c.next(d);
      if (r.power === 'capacete') {
        assert.ok(d > 2000, `semente ${seed}: capacete aos ${Math.round(d)} m`);
        assert.ok(i - last > 100, `semente ${seed}: dois capacetes a ${i - last} fileiras`);
        last = i;
      }
      d += r.gap;
    }
  }
});
