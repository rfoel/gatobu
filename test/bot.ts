// Piloto automático para os testes: olha a fileira que vem chegando na faixa e faz o gesto que passa por ela.
// Não é perfeito (e nem precisa): serve para gerar corridas de verdade, com comandos, para o servidor refazer.
import { OVER, UNDER } from '../src/rules';
import { Sim, type SimOptions } from '../src/sim';

/** Joga por até `steer` passos (40 s); depois larga o controle e espera bater. */
export function botRun(opts: SimOptions, steer = 60 * 40): Sim {
  const sim = new Sim(opts);
  while (sim.phase !== 'over') {
    if (sim.steps >= steer) {
      sim.step();
      continue;
    }
    const ahead = (lane: number, within: number) => sim.obstacles.filter((o) => o.lane === lane && o.s - o.len / 2 - sim.travel > -1 && o.s - o.len / 2 - sim.travel < within);
    const mine = ahead(sim.lane, sim.speed * 0.9);
    if (mine.length) {
      const o = mine[0];
      const gap = o.s - o.len / 2 - sim.travel;
      if (o.kind === 'onibus' || gap > sim.speed * 0.45) {
        // troca para uma faixa vizinha sem ônibus perto
        const free = [sim.lane - 1, sim.lane + 1].filter((l) => l >= 0 && l <= 2 && !ahead(l, sim.speed * 0.9).some((x) => x.kind === 'onibus'));
        if (o.kind === 'onibus' && free.length) sim.input(free[0] < sim.lane ? 'l' : 'r');
      } else if (OVER.includes(o.kind) && sim.targetY < 3) sim.input('u');
      else if (UNDER.includes(o.kind) && sim.targetY > 1) sim.input('d');
    }
    sim.step();
  }
  return sim;
}
