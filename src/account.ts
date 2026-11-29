// Conta e ranking no navegador: as janelas de entrar (email → código → nome), do ranking e da conta.
import { track } from './analytics';
import { api, ApiError, type Board, type BoardKind, errorText, type Profile } from './net';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (n: number) => n.toLocaleString('pt-BR');

export class Account {
  /** O servidor respondeu (sem ele, o jogo roda só local, sem conta nem ranking). */
  online = false;
  user: Profile | null = null;
  private afterLogin: (() => void) | null = null;
  private board: BoardKind = 'day';

  constructor(private onChange: () => void) {
    for (const d of document.querySelectorAll('dialog')) {
      d.querySelector('[data-close]')?.addEventListener('click', () => d.close());
      // clique fora da janela fecha
      d.addEventListener('click', (e) => e.target === d && d.close());
    }
    this.wireLogin();
    this.wireRanking();
    $('logout').onclick = async () => {
      await api.logout();
      this.user = null;
      $<HTMLDialogElement>('dlg-conta').close();
      this.onChange();
    };
  }

  /** Pode valer ranking: tem conta e nome. */
  get ranked(): boolean {
    return this.online && !!this.user?.username;
  }

  async init() {
    try {
      this.user = (await api.me()).user;
      this.online = true;
      if (!this.user && api.loggedIn) api.forget();
    } catch {
      this.online = false;
    }
    this.onChange();
  }

  async refresh() {
    if (!this.online || !api.loggedIn) return;
    try {
      this.user = (await api.me()).user;
      this.onChange();
    } catch {
      /* fica com o que tinha */
    }
  }

  // ---------- entrar ----------

  openLogin(after?: () => void) {
    this.afterLogin = after ?? null;
    track('login_aberto');
    this.step(this.user && !this.user.username ? 'name' : 'email');
    $<HTMLDialogElement>('dlg-login').showModal();
  }

  private step(which: 'email' | 'code' | 'name') {
    for (const s of ['email', 'code', 'name']) $(`login-${s}`).hidden = s !== which;
    $('login-error').hidden = true;
    const input = $(`login-${which}`).querySelector('input');
    setTimeout(() => input?.focus(), 30);
  }

  private error(code: string) {
    const e = $('login-error');
    e.textContent = errorText(code);
    e.hidden = false;
  }

  private busy(form: HTMLFormElement, on: boolean) {
    const b = form.querySelector<HTMLButtonElement>('button[type=submit]');
    if (b) b.disabled = on;
  }

  private wireLogin() {
    let email = '';
    const emailForm = $<HTMLFormElement>('login-email');
    const codeForm = $<HTMLFormElement>('login-code');
    const nameForm = $<HTMLFormElement>('login-name');
    const run = (form: HTMLFormElement, fn: () => Promise<void>) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        this.busy(form, true);
        try {
          await fn();
        } catch (err) {
          this.error(err instanceof ApiError ? err.code : 'error');
        } finally {
          this.busy(form, false);
        }
      });
    };
    run(emailForm, async () => {
      email = (emailForm.elements.namedItem('email') as HTMLInputElement).value.trim();
      const r = await api.sendCode(email);
      track('codigo_enviado');
      $('login-to').textContent = email;
      const code = codeForm.elements.namedItem('code') as HTMLInputElement;
      code.value = r.devCode ?? '';
      this.step('code');
    });
    run(codeForm, async () => {
      const code = (codeForm.elements.namedItem('code') as HTMLInputElement).value;
      this.user = await api.login(email, code);
      // conta que já tem nome entrou; sem nome, o cadastro termina na escolha do nome
      if (this.user.username) track('login_concluido');
      this.onChange();
      if (this.user.username) this.done();
      else this.step('name');
    });
    run(nameForm, async () => {
      const name = (nameForm.elements.namedItem('name') as HTMLInputElement).value.trim();
      this.user = (await api.setUsername(name)).user;
      track('cadastro_concluido');
      this.onChange();
      this.done();
    });
    $('login-back').onclick = () => this.step('email');
  }

  private done() {
    $<HTMLDialogElement>('dlg-login').close();
    const after = this.afterLogin;
    this.afterLogin = null;
    after?.();
  }

  // ---------- ranking ----------

  private wireRanking() {
    for (const tab of document.querySelectorAll<HTMLButtonElement>('#dlg-ranking [data-board]'))
      tab.onclick = () => this.loadBoard(tab.dataset.board as BoardKind);
    $('ranking-login').onclick = () => {
      $<HTMLDialogElement>('dlg-ranking').close();
      this.openLogin(() => this.openRanking(this.board));
    };
  }

  openRanking(board: BoardKind = 'day') {
    $<HTMLDialogElement>('dlg-ranking').showModal();
    void this.loadBoard(board);
  }

  private async loadBoard(board: BoardKind) {
    this.board = board;
    for (const tab of document.querySelectorAll<HTMLButtonElement>('#dlg-ranking [data-board]')) tab.setAttribute('aria-selected', String(tab.dataset.board === board));
    const list = $('ranking-list');
    list.innerHTML = '<li class="vazio">Carregando…</li>';
    $('ranking-me').hidden = true;
    $('ranking-login').hidden = this.ranked;
    let data: Board;
    try {
      data = await api.leaderboard(board);
    } catch (e) {
      list.innerHTML = `<li class="vazio">${esc(errorText(e instanceof ApiError ? e.code : 'error'))}</li>`;
      return;
    }
    if (this.board !== board) return;
    list.innerHTML = data.entries.length
      ? data.entries
          .map(
            (e) =>
              `<li class="${e.me ? 'me' : ''}"><span class="pos">${String(e.rank).padStart(2, '0')}</span><span class="nome">${esc(e.username)}</span><span class="pontos"></span><span class="dist">${fmt(e.distance)}</span></li>`,
          )
          .join('')
      : `<li class="vazio">${
          board === 'day' ? 'Ninguém voou hoje ainda. Seja o primeiro!' : board === 'seed' ? 'Ninguém fez o desafio de hoje ainda. Seja o primeiro!' : 'Ninguém no ranking ainda.'
        }</li>`;
    const me = data.me;
    if (me && !data.entries.some((e) => e.me)) {
      $('ranking-me').innerHTML = `<span>Você</span><b>#${me.rank} · ${fmt(me.distance)} m</b>`;
      $('ranking-me').hidden = false;
    }
  }

  // ---------- conta ----------

  openAccount() {
    const u = this.user;
    if (!u) return;
    $('conta-nome').textContent = u.username ?? 'Sem nome';
    $('conta-email').textContent = u.email;
    $('conta-best').textContent = fmt(u.best?.distance ?? 0);
    $('conta-runs').textContent = fmt(u.runs);
    $('conta-fish').textContent = fmt(u.fish);
    $('conta-meters').textContent = (u.meters / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    $('conta-wallet').textContent = fmt(u.wallet);
    $<HTMLDialogElement>('dlg-conta').showModal();
  }
}
