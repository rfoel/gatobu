// Eventos de uso no Pegada (analytics sem cookies; o script vem no <head> do index.html).
// Nada de dado pessoal nas props: nem e-mail, nem nome de usuário.
type Prop = string | number | boolean;

declare global {
  interface Window {
    pegada?: { track(name: string, props?: Record<string, Prop>): void };
  }
}

/** Manda um evento; sem o script (bloqueador, offline, dev sem rede) não faz nada. */
export function track(name: string, props?: Record<string, Prop | null | undefined>) {
  try {
    const clean: Record<string, Prop> = {};
    for (const [k, v] of Object.entries(props ?? {})) if (v !== null && v !== undefined) clean[k] = v;
    window.pegada?.track(name, clean);
  } catch {
    // analytics nunca atrapalha o jogo
  }
}
