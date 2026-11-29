import './style.css';
import { Account } from './account';
import { Sound } from './audio';
import { track } from './analytics';
import { api, ApiError, errorText } from './net';
import { dailySeed, dayKey, type Hint } from './rules';
import { paperDataURL } from './textures';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const fmt = (n: number) => n.toLocaleString('pt-BR');
const BEST_KEY = 'gatobu:best';
/** Já passou pelo tutorial (as três fileiras que ensinam os gestos). */
const TUTORIAL_KEY = 'gatobu:tutorial';
/** Melhor corrida no desafio de hoje, neste navegador. */
const DAILY_KEY = 'gatobu:desafio';

type Mode = 'livre' | 'desafio';

function load<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null; /* sem armazenamento */
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* sem armazenamento */
  }
}

interface Best {
  distance: number;
  fish: number;
}
function loadBest(): Best {
  const b = load<Best>(BEST_KEY);
  return b && typeof b.distance === 'number' ? b : { distance: 0, fish: 0 };
}
interface DailyBest extends Best {
  day: string;
}

/** Vibra o celular (Android; no iPhone o navegador não deixa e não acontece nada). */
function buzz(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* sem vibração */
  }
}

const SOUND_ON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
const SOUND_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';

/** Dicas do tutorial: no celular fala do gesto, no computador da tecla. */
const HINTS: Record<Hint, { arrow: string; touch: string; keys: string }> = {
  lado: { arrow: '← →', touch: 'Arraste para o lado', keys: '← → troca de faixa' },
  cima: { arrow: '↑', touch: 'Arraste para cima', keys: '↑ para subir' },
  baixo: { arrow: '↓', touch: 'Arraste para baixo', keys: '↓ para o rasante' },
};

async function fontsReady() {
  // as fachadas e faixas são desenhadas em canvas com as fontes do site: espera elas chegarem (sem travar)
  const loads = ['26px "Young Serif"', '800 26px "Barlow Condensed"'].map((f) => document.fonts.load(f));
  await Promise.race([Promise.all(loads), new Promise((r) => setTimeout(r, 2500))]);
}

async function boot() {
  $('paper').style.backgroundImage = `url(${paperDataURL()})`;
  await fontsReady();
  const { Game } = await import('./game');
  const sound = new Sound();
  const coarse = matchMedia('(pointer: coarse)').matches;
  let best = loadBest();
  const dailyBest = (): DailyBest | null => {
    const d = load<DailyBest>(DAILY_KEY);
    return d && d.day === dayKey(Date.now()) ? d : null;
  };
  const showBest = () => {
    $('best').textContent = fmt(best.distance);
    $('best-fish').textContent = fmt(best.fish);
    $('best-line').hidden = best.distance === 0;
    const d = new Date();
    $('menu-date').textContent = `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
    const daily = dailyBest();
    $('daily-best').textContent = daily ? `· ${fmt(daily.distance)} m` : '';
  };
  showBest();

  // ---------- conta e ranking ----------
  const account = new Account(() => {
    const btn = $('account-btn');
    btn.hidden = !account.online;
    btn.textContent = account.user?.username ?? (account.user ? 'Escolher nome' : 'Entrar');
    btn.classList.toggle('logado', !!account.user?.username);
    $('ranking-btn').hidden = !account.online;
    // o recorde da conta vale mais que o deste navegador
    const srv = account.user?.best;
    if (srv && srv.distance > best.distance) {
      best = { distance: srv.distance, fish: Math.max(best.fish, srv.fish) };
      save(BEST_KEY, best);
      showBest();
    }
  });
  void account.init();
  $('account-btn').onclick = () => (account.user?.username ? account.openAccount() : account.openLogin());
  $('ranking-btn').onclick = () => {
    track('ranking_aberto');
    account.openRanking();
  };
  /** Corrida aberta no servidor (só com conta): fecha no fim, com a distância e os peixinhos. */
  let run: Promise<string | null> | null = null;
  /** Modo da corrida de agora (o "De novo" repete) e o dia em que ela começou. */
  let mode: Mode = 'livre';
  let runDay = '';
  let tutorial = false;
  let last: { distance: number; fish: number } | null = null;

  let toastTimer = 0;
  const toast = (text: string, ms = 800) => {
    const t = $('toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => t.classList.remove('show'), ms);
  };
  const showHint = (h: Hint | null) => {
    const el = $('hint');
    el.hidden = !h;
    if (!h) return;
    el.dataset.hint = h;
    $('hint-arrow').textContent = HINTS[h].arrow;
    $('hint-text').textContent = coarse ? HINTS[h].touch : HINTS[h].keys;
  };
  const dayLabel = (day: string) => day.slice(8, 10) + '/' + day.slice(5, 7);

  const game = new Game($('stage'), sound, {
    onFish(n) {
      $('fish').textContent = String(n);
      const p = $('fish-tag');
      p.classList.remove('pop');
      void p.offsetWidth;
      p.classList.add('pop');
    },
    onStumble() {
      buzz(40);
      toast(['Opa!', 'Eita!', 'Quase!', 'Cuidado!'][Math.floor(Math.random() * 4)]);
    },
    onCrash() {
      buzz([70, 50, 140]);
    },
    onMagnet(left, total) {
      $('magnet').hidden = left <= 0;
      $('magnet-bar').style.width = `${(left / total) * 100}%`;
    },
    onShield(on) {
      $('shield').hidden = !on;
      if (on && game.phase === 'play') toast('Capacete!');
    },
    onSaved() {
      buzz(60);
      toast('Salvou!');
    },
    onHint: showHint,
    onTutorialDone() {
      tutorial = false;
      save(TUTORIAL_KEY, true);
      track('tutorial_concluido');
      toast('Agora é com você!', 1300);
    },
    onOver(stats) {
      sound.stopMusic();
      $('hud').hidden = true;
      $('magnet').hidden = true;
      $('shield').hidden = true;
      showHint(null);
      last = stats;
      const record = stats.distance > best.distance;
      if (record || stats.fish > best.fish) {
        best = { distance: Math.max(best.distance, stats.distance), fish: Math.max(best.fish, stats.fish) };
        save(BEST_KEY, best);
      }
      if (mode === 'desafio') {
        const d = dailyBest();
        if (!d || d.day !== runDay || stats.distance > d.distance) save(DAILY_KEY, { day: runDay, distance: stats.distance, fish: stats.fish });
      }
      $('over-title').textContent = ['Bateu!', 'Vixe!', 'Eita!', 'Deu ruim!'][Math.floor(Math.random() * 4)];
      $('over-sub').textContent = mode === 'desafio' ? `desafio do dia ${dayLabel(runDay)}` : 'cupom não fiscal';
      $('over-dist').textContent = `${stats.distance} m`;
      $('over-fish').textContent = String(stats.fish);
      $('over-best').textContent = `${best.distance} m`;
      const d = new Date();
      $('over-date').textContent = `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
      $('over-record').hidden = !record;
      track('corrida_terminada', {
        metros: stats.distance,
        peixinhos: stats.fish,
        segundos: stats.seconds,
        obstaculo: stats.obstacle,
        faixa: stats.lane,
        altura: stats.height,
        modo: mode,
        tutorial,
        recorde: record,
        logado: account.ranked,
      });
      for (const id of ['over-rank-line', 'over-rank-day', 'over-rank-all', 'over-rank-seed', 'over-rank-note']) $(id).hidden = true;
      $('over-login').hidden = !account.online || account.ranked;
      $('over').hidden = false;
      $('again').focus();
      void submitRun(stats.distance, stats.fish);
    },
  });

  if (import.meta.env.DEV) (window as unknown as { gatobu: unknown }).gatobu = game;
  track('jogo_carregado', { ms: Math.round(performance.now()), toque: coarse });

  const renderSound = () => ($('btn-sound').innerHTML = sound.muted ? SOUND_OFF : SOUND_ON);
  renderSound();

  async function submitRun(distance: number, fish: number) {
    const pending = run;
    run = null;
    const id = pending && (await pending);
    if (!id) return;
    const note = $('over-rank-note');
    $('over-rank-line').hidden = false;
    try {
      const r = await api.finishRun(id, distance, fish);
      const show = (el: string, rank: number | null, isBest: boolean) => {
        $(el).hidden = rank === null;
        $(el).querySelector('b')!.textContent = rank === null ? '' : `#${rank}${isBest ? ' novo' : ''}`;
      };
      show('over-rank-day', r.rank.day, r.best.day);
      show('over-rank-all', r.rank.all, r.best.all);
      show('over-rank-seed', r.rank.seed, r.best.seed);
      void account.refresh();
    } catch (e) {
      note.textContent = errorText(e instanceof ApiError ? e.code : 'error');
      note.hidden = false;
    }
  }

  /** Manda o resultado pelo menu de compartilhar do aparelho (ou copia, onde não tem). */
  async function share() {
    if (!last) return;
    const url = `${location.origin}/`;
    const where = mode === 'desafio' ? ` no desafio do dia (${dayLabel(runDay)})` : '';
    const text = `Voei ${fmt(last.distance)} m montado no urubu${where} e peguei ${fmt(last.fish)} peixinhos no Gatobu. Consegue mais?`;
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(`${text} ${url}`);
        toast('Copiado!');
        track('compartilhou', { metodo: 'copiado', modo: mode });
      } catch {
        toast('Não deu para copiar');
      }
    };
    if (!navigator.share) return copy();
    try {
      await navigator.share({ title: 'Gatobu', text, url });
      track('compartilhou', { metodo: 'nativo', modo: mode });
    } catch (e) {
      // cancelar o menu não é erro; outra falha (navegador sem permissão) cai na cópia
      if ((e as DOMException).name !== 'AbortError') await copy();
    }
  }

  const play = (m: Mode = mode) => {
    mode = m;
    runDay = dayKey(Date.now());
    tutorial = m === 'livre' && !load<boolean>(TUTORIAL_KEY);
    track('corrida_iniciada', { de_novo: game.phase === 'over', logado: account.ranked, modo: m, tutorial });
    sound.unlock();
    run = account.ranked ? api.startRun(m).then((r) => r.id, () => null) : null;
    sound.start();
    sound.startMusic();
    $('menu').hidden = true;
    $('over').hidden = true;
    $('paused').hidden = true;
    $('hud').hidden = false;
    // o desafio do dia tem a mesma semente para todos; a corrida livre, uma qualquer
    game.start({ seed: m === 'desafio' ? dailySeed(runDay) : Math.floor(Math.random() * 2 ** 32), tutorial });
  };
  const pause = (on: boolean) => {
    if (game.phase !== 'play') return;
    game.paused = on;
    if (on) {
      $('pause-dist').textContent = `${fmt(game.distance)} m`;
      $('pause-fish').textContent = $('fish').textContent;
    }
    $('paused').hidden = !on;
    if (on) sound.stopMusic();
    else sound.startMusic();
  };
  const toMenu = () => {
    game.toMenu();
    sound.stopMusic();
    showHint(null);
    $('paused').hidden = true;
    $('over').hidden = true;
    $('hud').hidden = true;
    $('magnet').hidden = true;
    $('shield').hidden = true;
    $('menu').hidden = false;
    showBest();
  };

  $('play').onclick = () => play('livre');
  $('daily-btn').onclick = () => play('desafio');
  $('again').onclick = () => play();
  $('share').onclick = () => void share();
  $('over-login').onclick = () => account.openLogin(() => ($('over-login').hidden = true));
  $('menu-btn').onclick = toMenu;
  $('quit').onclick = toMenu;
  $('resume').onclick = () => pause(false);
  $('btn-pause').onclick = () => pause(true);
  $('btn-sound').onclick = () => {
    sound.unlock();
    sound.setMuted(!sound.muted);
    renderSound();
  };

  // ---------- teclado ----------
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    // com uma janela aberta (entrar, ranking) o teclado é dela
    if (document.querySelector('dialog[open]')) return;
    const k = e.key.toLowerCase();
    if (game.phase === 'menu' || game.phase === 'over') {
      if (k === 'enter' || k === ' ') {
        // com um botão em foco, o Enter é dele (o navegador já clica)
        if (k === 'enter' && document.activeElement instanceof HTMLButtonElement) return;
        e.preventDefault();
        play(game.phase === 'menu' ? 'livre' : mode);
      }
      return;
    }
    if (k === 'escape' || k === 'p') return pause(!game.paused);
    if (game.paused) return;
    if (k === 'arrowleft' || k === 'a') game.move(-1);
    else if (k === 'arrowright' || k === 'd') game.move(1);
    else if (k === 'arrowup' || k === 'w' || k === ' ') game.up();
    else if (k === 'arrowdown' || k === 's') game.down();
    else return;
    e.preventDefault();
  });

  // ---------- toque: arrastar para o lado, para cima ou para baixo ----------
  // Na janela toda (não só no palco): um gesto que começa em cima do placar também vale. Só os botões e as
  // janelas ficam de fora.
  let start: { x: number; y: number; id: number } | null = null;
  const SWIPE = 22;
  const FLICK = 12;
  const swipe = (dx: number, dy: number) => {
    if (Math.abs(dx) > Math.abs(dy)) game.move(dx < 0 ? -1 : 1);
    else if (dy < 0) game.up();
    else game.down();
    start = null;
  };
  window.addEventListener('pointerdown', (e) => {
    if (game.phase !== 'play' || (e.target as Element).closest('button, dialog, input')) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  window.addEventListener('pointermove', (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x,
      dy = e.clientY - start.y;
    if (Math.hypot(dx, dy) >= SWIPE) swipe(dx, dy);
  });
  // gesto rápido e curto, que acabou antes de chegar no limite do pointermove
  window.addEventListener('pointerup', (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x,
      dy = e.clientY - start.y;
    if (Math.hypot(dx, dy) >= FLICK) swipe(dx, dy);
    start = null;
  });
  window.addEventListener('pointercancel', () => (start = null));

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause(true);
  });

  // ---------- laço ----------
  let before = performance.now();
  let shownDist = -1;
  const loop = (now: number) => {
    const dt = (now - before) / 1000;
    before = now;
    game.frame(dt);
    if (game.phase === 'play' && game.distance !== shownDist) {
      shownDist = game.distance;
      $('dist').textContent = String(shownDist);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

boot().catch((e: unknown) => {
  // sem WebGL ou com o navegador muito velho: avisa em vez de deixar a tela azul parada
  track('erro_ao_carregar', { erro: String((e as Error)?.message ?? e).slice(0, 100) });
  const p = document.createElement('p');
  p.className = 'falha';
  p.textContent = 'Não deu para abrir o jogo neste navegador. Tente atualizar a página ou usar outro navegador.';
  document.body.appendChild(p);
});
