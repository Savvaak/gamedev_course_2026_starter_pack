// No SDK or runtime dependency. An unconfigured build never loads the Yandex tag.
type Value = string | number | boolean;
type Params = Record<string, Value>;
type Send = (goal: string, parameters: Params) => void;
export const GAME_VERSION = '1.4.0';

const goals = new Set(['first_action', 'first_delivery', 'phase_2_reached',
  'phase_3_reached', 'phase_4_reached', 'routing_error', 'shift_completed', 'game_over', 'restart']);

function safeParams(input: Params): Params {
  const out: Params = {};
  for (const key of ['phase', 'delivered', 'mistakes', 'elapsed_s', 'score']) {
    const n = input[key];
    if (typeof n === 'number' && Number.isFinite(n) && n >= 0 &&
        (key !== 'phase' || (n >= 1 && n <= 4))) out[key] = Math.min(10000000, Math.floor(n));
  }
  if (input.input === 'keyboard' || input.input === 'pointer') out.input = input.input;
  if (input.reason === 'wrong_dock' || input.reason === 'crossing') out.reason = input.reason;
  if (input.outcome === 'win' || input.outcome === 'loss') out.outcome = input.outcome;
  return out;
}

// A sink can be supplied by tests; simulated attempts never need a real counter.
export function createAnalytics(send: Send, newId: () => string) {
  let attempt = '';
  let closed = false;
  const sent = new Set<string>();
  const emit = (name: string, params: Params) => {
    // Analytics failures must not affect scoring, pause, or restart.
    try { send(name, { ...params, game_version: GAME_VERSION, attempt_id: attempt }); } catch { /* optional */ }
  };
  function startAttempt(): void {
    attempt = newId(); closed = false; sent.clear();
    emit('game_start', {});
  }
  function track(name: string, params: Params = {}): void {
    if (!attempt || !goals.has(name) || (closed && name !== 'restart')) return;
    const clean = safeParams(params);
    if (name === 'routing_error' && (!(typeof clean.mistakes === 'number') || clean.mistakes < 1)) return;
    const key = name === 'routing_error' ? name + ':' + clean.mistakes : name;
    if (sent.has(key)) return;
    sent.add(key);
    if (name === 'game_over' || name === 'restart') closed = true;
    if (name === 'phase_2_reached' || name === 'phase_3_reached' || name === 'phase_4_reached') {
      emit('phase_reached', { ...clean, phase: name === 'phase_2_reached' ? 2 : name === 'phase_3_reached' ? 3 : 4 });
    } else emit(name, clean);
  }
  return { startAttempt, track };
}

type Ym = { (...args: unknown[]): void; a?: IArguments[]; l?: number };
type WindowWithTag = Window & { ym?: Ym };

function makeWebSink(): Send {
  const raw: unknown = import.meta.env?.VITE_METRIKA_ID;
  if (typeof window === 'undefined' || typeof raw !== 'string' || !/^[1-9]\d{0,11}$/.test(raw.trim())) return () => {};
  const id = Number(raw.trim());
  const win = window as WindowWithTag;
  let initialized = false;
  let failed = false;
  return (name, params) => {
    if (failed) return;
    if (!initialized) {
      initialized = true;
      if (!win.ym) {
        const queue: Ym = function () { (queue.a ??= []).push(arguments); };
        queue.l = Date.now(); win.ym = queue;
        const script = document.createElement('script');
        script.src = 'https://mc.yandex.ru/metrika/tag.js'; script.async = true;
        script.referrerPolicy = 'no-referrer';
        script.onerror = () => { failed = true; queue.a = []; };
        document.head.appendChild(script);
      }
      win.ym(id, 'init', { defer: true, clickmap: false, trackLinks: false, webvisor: false, sendTitle: false });
      win.ym(id, 'hit', location.origin + location.pathname, { referer: '' });
    }
    win.ym?.(id, 'reachGoal', name, params);
  };
}

let serial = 0;
function freshId(): string {
  return globalThis.crypto?.randomUUID?.() ?? 'f-' + Date.now().toString(36) + '-' + (++serial);
}
export const { startAttempt, track } = createAnalytics(makeWebSink(), freshId);
