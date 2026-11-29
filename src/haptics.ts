// Vibração (web-haptics): no Android usa a vibração do navegador; no iPhone, onde o Safari não deixa vibrar, a
// biblioteca clica num interruptor escondido (<input switch>, iOS 18+), que dá um toque. No computador não faz nada.
import { WebHaptics } from 'web-haptics';

export type Haptic = 'move' | 'blocked' | 'power' | 'stumble' | 'saved' | 'crash' | 'win';

/** Cada momento do jogo, com um padrão da biblioteca. */
const PATTERN: Record<Haptic, string> = {
  move: 'selection',
  blocked: 'rigid',
  power: 'success',
  stumble: 'warning',
  saved: 'heavy',
  crash: 'error',
  win: 'success',
};

let haptics: WebHaptics | null = null;
let enabled = true;

export function setHaptics(on: boolean) {
  enabled = on;
  if (!on) haptics?.cancel();
}

export function haptic(kind: Haptic) {
  if (!enabled) return;
  try {
    haptics ??= new WebHaptics();
    void haptics.trigger(PATTERN[kind]).catch(() => {});
  } catch {
    /* sem vibração: o jogo segue */
  }
}
