// Eventos de uso no Pegada (analytics sem cookies; o script vem no <head> do index.html).
// O site no Pegada é o do rfoel.dev, junto com os outros jogos do play.rfoel.dev: por isso a prop `jogo`.
type Prop = string | number | boolean;

declare global {
  interface Window {
    pegada?: { track(name: string, props?: Record<string, Prop>): void };
  }
}

/** Manda um evento; sem o script (bloqueador, offline, dev sem rede) não faz nada. */
export function track(name: string, props?: Record<string, Prop | null | undefined>) {
  try {
    const clean: Record<string, Prop> = { jogo: 'gatobu' };
    for (const [k, v] of Object.entries(props ?? {})) if (v !== null && v !== undefined) clean[k] = v;
    window.pegada?.track(name, clean);
  } catch {
    // analytics nunca atrapalha o jogo
  }
}
