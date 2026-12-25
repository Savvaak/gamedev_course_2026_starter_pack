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

export type AnalyticsConsent = 'unset' | 'granted' | 'denied';
export const ANALYTICS_CONSENT_KEY = 'vvo-ferry.analytics-consent.v1';
type ConsentStorage = Pick<Storage,'getItem'|'setItem'>;

function normalizeConsent(raw: unknown): AnalyticsConsent {
  return raw === 'granted' || raw === 'denied' ? raw : 'unset';
}
export function createConsentStore(storage?: ConsentStorage) {
  let choice: AnalyticsConsent = 'unset';
  try { choice = normalizeConsent(storage?.getItem(ANALYTICS_CONSENT_KEY)); } catch { /* private mode */ }
  return {
    get: () => choice,
    set(value: 'granted'|'denied'): boolean {
      choice = normalizeConsent(value);
      try { if (storage) { storage.setItem(ANALYTICS_CONSENT_KEY, choice); return true; } }
      catch { /* use page-local consent if storage is blocked */ }
      return false;
    },
    sync(value: unknown): void { choice = normalizeConsent(value); },
  };
}

/** Only a newly started, consented normal attempt is eligible for analytics. */
export function createConsentGate(read: () => AnalyticsConsent, target: Send) {
  let allowedAttempt = false;
  return {
    send(name: string, params: Params): void {
      if (name === 'game_start') allowedAttempt = read() === 'granted';
      if (read() !== 'granted') { allowedAttempt = false; return; }
      if (allowedAttempt) target(name,params);
    },
    reset(): void { allowedAttempt = false; },
  };
}

type Ym = { (...args: unknown[]): void; a?: IArguments[]; l?: number };
type WindowWithTag = Window & { ym?: Ym } & Record<`disableYaCounter${number}`, boolean|undefined>;
const raw: unknown = import.meta.env?.VITE_METRIKA_ID;
const counterId = typeof raw === 'string' && /^[1-9]\d{0,11}$/.test(raw.trim()) ? Number(raw.trim()) : 0;
export const analyticsConfigured = counterId > 0;

function makeWebSink(id:number, permitted:()=>boolean) {
  const noop = { send: (_name:string,_params:Params):void=>{}, stop:():void=>{}, needsReload:()=>false };
  if (typeof window==='undefined'||!id) return noop;
  const win=window as unknown as WindowWithTag;
  const disableKey=`disableYaCounter${id}` as const;
  let script:HTMLScriptElement|null=null;
  let stub:Ym|undefined;
  let state:'idle'|'loading'|'ready'|'failed'='idle';
  let counterActive=false, loadGeneration=0, interruptedLoad=false;
  let pending:{name:string;params:Params}[]=[];
  win[disableKey]=!permitted();

  function sendReady(name:string,params:Params):void {
    if(!permitted()||interruptedLoad||state!=='ready'||!win.ym)return;
    win[disableKey]=false;
    if(!counterActive){
      // Disable non-course data collection features. No user ID, replay, or commerce.
      win.ym(id,'init',{
        defer:true,clickmap:false,trackLinks:false,webvisor:false,sendTitle:false,
        accurateTrackBounce:false,ecommerce:false,trackHash:false,disableYtm:true,
      });
      counterActive=true;
      win.ym(id,'hit',location.origin+location.pathname,{referer:''});
    }
    win.ym(id,'reachGoal',name,params);
  }
  function load():void {
    if(!permitted()||interruptedLoad||state!=='idle')return;
    win[disableKey]=false;
    if(win.ym){ state='ready'; const work=pending;pending=[];for(const e of work)sendReady(e.name,e.params);return; }
    state='loading';
    const generation=++loadGeneration;
    // The standard SDK bootstrap is empty until the script has actually loaded.
    // All game calls stay in our own bounded queue so withdrawal can cancel them.
    const queue:Ym=function(){(queue.a??=[]).push(arguments);};
    queue.l=Date.now();stub=queue;win.ym=queue;
    script=document.createElement('script');script.src='https://mc.yandex.ru/metrika/tag.js';
    script.async=true;script.referrerPolicy='no-referrer';
    script.onload=()=>{
      if(generation!==loadGeneration||!permitted()||interruptedLoad)return;
      state='ready';const work=pending;pending=[];
      try{for(const e of work)if(permitted())sendReady(e.name,e.params);}
      catch{state='failed';pending=[];}
    };
    script.onerror=()=>{if(generation===loadGeneration){state='failed';pending=[];if(stub)stub.a=[];}};
    document.head.appendChild(script);
  }
  function send(name:string,params:Params):void {
    if(!permitted()||interruptedLoad||state==='failed')return;
    if(state==='ready'){sendReady(name,params);return;}
    if(pending.length<64)pending.push({name,params});
    if(state==='idle')load();
  }
  function stop():void {
    // Official per-counter opt-out, plus documented SPA destruction:
    // https://yandex.ru/support/metrica/ru/general/user-opt-out
    // https://yandex.ru/support/metrica/ru/code/counter-spa-setup
    win[disableKey]=true;pending=[];
    if(stub)stub.a=[];
    if(state==='loading'){
      // A script request already in flight cannot always be recalled. Never
      // let its callbacks send queued events; use a fresh document on re-enable.
      interruptedLoad=true;loadGeneration++;script?.remove();script=null;
      state='idle';
    }else if(counterActive){
      try{win.ym?.(id,'destruct');}catch{ /* disabled flag remains set */ }
      counterActive=false;
    }
  }
  return { send,stop,needsReload:()=>interruptedLoad };
}

function browserStorage():ConsentStorage|undefined {
  try {return typeof localStorage==='undefined'?undefined:localStorage;}
  catch{return undefined;}
}
const consent=createConsentStore(browserStorage());
export function getAnalyticsConsent():AnalyticsConsent {return consent.get();}
const transport=makeWebSink(counterId,()=>consent.get()==='granted');
const gated=createConsentGate(getAnalyticsConsent,transport.send);
function haltCollection():void {gated.reset();transport.stop();}
export function setAnalyticsConsent(value:'granted'|'denied'):void {
  if(value!=='granted'&&value!=='denied')return;
  const persisted=consent.set(value);
  if(value==='denied'){haltCollection();return;}
  // In-flight tag cancellation can race SDK execution. The choice is saved
  // before this rare reload; the game returns to its menu and never loses credits.
  if(transport.needsReload()&&persisted&&typeof window!=='undefined')window.location.reload();
}
if(typeof window!=='undefined')window.addEventListener('storage',event=>{
  if(event.key===ANALYTICS_CONSENT_KEY||event.key===null) {
    consent.sync(event.key===null?null:event.newValue);
    if(consent.get()!=='granted')haltCollection();
  }
});

let serial = 0;
function freshId(): string {
  return globalThis.crypto?.randomUUID?.() ?? 'f-' + Date.now().toString(36) + '-' + (++serial);
}
export const { startAttempt, track } = createAnalytics(gated.send, freshId);
