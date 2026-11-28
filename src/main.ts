import './style.css';
import { Account } from './account';
import { Sound } from './audio';
import { track } from './analytics';
import { api, ApiError, errorText } from './net';
import { paperDataURL } from './textures';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const BEST_KEY = 'gatobu:best';

interface Best {
  distance: number;
  fish: number;
}
function loadBest(): Best {
  try {
    const b = JSON.parse(localStorage.getItem(BEST_KEY) ?? 'null');
    if (b && typeof b.distance === 'number') return b;
  } catch {
    /* sem armazenamento */
  }
  return { distance: 0, fish: 0 };
}
function saveBest(b: Best) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(b));
  } catch {
    /* sem armazenamento */
  }
}

const SOUND_ON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
const SOUND_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';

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
  let best = loadBest();
  const showBest = () => {
    $('best').textContent = best.distance.toLocaleString('pt-BR');
    $('best-fish').textContent = best.fish.toLocaleString('pt-BR');
    $('best-line').hidden = best.distance === 0;
    const d = new Date();
    $('menu-date').textContent = `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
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
      saveBest(best);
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

  let toastTimer = 0;
  const toast = (text: string) => {
    const t = $('toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => t.classList.remove('show'), 800);
  };

  const game = new Game($('stage'), sound, {
    onFish(n) {
      $('fish').textContent = String(n);
      const p = $('fish-tag');
      p.classList.remove('pop');
      void p.offsetWidth;
      p.classList.add('pop');
    },
    onStumble() {
      toast(['Opa!', 'Eita!', 'Quase!', 'Cuidado!'][Math.floor(Math.random() * 4)]);
    },
    onMagnet(left, total) {
      $('magnet').hidden = left <= 0;
      $('magnet-bar').style.width = `${(left / total) * 100}%`;
    },
    onOver(stats) {
      sound.stopMusic();
      $('hud').hidden = true;
      $('magnet').hidden = true;
      const record = stats.distance > best.distance;
      if (record || stats.fish > best.fish) {
        best = { distance: Math.max(best.distance, stats.distance), fish: Math.max(best.fish, stats.fish) };
        saveBest(best);
      }
      $('over-title').textContent = ['Bateu!', 'Vixe!', 'Eita!', 'Deu ruim!'][Math.floor(Math.random() * 4)];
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
        recorde: record,
        logado: account.ranked,
      });
      for (const id of ['over-rank-line', 'over-rank-day', 'over-rank-all', 'over-rank-note']) $(id).hidden = true;
      $('over-login').hidden = !account.online || account.ranked;
      $('over').hidden = false;
      $('again').focus();
      void submitRun(stats.distance, stats.fish);
    },
  });

  if (import.meta.env.DEV) (window as unknown as { gatobu: unknown }).gatobu = game;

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
      void account.refresh();
    } catch (e) {
      note.textContent = errorText(e instanceof ApiError ? e.code : 'error');
      note.hidden = false;
    }
  }

  const play = () => {
    track('corrida_iniciada', { de_novo: game.phase === 'over', logado: account.ranked });
    sound.unlock();
    run = account.ranked ? api.startRun().then((r) => r.id, () => null) : null;
    sound.start();
    sound.startMusic();
    $('menu').hidden = true;
    $('over').hidden = true;
    $('paused').hidden = true;
    $('hud').hidden = false;
    game.start();
  };
  const pause = (on: boolean) => {
    if (game.phase !== 'play') return;
    game.paused = on;
    if (on) {
      $('pause-dist').textContent = `${game.distance.toLocaleString('pt-BR')} m`;
      $('pause-fish').textContent = $('fish').textContent;
    }
    $('paused').hidden = !on;
    if (on) sound.stopMusic();
    else sound.startMusic();
  };
  const toMenu = () => {
    game.toMenu();
    sound.stopMusic();
    $('paused').hidden = true;
    $('over').hidden = true;
    $('hud').hidden = true;
    $('magnet').hidden = true;
    $('menu').hidden = false;
    showBest();
  };

  $('play').onclick = play;
  $('again').onclick = play;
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
        e.preventDefault();
        play();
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
  let start: { x: number; y: number; id: number } | null = null;
  const stage = $('stage');
  stage.addEventListener('pointerdown', (e) => {
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  stage.addEventListener('pointermove', (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x,
      dy = e.clientY - start.y;
    if (Math.hypot(dx, dy) < 26) return;
    if (Math.abs(dx) > Math.abs(dy)) game.move(dx < 0 ? -1 : 1);
    else if (dy < 0) game.up();
    else game.down();
    start = null;
  });
  const end = () => (start = null);
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause(true);
  });

  // ---------- laço ----------
  let last = performance.now();
  let shownDist = -1;
  const loop = (now: number) => {
    const dt = (now - last) / 1000;
    last = now;
    game.frame(dt);
    if (game.phase === 'play' && game.distance !== shownDist) {
      shownDist = game.distance;
      $('dist').textContent = String(shownDist);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

void boot();
