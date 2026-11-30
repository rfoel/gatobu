// Janelas do menu além da conta e do ranking: missões do dia, lojinha e ajustes. O mesmo papel de cupom.
import { track } from './analytics';
import { haptic } from './haptics';
import type { MissionView } from './missions';
import { ApiError, errorText } from './net';
import { DEFAULT_LOOK, HELMET, ITEMS, type Look, owns, type Slot, SLOTS } from './shop';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (n: number) => n.toLocaleString('pt-BR');

// ---------- ajustes ----------

export interface Settings {
  /** Botões de ← ↑ ↓ → na tela, além de arrastar. */
  pad: boolean;
  /** Menos tremida, sem piscar e sem animação nas placas. */
  calm: boolean;
  /** Entardecer e noite conforme a hora de Brasília (senão, sempre dia). */
  clock: boolean;
  /** Chuva em algumas corridas. */
  rain: boolean;
  /** Vibração nos gestos, poderes e batidas. */
  haptics: boolean;
}

const SETTINGS_KEY = 'gatobu:ajustes';

export function loadSettings(): Settings {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const base: Settings = { pad: false, calm, clock: true, rain: true, haptics: true };
  try {
    return { ...base, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') };
  } catch {
    return base;
  }
}

export function openSettings(cur: Settings, onChange: (s: Settings) => void) {
  const dlg = $<HTMLDialogElement>('dlg-ajustes');
  for (const key of ['pad', 'calm', 'clock', 'rain', 'haptics'] as const) {
    const box = dlg.querySelector<HTMLInputElement>(`input[name=${key}]`)!;
    box.checked = cur[key];
    box.onchange = () => {
      cur = { ...cur, [key]: box.checked };
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(cur));
      } catch {
        /* sem armazenamento: vale até fechar */
      }
      track('ajuste_mudou', { ajuste: key, ligado: box.checked });
      onChange(cur);
    };
  }
  dlg.showModal();
}

// ---------- missões ----------

export function openMissions(list: MissionView[], streak: number, loggedIn: boolean) {
  const ul = $('missoes-list');
  ul.innerHTML = list
    .map((m) => {
      const pct = Math.round((m.value / m.target) * 100);
      return `<li class="${m.done ? 'feita' : ''}">
        <p class="row"><span>${esc(m.text)}</span><b>${m.done ? '✓' : `+${m.reward}`}</b></p>
        <p class="barra"><i style="width:${pct}%"></i></p>
        <p class="andamento">${fmt(m.value)} de ${fmt(m.target)}</p>
      </li>`;
    })
    .join('');
  $('missoes-streak').textContent = streak > 0 ? `${streak} ${streak === 1 ? 'dia' : 'dias seguidos'} no desafio` : 'Jogue o desafio do dia para começar a sequência';
  $('missoes-login').hidden = loggedIn;
  track('missoes_abertas');
  $<HTMLDialogElement>('dlg-missoes').showModal();
}

// ---------- lojinha ----------

export interface ShopState {
  loggedIn: boolean;
  wallet: number;
  owned: string[];
  look: Look;
  helmets: number;
}

/**
 * Lojinha: uma aba por parte (lenço, óculos, chapéu, urubu). `act` compra ou veste e devolve o estado novo
 * (ou lança ApiError); `preview` mostra no urubu do menu.
 */
export function openShop(state: ShopState, act: (kind: 'buy' | 'equip', id: string) => Promise<ShopState>, preview: (look: Look) => void, login: () => void) {
  let slot: Slot = 'gato';
  const dlg = $<HTMLDialogElement>('dlg-loja');
  const render = () => {
    $('loja-wallet').textContent = state.loggedIn ? fmt(state.wallet) : '—';
    $('loja-abas').innerHTML = SLOTS.map((s) => `<button role="tab" data-slot="${s.slot}" aria-selected="${s.slot === slot}">${s.name}</button>`).join('');
    const look = state.loggedIn ? state.look : DEFAULT_LOOK;
    $('loja-list').innerHTML = ITEMS.filter((i) => i.slot === slot)
      .map((i) => {
        const mine = owns(state.owned, i.id);
        const using = look[slot] === i.id;
        const action = using ? '<b>usando</b>' : !state.loggedIn ? `<b>${i.price ? `${fmt(i.price)} 🐟` : 'grátis'}</b>` : mine ? `<button data-act="equip" data-id="${i.id}">vestir</button>` : `<button data-act="buy" data-id="${i.id}" ${state.wallet < i.price ? 'disabled' : ''}>${fmt(i.price)} 🐟</button>`;
        const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
        // pelagem e ouro: a cor com as listras e o claro (o ouro com o brilho no meio)
        const bg = !i.color ? '' : i.metal ? `linear-gradient(135deg, ${hex(i.shade!)}, ${hex(i.color)} 35%, ${hex(i.light!)} 50%, ${hex(i.color)} 65%, ${hex(i.shade!)})` : i.shade ? `linear-gradient(135deg, ${hex(i.light!)} 0 30%, ${hex(i.color)} 30% 70%, ${hex(i.shade)} 70%)` : hex(i.color);
        const swatch = bg ? `<span class="amostra" style="background:${bg}"></span>` : '<span class="amostra vazia"></span>';
        return `<li class="${using ? 'usando' : ''}">${swatch}<span class="nome">${esc(i.name)}</span>${action}</li>`;
      })
      .join('');
    const full = state.helmets >= HELMET.max;
    $('loja-capacetes').textContent = full ? 'vai na próxima corrida' : 'aguenta uma batida';
    $('loja-capacete-acao').innerHTML = !state.loggedIn || full ? `<b>${full ? 'é seu' : `${fmt(HELMET.price)} 🐟`}</b>` : `<button data-act="buy" data-id="${HELMET.id}" ${state.wallet < HELMET.price ? 'disabled' : ''}>${fmt(HELMET.price)} 🐟</button>`;
    $('loja-login').hidden = state.loggedIn;
    $('loja-erro').hidden = true;
  };
  $('loja-abas').onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-slot]');
    if (!b) return;
    slot = b.dataset.slot as Slot;
    render();
  };
  const onAct = async (e: MouseEvent) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
    if (!b || b.disabled) return;
    b.disabled = true;
    try {
      state = await act(b.dataset.act as 'buy' | 'equip', b.dataset.id!);
      preview(state.look);
      if (b.dataset.act === 'buy') {
        track('loja_comprou', { item: b.dataset.id! });
        haptic('win');
      }
      render();
    } catch (err) {
      const el = $('loja-erro');
      el.textContent = errorText(err instanceof ApiError ? err.code : 'error');
      el.hidden = false;
      b.disabled = false;
    }
  };
  $('loja-list').onclick = onAct;
  $('loja-capacete-acao').onclick = onAct;
  $('loja-login').onclick = () => {
    dlg.close();
    login();
  };
  render();
  track('loja_aberta');
  dlg.showModal();
}
