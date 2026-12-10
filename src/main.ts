import './style.css';
import { Account } from './account';
import { track } from './analytics';
import { Sound } from './audio';
import type { RunRecord, TimeOfDay } from './game';
import { applyRun, currentStreak, type MissionProgress, nextStreak, type Streak, viewMissions } from './missions';
import { api, ApiError, errorText, type RunResult } from './net';
import { loadSettings, openMissions, openSettings, openShop, type Settings, type ShopState } from './panels';
import { haptic, setHaptics } from './haptics';
import { paperDataURL } from './paper';
import { dailySeed, dayKey, type Hint } from './rules';
import { cardImage } from './share';
import { cleanLook, DEFAULT_LOOK, ITEMS, type Look } from './shop';
import type { RunStats } from './sim';
import { isThemeId, THEME_IDS, THEMES } from './themes';

// o 3D (three.js) começa a baixar já, enquanto o menu e as fontes chegam
const gameModule = import('./game');

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const fmt = (n: number) => n.toLocaleString('pt-BR');
const BEST_KEY = 'gatobu:best';
/** Já passou pelo tutorial (as três fileiras que ensinam os gestos). */
const TUTORIAL_KEY = 'gatobu:tutorial';
/** Melhor corrida no desafio de hoje, neste navegador. */
const DAILY_KEY = 'gatobu:desafio';
/** Missões e dias seguidos de quem joga sem conta (com conta, vale o que o servidor guarda). */
const MISSIONS_KEY = 'gatobu:missoes';
const STREAK_KEY = 'gatobu:sequencia';
const THEME_KEY = 'gatobu:fase';
/** O evento veio de dentro do widget de feedback do Pegada (Shadow DOM: o alvo é o host). */
const inFeedback = (t: EventTarget | null) => t instanceof Element && !!t.closest('[data-pegada-feedback]');
const LOOK_KEY = 'gatobu:visual';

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


const withTimeout = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new ApiError('offline')), ms))]);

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
  // (Luckiest Guy é a do logo e dos botões do menu: sem ela, a tela de abertura sairia com a fonte errada)
  const loads = ['26px "Young Serif"', '800 26px "Barlow Condensed"', '26px "Luckiest Guy"'].map((f) => document.fonts.load(f));
  await Promise.race([Promise.all(loads), new Promise((r) => setTimeout(r, 2500))]);
}

async function boot() {
  $('paper').style.backgroundImage = `url(${paperDataURL()})`;
  let settings: Settings = loadSettings();
  setHaptics(settings.haptics);
  document.documentElement.classList.toggle('calmo', settings.calm);
  const [{ Game, timeOfDayNow }] = await Promise.all([gameModule, fontsReady()]);
  const sound = new Sound();
  const coarse = matchMedia('(pointer: coarse)').matches;
  const today = () => dayKey(Date.now());
  let best = loadBest();
  const dailyBest = (): DailyBest | null => {
    const d = load<DailyBest>(DAILY_KEY);
    return d && d.day === today() ? d : null;
  };
  const localMissions = () => load<MissionProgress>(MISSIONS_KEY);
  const localStreak = () => currentStreak(load<Streak>(STREAK_KEY), today());
  const streakNow = () => (account.ranked ? (account.user?.streak ?? 0) : localStreak());
  const showBest = () => {
    $('best').textContent = fmt(best.distance);
    $('best-fish').textContent = fmt(best.fish);
    $('best-line').hidden = best.distance === 0;
    const d = new Date();
    $('menu-date').textContent = `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
    const daily = dailyBest();
    const streak = streakNow();
    $('daily-best').textContent = [daily ? `${fmt(daily.distance)} m` : '', streak > 1 ? `${streak} dias` : ''].filter(Boolean).map((t) => `· ${t}`).join(' ');
  };

  /** Capacete comprado na lojinha (sem conta, nenhum): a próxima corrida começa com ele. */
  const helmetsLeft = () => (account.ranked ? (account.user?.helmets ?? 0) : 0);

  // ---------- visual (lojinha) ----------
  const allIds = ITEMS.map((i) => i.id);
  let look: Look = cleanLook(load<Look>(LOOK_KEY), allIds);
  const setLook = (l: Look) => {
    if (JSON.stringify(l) === JSON.stringify(look)) return;
    look = l;
    save(LOOK_KEY, l);
    game.setLook(l);
  };

  // ---------- conta e ranking ----------
  const account = new Account(() => {
    const btn = $('account-btn');
    btn.hidden = !account.online;
    syncFeedbackEmail();
    btn.textContent = account.user?.username ?? (account.user ? 'Escolher nome' : 'Entrar');
    btn.classList.toggle('logado', !!account.user?.username);
    $('ranking-btn').hidden = !account.online;
    // o recorde da conta vale mais que o deste navegador
    const srv = account.user?.best;
    if (srv && srv.distance > best.distance) {
      best = { distance: srv.distance, fish: Math.max(best.fish, srv.fish) };
      save(BEST_KEY, best);
    }
    // o visual é o da conta; saiu da conta, volta ao padrão
    if (account.user) setLook(account.user.look);
    else if (account.online) setLook(cleanLook(look, []));
    showBest();
  });
  $('account-btn').onclick = () => (account.user?.username ? account.openAccount() : account.openLogin());
  $('ranking-btn').onclick = () => {
    track('ranking_aberto');
    account.openRanking();
  };

  /** Corrida aberta no servidor (só com conta): o id e o dia em que começou. */
  let runId: string | null = null;
  /** Modo da corrida de agora (o "De novo" repete) e o dia em que ela começou. */
  let mode: Mode = 'livre';
  let runDay = '';
  let tutorial = false;
  let last: (RunStats & { record: boolean }) | null = null;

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
    $('hint-text').textContent = coarse && !settings.pad ? HINTS[h].touch : HINTS[h].keys;
  };
  const dayLabel = (day: string) => day.slice(8, 10) + '/' + day.slice(5, 7);
  const showMissionLines = (lines: string[]) => {
    const el = $('over-missions');
    el.innerHTML = lines.map((l) => `<p>${l.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)}</p>`).join('');
    el.hidden = !lines.length;
  };

  const game = new Game(
    $('stage'),
    sound,
    {
      onFish(n) {
        $('fish').textContent = String(n);
        const p = $('fish-tag');
        p.classList.remove('pop');
        void p.offsetWidth;
        p.classList.add('pop');
      },
      onMove: (ok) => haptic(ok ? 'move' : 'blocked'),
      onPower: () => haptic('power'),
      onStumble() {
        haptic('stumble');
        toast(['Opa!', 'Eita!', 'Quase!', 'Cuidado!'][Math.floor(Math.random() * 4)]);
      },
      onCrash() {
        haptic('crash');
        $('pad').hidden = true;
      },
      onMagnet(left, total) {
        $('magnet').hidden = left <= 0;
        $('magnet-bar').style.width = `${(left / total) * 100}%`;
      },
      onShield(on) {
        $('shield').hidden = !on;
        if (on) toast('Capacete!');
      },
      onSaved() {
        haptic('saved');
        toast('Salvou!');
      },
      onHint: showHint,
      onTutorialDone() {
        tutorial = false;
        save(TUTORIAL_KEY, true);
        track('tutorial_concluido');
        haptic('win');
        toast('Agora é com você!', 1300);
      },
      onOver: over,
    },
    look,
  );
  game.reduceMotion = settings.calm;
  const savedTheme = load<string>(THEME_KEY);
  if (isThemeId(savedTheme)) game.setTheme(savedTheme);
  const sky = (): TimeOfDay => (settings.clock ? timeOfDayNow() : 'dia');
  game.setAmbience(sky(), false);
  // uma aba por fase, na ordem de THEMES
  document.querySelector('.fases')!.replaceChildren(
    ...THEME_IDS.map((id) => {
      const b = document.createElement('button');
      b.setAttribute('role', 'tab');
      b.dataset.fase = id;
      b.textContent = THEMES[id].name;
      return b;
    }),
  );
  const renderThemeTabs = () => {
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-fase]')) b.setAttribute('aria-selected', String(b.dataset.fase === game.themeId));
  };
  renderThemeTabs();
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-fase]'))
    b.onclick = () => {
      const id = b.dataset.fase;
      if (!isThemeId(id)) return;
      game.setTheme(id);
      save(THEME_KEY, id);
      renderThemeTabs();
      track('fase_escolhida', { fase: id });
    };
  void account.init();
  showBest();

  if (import.meta.env.DEV) (window as unknown as { gatobu: unknown }).gatobu = game;
  track('jogo_carregado', { ms: Math.round(performance.now()), toque: coarse });
  hideSplash();

  const renderSound = () => ($('btn-sound').innerHTML = sound.muted ? SOUND_OFF : SOUND_ON);
  renderSound();

  function over(stats: RunStats, record: RunRecord) {
    sound.stopMusic();
    $('hud').hidden = true;
    $('magnet').hidden = true;
    $('shield').hidden = true;
    $('pad').hidden = true;
    showHint(null);
    const isRecord = stats.distance > best.distance;
    last = { ...stats, record: isRecord };
    if (isRecord || stats.fish > best.fish) {
      best = { distance: Math.max(best.distance, stats.distance), fish: Math.max(best.fish, stats.fish) };
      save(BEST_KEY, best);
    }
    if (mode === 'desafio') {
      const d = dailyBest();
      if (!d || d.day !== runDay || stats.distance > d.distance) save(DAILY_KEY, { day: runDay, distance: stats.distance, fish: stats.fish });
    }
    $('over-title').textContent = ['Bateu!', 'Vixe!', 'Eita!', 'Deu ruim!'][Math.floor(Math.random() * 4)];
    $('over-sub').textContent = mode === 'desafio' ? `desafio do dia ${dayLabel(runDay)}` : 'cupom não fiscal';
    $('over-dist').textContent = `${fmt(stats.distance)} m`;
    $('over-fish').textContent = fmt(stats.fish);
    $('over-best').textContent = `${fmt(best.distance)} m`;
    const d = new Date();
    $('over-date').textContent = `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
    $('over-record').hidden = !isRecord;
    if (isRecord) setTimeout(() => haptic('win'), 400);
    track('corrida_terminada', {
      metros: stats.distance,
      peixinhos: stats.fish,
      segundos: stats.seconds,
      obstaculo: stats.obstacle,
      faixa: stats.lane,
      altura: stats.height,
      modo: mode,
      fase: game.themeId,
      tutorial,
      recorde: isRecord,
      logado: account.ranked,
    });
    for (const id of ['over-rank-line', 'over-rank-day', 'over-rank-all', 'over-rank-seed', 'over-rank-note']) $(id).hidden = true;
    showMissionLines([]);
    $('over-login').hidden = !account.online || account.ranked;
    $('over').hidden = false;
    $('again').focus();
    const id = runId;
    runId = null;
    if (id) void submitRun(id, record);
    else localProgress(stats);
    showBest();
  }

  /** Sem conta (ou sem servidor): missões e dias seguidos ficam neste navegador, sem prêmio. */
  function localProgress(stats: RunStats) {
    const day = today();
    const { progress, completed } = applyRun(localMissions(), day, stats, mode);
    save(MISSIONS_KEY, progress);
    if (mode === 'desafio') save(STREAK_KEY, nextStreak(load<Streak>(STREAK_KEY), runDay));
    showMissionLines(completed.map((m) => `missão cumprida: ${m.text.toLowerCase()}${account.online ? ` (com conta, +${m.reward} peixinhos)` : ''}`));
  }

  async function submitRun(id: string, record: RunRecord) {
    const note = $('over-rank-note');
    $('over-rank-line').hidden = false;
    try {
      const r: RunResult = await api.finishRun(id, { inputs: record.inputs, tutorial: record.tutorial });
      const show = (el: string, rank: number | null, isBest: boolean) => {
        $(el).hidden = rank === null;
        $(el).querySelector('b')!.textContent = rank === null ? '' : `#${rank}${isBest ? ' novo' : ''}`;
      };
      show('over-rank-day', r.rank.day, r.best.day);
      show('over-rank-all', r.rank.all, r.best.all);
      show('over-rank-seed', r.rank.seed, r.best.seed);
      showMissionLines(r.completed.map((m) => `missão cumprida: ${m.text.toLowerCase()} · +${m.reward} peixinhos`));
      if (r.completed.length) haptic('win');
      if (import.meta.env.MODE === 'cassette') void showcase(r.distance);
      void account.refresh().then(showBest);
    } catch (e) {
      note.textContent = errorText(e instanceof ApiError ? e.code : 'error');
      note.hidden = false;
    }
  }

  /** Manda o cupom como imagem pelo menu de compartilhar do aparelho (ou só o texto, ou copia). */
  async function share() {
    if (!last) return;
    const url = import.meta.env.MODE === 'cassette' ? 'https://cassette.gg/g/gatobu' : `${location.origin}/`;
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
      const blob = await cardImage({ distance: last.distance, fish: last.fish, best: best.distance, sub: $('over-sub').textContent ?? '', stamp: $('over-title').textContent ?? 'Eita!', record: last.record });
      const file = blob && new File([blob], 'gatobu.png', { type: 'image/png' });
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: `${text} ${url}` });
        track('compartilhou', { metodo: 'imagem', modo: mode });
      } else {
        await navigator.share({ title: 'Gatobu', text, url });
        track('compartilhou', { metodo: 'nativo', modo: mode });
      }
    } catch (e) {
      // cancelar o menu não é erro; outra falha (navegador sem permissão) cai na cópia
      if ((e as DOMException).name !== 'AbortError') await copy();
    }
  }

  let starting = false;
  const busy = (on: boolean) => {
    for (const id of ['play', 'daily-btn', 'again']) ($(id) as HTMLButtonElement).disabled = on;
  };
  const play = async (m: Mode = mode) => {
    if (starting) return;
    starting = true;
    sound.unlock();
    mode = m;
    runDay = today();
    tutorial = m === 'livre' && !load<boolean>(TUTORIAL_KEY);
    // com conta, a semente vem do servidor (que refaz a corrida no fim); sem resposta rápida, corre fora do ranking
    let seed = m === 'desafio' ? dailySeed(runDay) : Math.floor(Math.random() * 2 ** 32);
    runId = null;
    let helmet = false;
    if (account.ranked) {
      busy(true);
      try {
        const r = await withTimeout(api.startRun(m, helmetsLeft() > 0), 2500);
        runId = r.id;
        seed = r.seed;
        runDay = r.day;
        helmet = r.helmet;
        if (account.user) account.user.helmets = r.helmets;
      } catch {
        toast('Sem servidor: fora do ranking', 1400);
      }
      busy(false);
    }
    track('corrida_iniciada', { de_novo: game.phase === 'over', logado: account.ranked, modo: m, fase: game.themeId, tutorial, capacete: helmet });
    sound.start();
    sound.startMusic();
    $('menu').hidden = true;
    $('over').hidden = true;
    $('paused').hidden = true;
    $('hud').hidden = false;
    $('pad').hidden = !settings.pad;
    game.setAmbience(sky(), settings.rain && Math.random() < 0.18);
    game.start({ seed, tutorial, helmet });
    starting = false;
  };
  const pause = (on: boolean) => {
    if (game.phase !== 'play') return;
    game.paused = on;
    if (on) {
      $('pause-dist').textContent = `${fmt(game.distance)} m`;
      $('pause-fish').textContent = $('fish').textContent;
    }
    $('paused').hidden = !on;
    $('pad').hidden = on || !settings.pad;
    if (on) sound.stopMusic();
    else sound.startMusic();
  };
  const toMenu = () => {
    game.toMenu();
    sound.stopMusic();
    showHint(null);
    for (const id of ['paused', 'over', 'hud', 'magnet', 'shield', 'pad']) $(id).hidden = true;
    $('menu').hidden = false;
    game.setAmbience(sky(), false);
    showBest();
  };

  $('play').onclick = () => void play('livre');
  $('daily-btn').onclick = () => void play('desafio');
  $('again').onclick = () => void play();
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

  // ---------- missões, lojinha, ajustes ----------
  $('missions-btn').onclick = async () => {
    if (account.ranked) {
      await account.refresh();
      openMissions(account.user!.missions, account.user!.streak, true);
    } else openMissions(viewMissions(today(), localMissions()), localStreak(), false);
  };
  $('missoes-login').onclick = () => {
    $<HTMLDialogElement>('dlg-missoes').close();
    account.openLogin();
  };
  const shopState = (): ShopState => {
    const u = account.ranked ? account.user! : null;
    return { loggedIn: !!u, wallet: u?.wallet ?? 0, owned: u?.owned ?? [], look: u?.look ?? DEFAULT_LOOK, helmets: u?.helmets ?? 0 };
  };
  $('shop-btn').onclick = async () => {
    if (account.ranked) await account.refresh();
    openShop(
      shopState(),
      async (kind, id) => {
        const r = kind === 'buy' ? await api.buy(id) : await api.equip(id);
        account.user = r.user;
        return shopState();
      },
      setLook,
      () => account.openLogin(),
    );
  };
  $('settings-btn').onclick = () =>
    openSettings(settings, (s) => {
      settings = s;
      setHaptics(s.haptics);
      document.documentElement.classList.toggle('calmo', s.calm);
      game.reduceMotion = s.calm;
      if (game.phase === 'menu') game.setAmbience(sky(), false);
    });

  // ---------- feedback ----------
  // O link dos Ajustes abre o widget do Pegada (f.js no index.html, data-trigger). Fecha os Ajustes antes (a
  // janela modal ficaria por cima dele).
  type PegadaFeedback = { open?: () => void; context?: () => Record<string, string | number | boolean> };
  const pegadaWin = window as unknown as { pegadaFeedback?: PegadaFeedback };
  pegadaWin.pegadaFeedback = Object.assign(pegadaWin.pegadaFeedback ?? {}, {
    // onde a pessoa estava (vai junto de cada envio)
    context: () => ({
      user: account.user?.username ? `@${account.user.username}` : account.user ? 'conta sem nome' : 'sem conta',
      fase: game.themeId,
      tela: `${innerWidth}x${innerHeight}`,
      toque: matchMedia('(pointer: coarse)').matches,
    }),
  });
  $('feedback-btn').addEventListener('click', () => {
    $<HTMLDialogElement>('dlg-ajustes').close();
    track('feedback_aberto');
  });
  /** Email da conta já preenchido no widget (o f.js lê o data-email do script, mesmo depois de carregar). */
  function syncFeedbackEmail() {
    const script = document.querySelector<HTMLScriptElement>('script[src$="/f.js"]');
    if (script && account.user?.email) script.dataset.email = account.user.email;
    else if (script) delete script.dataset.email;
  }

  // ---------- teclado ----------
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    // com uma janela aberta (entrar, ranking) o teclado é dela
    if (document.querySelector('dialog[open]') || inFeedback(e.target)) return;
    const k = e.key.toLowerCase();
    if (game.phase === 'menu' || game.phase === 'over') {
      if (k === 'enter' || k === ' ') {
        // com um botão em foco, o Enter é dele (o navegador já clica)
        if (k === 'enter' && document.activeElement instanceof HTMLButtonElement) return;
        e.preventDefault();
        void play(game.phase === 'menu' ? 'livre' : mode);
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

  // ---------- botões na tela ----------
  for (const b of document.querySelectorAll<HTMLButtonElement>('#pad [data-cmd]'))
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const c = b.dataset.cmd;
      if (c === 'l') game.move(-1);
      else if (c === 'r') game.move(1);
      else if (c === 'u') game.up();
      else game.down();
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
    if (game.phase !== 'play' || (e.target as Element).closest('button, dialog, input') || inFeedback(e.target)) return;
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

// Na Cassette (build `pnpm build:cassette`) o localStorage deles só fica pronto depois de Cassette.ready, e
// Cassette.started() tira a tela de carregamento deles
interface CassetteClient {
  leaderboards: { submit(board: string, score: number): Promise<{ best: number; rank: number } | null> };
}
declare const Cassette: { ready: Promise<CassetteClient>; started(): void };
const cassette = import.meta.env.MODE === 'cassette';
const SHOWCASE_KEY = 'gatobu:cassette-recorde';

/**
 * Ranking de vitrine na página da Cassette (board "recorde" em cassette/cassette.json). Só recebe corrida que o nosso
 * servidor refez e aceitou; o ranking que vale é o nosso. Sem login na Cassette o submit dá null: o recorde fica
 * guardado e vai junto na próxima corrida aceita.
 */
async function showcase(distance: number) {
  const pending = Math.max(distance, load<number>(SHOWCASE_KEY) ?? 0);
  if (pending < 1) return;
  try {
    const sent = await (await Cassette.ready).leaderboards.submit('recorde', pending);
    if (sent) localStorage.removeItem(SHOWCASE_KEY);
    else save(SHOWCASE_KEY, pending);
  } catch {
    save(SHOWCASE_KEY, pending);
  }
}

/** Tira a tela de abertura depois de dois quadros (o primeiro desenho do 3D já está na tela). */
function hideSplash() {
  const s = document.getElementById('splash');
  if (!s) return;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      s.classList.add('fora');
      if (cassette) Cassette.started();
      s.addEventListener('transitionend', () => s.remove(), { once: true });
      setTimeout(() => s.remove(), 800);
    }),
  );
}

(cassette ? Cassette.ready.then(boot) : boot()).catch((e: unknown) => {
  document.getElementById('splash')?.remove();
  // sem WebGL ou com o navegador muito velho: avisa em vez de deixar a tela azul parada
  track('erro_ao_carregar', { erro: String((e as Error)?.message ?? e).slice(0, 100) });
  const p = document.createElement('p');
  p.className = 'falha';
  p.textContent = 'Não deu para abrir o jogo neste navegador. Tente atualizar a página ou usar outro navegador.';
  document.body.appendChild(p);
});

// app instalável e que abre sem internet (o jogo não precisa do servidor para rodar)
if (import.meta.env.PROD && import.meta.env.MODE !== 'cassette' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
    // o que esta abertura já baixou (JS, CSS, a parte do jogo, fontes) vai para o cache agora: sem isso só ficaria
    // guardado da segunda abertura em diante, e no iPhone o app da Tela de Início tem cache próprio
    void navigator.serviceWorker.ready.then((reg) => {
      const urls = performance.getEntriesByType('resource').map((r) => r.name);
      reg.active?.postMessage({ guardar: urls });
    });
  });
}
