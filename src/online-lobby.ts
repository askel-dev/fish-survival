import './lobby.css';
import { controller, keyboard, linkIcon, push, signalBadge, signalIcon, tick, waves } from './devices';
import { lerp } from './grid';
import { COLOURS, goOn, pillOf, type Stand } from './lobby';
import { parseInviteFromUrl, sanitizeRoomId, type LinkState, type OnlineLobbyPlayer, type RemoteDevice, type Role } from './net/protocol';
import { prompt } from './prompts';
import type { Seats } from './seats';
import { AGAIN, plain } from './signs';

export interface OnlineLobbyState {
  readonly link: LinkState;
  readonly reason?: string;
  readonly roomId: string;
  readonly inviteUrl: string | null;
  readonly players: readonly OnlineLobbyPlayer[];
  readonly localN: 1 | 2;
  readonly localDevice: RemoteDevice;
  readonly localUnlinked: boolean;
}

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const unit = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--u')) || 3;
const cap = (key: string, text: string) => { const k = document.createElement('kbd'); k.dataset.key = key; k.textContent = text; return k; };
const deviceIcon = (d: RemoteDevice) => (d.kind === 'pad' ? controller(d.brand) : keyboard(d.kind));
const deviceName = (d: RemoteDevice) => deviceIcon(d).ariaLabel ?? '';
const WAYS = { left: { left: 'A', right: 'D' }, right: { left: 'J', right: 'L' } } as const;
const wayOn = (d: RemoteDevice, way: 'left' | 'right') => (d.kind === 'pad' ? push(way) : cap(`Key${WAYS[d.kind][way]}`, WAYS[d.kind][way]));

function box(className: string, ...inside: Node[]): HTMLElement {
  const el = document.createElement('div');
  el.className = className;
  el.append(...inside);
  return el;
}
function press(className: string, name: string, does: () => void, ...inside: Node[]): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button'; b.tabIndex = -1; b.className = `press ${className}`; b.ariaLabel = name; b.onclick = does;
  b.append(...inside);
  return b;
}
function group(name: string, el: HTMLElement, role = 'group'): HTMLElement { el.role = role; el.ariaLabel = name; return el; }

function fallbackCopy(text: string): void {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0';
  document.body.append(ta);
  ta.select();
  try { document.execCommand('copy'); } catch { /* ignore */ }
  ta.remove();
}

const PLACES = { '-1': 'hammerhead', 0: 'choosing', 1: 'orange fish' } as const;
interface Token {
  readonly key: string;
  readonly local: boolean;
  readonly el: HTMLElement;
  readonly left?: HTMLElement;
  readonly right?: HTMLElement;
  readonly go?: HTMLElement;
  readonly link?: HTMLElement;
  readonly readyMark?: HTMLElement;
}

/**
 * The online joining screen: shares the Couch VS grid, docks, and FLIP token motion.
 * Shows an invite card while hosting, a pulsing signal while connecting, and retry on disconnect.
 */
export class OnlineLobby {
  onCopy: () => void = () => {};
  onJoinCode: (code: string) => void = () => {};
  onType: (kind: 'add' | 'del' | 'no', len: number) => void = () => {};
  onRetry: () => void = () => {};
  onAct: (what: 'left' | 'right' | 'go' | 'back') => void = () => {};
  onLinkDualSense: () => void = () => {};

  private role: Role = 'host';
  private readonly beasts = (['hunter', 'fish'] as const).map(side => ({ side, up: 0, off: 0, x: 0, y: 0, wide: 0 }));
  private readonly el: HTMLElement;
  private readonly stages = [group('Hammerhead', box('stage'), 'img'), group('Orange fish', box('stage'), 'img')];
  private readonly docks = [group('Hammerhead', box('dock')), group('Orange fish', box('dock'))];
  private readonly lanes = box('lanes');
  private readonly centerSlot = box('center-slot');
  private readonly middle = group('Online lobby', box('middle', this.lanes, this.centerSlot));
  private readonly inviteCard = box('invite-card');
  private readonly inviteBtn: HTMLButtonElement;
  private readonly roomCode = document.createElement('span');
  private readonly joinForm: HTMLFormElement;
  private readonly codeInput: HTMLInputElement;
  private readonly joinBtn: HTMLButtonElement;
  private readonly ghostSlot = box('ghost-slot');
  private readonly ghostSignal = box('ghost-signal');
  private readonly connecting = box('connecting-card');
  private readonly connectingSignal = box('connecting-signal');
  private readonly errorCard = box('net-error');
  private readonly errorLabel = document.createElement('span');
  private readonly retryBtn: HTMLButtonElement;
  private readonly news = box('unseen');
  private readonly tokens = new Map<1 | 2, Token>();
  private readonly told = new Map<1 | 2, string>();
  private lastLink: LinkState | '' = '';
  private lastState: OnlineLobbyState | null = null;
  private shown = '';
  private copied = false;
  private copyTimer = 0;
  private lastCodeLen = 0;
  private pulseT = 0;
  private pulseStep = -1;

  constructor(root: HTMLElement, private readonly seats: Seats) {
    this.news.role = 'status';
    this.inviteBtn = document.createElement('button');
    this.inviteBtn.type = 'button';
    this.inviteBtn.tabIndex = -1;
    this.inviteBtn.className = 'invite-btn';
    this.inviteBtn.onclick = () => this.triggerCopy();

    this.roomCode.className = 'room-code';
    this.roomCode.ariaLabel = 'Room code';

    this.joinForm = document.createElement('form');
    this.joinForm.className = 'join-form';
    this.codeInput = document.createElement('input');
    this.codeInput.type = 'text';
    this.codeInput.className = 'code-input';
    this.codeInput.maxLength = 64;
    this.codeInput.autocomplete = 'off';
    this.codeInput.spellcheck = false;
    this.codeInput.placeholder = 'CODE';
    this.codeInput.ariaLabel = 'Room code';
    this.joinBtn = document.createElement('button');
    this.joinBtn.type = 'submit';
    this.joinBtn.tabIndex = -1;
    this.joinBtn.className = 'join-btn';
    this.joinBtn.ariaLabel = 'Join room';
    this.joinBtn.textContent = 'Join';
    this.joinForm.append(this.codeInput, this.joinBtn);

    const normalizeCode = (raw: string): string => {
      if (/join=|invite=/i.test(raw)) {
        try {
          const u = new URL(raw.trim(), location.href);
          const fromUrl = parseInviteFromUrl(u.search, u.hash);
          if (fromUrl) return fromUrl;
        } catch {
          const fromUrl = parseInviteFromUrl(raw.includes('?') ? raw.slice(raw.indexOf('?')) : raw, raw.includes('#') ? raw.slice(raw.indexOf('#')) : '');
          if (fromUrl) return fromUrl;
        }
      }
      return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    };
    this.codeInput.addEventListener('input', () => {
      const clean = normalizeCode(this.codeInput.value);
      if (clean !== this.codeInput.value) this.codeInput.value = clean;
      if (clean.length > this.lastCodeLen) this.onType('add', clean.length);
      else if (clean.length < this.lastCodeLen) this.onType('del', clean.length);
      this.lastCodeLen = clean.length;
      this.syncJoinBtn();
    });
    this.codeInput.addEventListener('keydown', e => {
      if (e.code === 'Escape') {
        e.stopPropagation();
        this.codeInput.blur();
      }
    });
    this.joinForm.addEventListener('submit', e => {
      e.preventDefault();
      const code = sanitizeRoomId(normalizeCode(this.codeInput.value));
      if (!code) {
        this.onType('no', this.codeInput.value.length);
        this.shakeEl(this.joinForm);
        this.codeInput.focus();
        return;
      }
      this.codeInput.value = '';
      this.lastCodeLen = 0;
      this.syncJoinBtn();
      this.codeInput.blur();
      this.onJoinCode(code);
    });
    this.syncJoinBtn();

    this.ghostSlot.append(box('ghost-pill', this.ghostSignal));
    this.ghostSlot.ariaHidden = 'true';
    this.inviteCard.append(this.inviteBtn, this.roomCode, this.ghostSlot);

    this.connectingSignal.append(signalIcon(2));
    this.connecting.append(this.connectingSignal);
    this.connecting.role = 'img';
    this.connecting.ariaLabel = 'Connecting';

    this.errorLabel.className = 'error-label';
    this.retryBtn = document.createElement('button');
    this.retryBtn.type = 'button';
    this.retryBtn.tabIndex = -1;
    this.retryBtn.className = 'retry-btn';
    this.retryBtn.ariaLabel = 'Try again';
    this.retryBtn.append(plain(AGAIN, 'Try again'));
    this.retryBtn.onclick = () => this.onRetry();
    this.errorCard.append(signalIcon(0, true), this.errorLabel, this.retryBtn);

    this.el = box('lobby online', this.stages[0], this.docks[0], this.middle, this.stages[1], this.docks[1], this.news);
    this.el.hidden = true;
    this.el.addEventListener('mousedown', e => {
      const tag = (e.target as { tagName?: string } | null)?.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA') e.preventDefault();
    });
    root.append(this.el);

    addEventListener('keydown', e => {
      const tag = (e.target as { tagName?: string } | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (this.el.hidden || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'KeyC' && this.canCopy()) {
        e.preventDefault();
        this.triggerCopy();
      }
    });
    new ResizeObserver(() => this.fit()).observe(this.el);
  }

  get stands(): readonly Stand[] { return this.beasts; }

  get hasLocalControl(): boolean {
    const st = this.lastState;
    if (!st) return false;
    const me = st.players.find(p => p.n === st.localN);
    return !!me && (me.side !== 0 || me.ready);
  }

  open(role: Role): void {
    this.role = role;
    this.lastState = null;
    this.lastLink = '';
    this.shown = '';
    this.copied = false;
    if (this.copyTimer) { clearTimeout(this.copyTimer); this.copyTimer = 0; }
    this.pulseT = 0;
    this.pulseStep = -1;
    this.told.clear();
    if (role === 'host') { this.codeInput.value = ''; this.lastCodeLen = 0; this.syncJoinBtn(); }
    for (const b of this.beasts) b.off = 0;
    this.el.hidden = false;
    this.fit();
  }

  close(): void {
    this.el.hidden = true;
    if (this.copyTimer) { clearTimeout(this.copyTimer); this.copyTimer = 0; }
    this.copied = false;
  }

  tick(dt: number, state: OnlineLobbyState): void {
    if (this.el.hidden) return;
    this.lastState = state;
    this.pulseT += dt;
    if (this.canCopy() && this.seats.all.some(s => s.kind === 'pad' && this.seats.pressed(s.id, 'north'))) {
      this.triggerCopy();
    }
    this.lay();
    this.updatePulse();
    const showPlayers = state.link === 'connected' || (this.role === 'host' && (state.link === 'waiting' || state.link === 'connecting'));
    for (const b of this.beasts) {
      const p = showPlayers ? state.players.find(p => p.side === (b.side === 'hunter' ? -1 : 1)) : undefined;
      b.up = lerp(b.up, p ? 1 : 0, 1 - Math.exp(-dt * 5));
      b.off = lerp(b.off, p?.ready ? 1 : 0, 1 - Math.exp(-dt * 7));
    }
  }

  triggerCopy(): void {
    const url = this.lastState?.inviteUrl;
    if (!url) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).catch(() => fallbackCopy(url));
    } else {
      fallbackCopy(url);
    }
    this.copied = true;
    if (this.copyTimer) clearTimeout(this.copyTimer);
    this.copyTimer = window.setTimeout(() => {
      this.copied = false;
      this.copyTimer = 0;
      this.lay();
    }, 2000);
    this.announce('Invite link copied');
    this.onCopy();
    this.lay();
  }

  flashNo(n: 1 | 2): void {
    const el = this.tokens.get(n)?.el;
    if (el) this.shakeEl(el);
  }

  private shakeEl(el: HTMLElement): void {
    const u = unit();
    if (!still()) el.animate({ translate: [0, -2, 2, -1, 0].map(k => `${k * u}px`) }, { duration: 240, easing: 'steps(5)' });
  }

  private syncJoinBtn(): void {
    const valid = !!sanitizeRoomId(this.codeInput.value);
    this.joinBtn.classList.toggle('ready', valid);
    this.joinBtn.setAttribute('aria-disabled', String(!valid));
  }

  private canCopy(): boolean {
    const st = this.lastState;
    return !!st && this.role === 'host' && !!st.inviteUrl && (st.link === 'waiting' || st.link === 'connecting');
  }

  private announce(text: string): void {
    this.news.textContent = text;
  }

  private updatePulse(): void {
    const step = still() ? 2 : (Math.floor(this.pulseT / .42) % 3) + 1;
    if (step === this.pulseStep) return;
    this.pulseStep = step;
    const bars = step as 1 | 2 | 3;
    if (this.ghostSlot.isConnected) this.ghostSignal.replaceChildren(signalIcon(bars));
    if (this.connecting.isConnected) this.connectingSignal.replaceChildren(signalIcon(bars));
  }

  private tokenFor(n: 1 | 2, device: RemoteDevice, local: boolean, key: string): Token {
    const who = document.createElement('span');
    who.className = 'who';
    who.textContent = `P${n}`;
    let el: HTMLElement;
    let token: Token;
    if (local) {
      const way = (to: 'left' | 'right') => press(`way ${to}`, '', () => this.onAct(to), wayOn(device, to));
      const left = way('left'), right = way('right'), go = press('go', '', () => this.onAct('go'));
      const link = press('link', `P${n}: connect the DualSense`, () => this.onLinkDualSense(), waves(), box('nudge', prompt('mouse')));
      el = box('token local', left, box('holds', deviceIcon(device), who, link), right, go);
      token = { key, local, el, left, right, go, link };
    } else {
      const badge = signalBadge();
      badge.className = 'remote-badge';
      const readyMark = box('ready-mark', tick());
      el = box('token remote', box('holds', deviceIcon(device), who, badge), readyMark);
      token = { key, local, el, readyMark };
    }
    el.role = 'group';
    el.style.setProperty('--mine', COLOURS[n]);
    el.style.setProperty('--pill', pillOf(n));
    return token;
  }

  private lay(): void {
    const st = this.lastState;
    if (!st) return;
    const now = JSON.stringify([this.role, st, this.copied]);
    if (now === this.shown) return;
    this.shown = now;

    const before = new Map([...this.tokens.values()].map(({ el }) => [el, el.getBoundingClientRect()]));
    const isError = st.link === 'error' || st.link === 'disconnected';
    const isGuestConnecting = this.role === 'guest' && st.link === 'connecting';
    const isHostWaiting = this.role === 'host' && (st.link === 'waiting' || st.link === 'connecting');
    const isConnected = st.link === 'connected';
    const visiblePlayers: readonly OnlineLobbyPlayer[] = isConnected
      ? st.players
      : isHostWaiting
        ? st.players.filter(p => p.n === st.localN)
        : [];

    for (const [n, { el }] of this.tokens) {
      if (!visiblePlayers.some(p => p.n === n)) { el.remove(); this.tokens.delete(n); }
    }

    for (const p of visiblePlayers) {
      const local = p.n === st.localN;
      const dev = local ? st.localDevice : p.device;
      const key = `${local ? 'L' : 'R'}-${dev.kind}-${dev.brand}`;
      const old = this.tokens.get(p.n);
      if (old?.key !== key) { old?.el.remove(); this.tokens.set(p.n, this.tokenFor(p.n, dev, local, key)); }
      const tok = this.tokens.get(p.n)!;
      tok.el.dataset.side = String(p.side);
      tok.el.classList.toggle('ready', p.ready);
      tok.el.ariaLabel = `P${p.n}, ${deviceName(dev)}${local ? '' : ', online'}`;
      if (local && tok.left && tok.right && tok.go && tok.link) {
        tok.link.hidden = !st.localUnlinked;
        tok.left.ariaLabel = `P${p.n}: ${PLACES[p.side > 0 ? 0 : '-1']}`;
        tok.right.ariaLabel = `P${p.n}: ${PLACES[p.side < 0 ? 0 : 1]}`;
        tok.go.ariaLabel = `P${p.n}: ready`;
        tok.go.ariaPressed = String(p.ready);
        tok.go.replaceChildren(p.ready ? tick() : goOn(dev));
        tok.go.classList.toggle('nudge', !p.ready);
      } else if (tok.readyMark) {
        tok.readyMark.hidden = !p.ready;
      }
      const home = p.side < 0 ? this.docks[0] : p.side > 0 ? this.docks[1] : this.lanes;
      if (tok.el.parentElement !== home) home.append(tok.el);
    }

    if (isError) {
      this.inviteCard.remove();
      this.connecting.remove();
      const word = st.reason === 'full' ? 'Full' : 'Offline';
      this.errorLabel.textContent = word;
      this.errorCard.ariaLabel = word;
      if (this.joinForm.parentElement !== this.errorCard) this.errorCard.append(this.joinForm);
      if (this.errorCard.parentElement !== this.centerSlot) this.centerSlot.replaceChildren(this.errorCard);
    } else if (isGuestConnecting) {
      this.inviteCard.remove();
      this.errorCard.remove();
      this.joinForm.remove();
      if (this.connecting.parentElement !== this.centerSlot) this.centerSlot.replaceChildren(this.connecting);
    } else if (isHostWaiting) {
      this.connecting.remove();
      this.errorCard.remove();
      this.roomCode.textContent = st.roomId;
      this.roomCode.ariaLabel = `Room code ${st.roomId.split('').join(' ')}`;
      this.inviteBtn.classList.toggle('copied', this.copied);
      this.inviteBtn.disabled = !st.inviteUrl;
      if (this.copied) {
        this.inviteBtn.ariaLabel = 'Invite link copied';
        const word = document.createElement('span');
        word.textContent = 'Copied!';
        this.inviteBtn.replaceChildren(tick(), word);
      } else {
        this.inviteBtn.ariaLabel = 'Copy invite link';
        const word = document.createElement('span');
        word.textContent = 'Invite';
        const shortcut = st.localDevice.kind === 'pad' ? prompt('north', st.localDevice.brand) : cap('KeyC', 'C');
        this.inviteBtn.replaceChildren(linkIcon(), word, shortcut);
      }
      if (this.joinForm.parentElement !== this.inviteCard) this.inviteCard.append(this.joinForm);
      const me = visiblePlayers.find(p => p.n === st.localN);
      const target = me && me.side !== 0 ? this.docks[me.side === 1 ? 0 : 1] : this.centerSlot;
      if (this.inviteCard.parentElement !== target) target.append(this.inviteCard);
    } else {
      this.inviteCard.remove();
      this.connecting.remove();
      this.errorCard.remove();
      this.joinForm.remove();
      this.centerSlot.replaceChildren();
    }

    this.pulseStep = -1;
    this.updatePulse();
    this.tell(st, visiblePlayers);

    if (still()) return;
    const u = unit();
    for (const { el } of this.tokens.values()) {
      const was = before.get(el), is = el.getBoundingClientRect();
      if (!was?.width || Math.hypot(was.x - is.x, was.y - is.y) < 1) continue;
      const dx = Math.round((was.x - is.x) / u) * u, dy = Math.round((was.y - is.y) / u) * u;
      el.animate({ translate: [`${dx}px ${dy}px`, '0 0'] }, { duration: 220, easing: 'cubic-bezier(.2, .8, .3, 1)' });
    }
  }

  private tell(st: OnlineLobbyState, players: readonly OnlineLobbyPlayer[]): void {
    const news: string[] = [];
    if (st.link !== this.lastLink) {
      if (st.link === 'connected') news.push('Connected');
      else if (st.link === 'waiting') news.push('Waiting for friend');
      else if (st.link === 'connecting') news.push('Connecting');
      else if (st.link === 'error' || st.link === 'disconnected') news.push(st.reason === 'full' ? 'Full' : 'Offline');
      this.lastLink = st.link;
    }
    for (const n of [1, 2] as const) {
      const p = players.find(pl => pl.n === n);
      const is = p ? `P${n}, ${PLACES[p.side]}${p.ready ? ', ready' : ''}` : '';
      const was = this.told.get(n) ?? '';
      if (is !== was) {
        if (is || was) news.push(is || `P${n} left`);
        this.told.set(n, is);
      }
    }
    if (news.length) this.announce(news.join('. '));
  }

  private fit(): void {
    if (this.el.hidden) return;
    const w = this.el.clientWidth / unit();
    this.el.dataset.fit = w >= 368 ? 'wide' : w >= 292 ? 'close' : 'tall';
    this.beasts.forEach((b, i) => {
      const r = this.stages[i].getBoundingClientRect();
      b.x = r.x + r.width / 2; b.y = r.y + r.height * .56; b.wide = r.width;
    });
  }
}
