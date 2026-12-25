export type Dock = 0 | 1;
export type Lane = 0 | 1 | 2;
export type Mode = 'normal' | 'training';
export type Supply = 'repair' | 'slow' | 'shield';
export type Status = 'ready' | 'paused' | 'active' | 'won' | 'lost';
export type Signal = 'spawn' | 'lock' | 'delivery' | 'error' | 'phase' | 'win' | 'lose' | 'clear' | 'repair' | 'reveal' | 'protected' | 'slow_end' | 'rush_warning' | 'rush_start' | 'rush_end';
export type Reason = 'wrong_dock' | 'crossing';
export type Boat = {
  id: number; dock: Dock; path: Dock | null; progress: number; approach: Lane;
  travel: number; crossing: boolean; yielded: boolean; hold: number; conflict: boolean;
  express?: boolean; surge?: boolean; requestPending?: boolean; requestRevealed?: boolean;
};

export const TARGET = 130, TRAINING_TARGET = 18, LIMIT = 3, FORK = .54, YIELD_TIME = 1.8;
export const EXPRESS_FACTOR = .72, EXPRESS_BONUS = 60, REVEAL_POINT = .18;
export const SURGE_FACTOR = .58, SURGE_BONUS = 90, RUSH_WARNING_SECONDS = 3;
export const SLOW_FACTOR = .60, SLOW_DURATION = 8;
export const SUPPLIES = {
  repair: { price: 850, limit: 2, name: 'Ремонт' },
  slow: { price: 600, limit: 3, name: 'Замедление' },
  shield: { price: 900, limit: 2, name: 'Страховка' }
} as const;
export const SUPPLY_IDS: Supply[] = ['repair','slow','shield'];
export const PHASES = [
  { from: 0, name: 'Разгон', travel: 7.8, interval: 5.8, wave: .35, points: 100 },
  { from: 5, name: 'Две диспетчерские линии', travel: 7.5, interval: 12.6, wave: 1.0, points: 120 },
  { from: 28, name: 'Час пик', travel: 6.9, interval: 12.15, wave: 1.1, points: 140 },
  { from: 70, name: 'Штормовой поток', travel: 6.6, interval: 12.2, wave: .65, points: 170 },
] as const;
const PAIR_GAPS = [.9, 3.4, 1.5, 4.2] as const;
const FIRST_TRAVEL = 6.6;
export const REPAIR_STREAK = 12;
const FIRST_ARRIVAL = 5.4;
const PEAK_TRAVEL_GAIN = 1.0;
const PEAK_INTERVAL_GAIN = 1.5;
const LEGACY_PEAK_END = 112;
const FINAL_TRAVEL_GAIN = .60;
const FINAL_INTERVAL_GAIN = .80;
const TRIAD_ORDER: readonly Lane[] = [0,1,2];

export class Harbor {
  status: Status = 'ready';
  mode: Mode = 'normal';
  supplies: Record<Supply,number> = {repair:0,slow:0,shield:0};
  slowRemaining = 0;
  insured = false;
  spent = 0;
  routes: [Dock,Dock,Dock] = [0,0,0];
  phase = 0; elapsed = 0; delivered = 0; score = 0; lives = LIMIT; mistakes = 0;
  streak = 0; longestStreak = 0; lastReward = 0; lastReason: Reason = 'wrong_dock';
  mistakesThisStep: { mistakes: number; reason: Reason }[] = [];
  boats: Boat[] = [];
  private next = 0;
  private serial = 0;
  private waveIndex = 0;
  private partner: Dock | null = null;
  private waveRemainder = 0;
  private crossingLane: Lane | null = null;
  private lastRequested: [Dock,Dock,Dock] = [0,0,0];
  // The final stage alternates a short speed burst and a normal three-ship round.
  private triadIndex = 0;
  private triadQueue: {lane:Lane;nextGap:number}[] = [];
  private triadRush = false;
  private hiddenLane: Lane|null = null;
  private expressLane: Lane|null = null;
  private sameRushLane: Lane|null = null;
  private warningSent = false;
  rushWave = 0;

  private readonly rng: () => number;
  constructor(rng: () => number = Math.random) { this.rng = rng; }

  get target(): number { return this.mode === 'training' ? TRAINING_TARGET : TARGET; }
  private threshold(phase: number): number { return this.mode === 'training' ? [0,3,8,12][phase] : PHASES[phase].from; }
  get route(): Dock { return this.routes[0]; }
  get openLanes(): 1|2|3 { return this.phase===0 ? 1 : this.phase===3 ? 3 : 2; }
  get rushActive(): boolean {
    return (this.status==='active'||this.status==='paused') &&
      ((this.triadRush&&this.triadQueue.length>0)||this.boats.some(b=>b.surge));
  }
  get rushIn(): number|null {
    if(this.phase!==3||!['active','paused'].includes(this.status)||
      this.triadIndex%2!==0||this.triadQueue.length>0||this.rushActive)return null;
    return this.realSeconds(Math.max(0,this.next));
  }
  get settings() { return PHASES[this.phase]; }
  get nextArrival(): number { return this.next; }
  get pressure(): number {
    if(this.mode==='training')return 0;
    // Keep the old pressure curve in phase three, even though the full shift has grown.
    if(this.phase===2)return (this.delivered-PHASES[2].from)/(LEGACY_PEAK_END-PHASES[2].from);
    if(this.phase===3)return Math.min(1,(this.delivered-PHASES[3].from)/(TARGET-PHASES[3].from));
    return 0;
  }
  get incoming(): Boat | undefined {
    return this.boats.filter(b => b.path === null).sort((a,b) => this.untilFork(a)-this.untilFork(b))[0];
  }
  incomingFor(approach: Lane): Boat | undefined {
    return this.boats.filter(b => b.approach === approach && b.path === null)
      .sort((a,b) => this.untilFork(a)-this.untilFork(b))[0];
  }
  get priority(): Boat | undefined {
    return this.boats.filter(b => b.path === null && b.crossing && !b.yielded)
      .sort((a,b) => this.untilFork(a)-this.untilFork(b))[0];
  }
  untilFork(b: Boat): number {
    return this.realSeconds(Math.max(0,(FORK-b.progress)*b.travel)+b.hold);
  }
  private realSeconds(sim:number):number {
    const capacity = this.slowRemaining*SLOW_FACTOR;
    return sim <= capacity ? sim/SLOW_FACTOR : sim+this.slowRemaining*(1-SLOW_FACTOR);
  }
  canBuy(id: Supply): boolean {
    if (!['active','paused'].includes(this.status) || this.supplies[id]>=SUPPLIES[id].limit) return false;
    if (id==='repair') return this.lives<LIMIT;
    if (id==='slow') return this.slowRemaining===0;
    return !this.insured;
  }
  buy(id: Supply, debit: (cost:number)=>boolean): boolean {
    const price = SUPPLIES[id].price;
    if (!this.canBuy(id) || !debit(price)) return false;
    this.supplies[id]++; this.spent += price;
    if (id==='repair') this.lives++;
    else if (id==='slow') this.slowRemaining = SLOW_DURATION;
    else this.insured = true;
    return true;
  }
  abandon(): void { if (this.status==='paused') this.status='ready'; }

  start(mode: Mode = 'normal'): void {
    this.mode = mode; this.supplies = {repair:0,slow:0,shield:0}; this.slowRemaining=0; this.insured=false; this.spent=0;
    this.status = 'active'; this.routes = [0,0,0]; this.phase = 0;
    this.elapsed = 0; this.delivered = 0; this.score = 0; this.lives = LIMIT; this.mistakes = 0;
    this.serial = 0; this.streak = 0; this.longestStreak = 0; this.lastReward = 0; this.boats = [];
    this.waveIndex = 0; this.partner = null; this.waveRemainder = 0; this.crossingLane = null;
    this.lastRequested = [0,0,0]; this.mistakesThisStep = [];
    this.triadIndex=0;this.triadQueue=[];this.triadRush=false;this.hiddenLane=null;this.expressLane=null;
    this.sameRushLane=null;this.warningSent=false;this.rushWave=0;
    this.spawn(0, true); this.next = FIRST_ARRIVAL;
  }
  pause(): void { if (this.status === 'active') this.status = 'paused'; }
  resume(): void { if (this.status === 'paused') this.status = 'active'; }
  choose(route: Dock, approach: Lane = 0): void {
    if (this.status === 'active' && approach < this.openLanes) this.routes[approach] = route;
  }
  yieldWay(): boolean {
    const b = this.priority;
    if (this.status !== 'active' || !b) return false;
    b.yielded = true; b.hold = YIELD_TIME; return true;
  }

  private spawn(approach: Lane, first = false): void {
    const id = ++this.serial;
    const previous = this.lastRequested[approach];
    // In the short tutorial each arrival requires the other destination.
    // Afterwards requests are biased to change, but are not deterministic.
    const surge = this.phase===3&&this.triadRush;
    const dock = (surge ? (this.sameRushLane===approach?previous:1-previous)
      : this.phase===0 ? id%2
      : this.waveIndex===0 ? 1-this.routes[approach]
      : this.rng()<.70 ? 1-previous : previous) as Dock;
    this.lastRequested[approach] = dock;
    const crossing = this.phase>=2 && !surge && this.crossingLane===approach;
    // Never stack a hidden destination, express and tug on a single ferry.
    // A standard confirmation always has over two simulated seconds left before the buoy.
    const requestPending = !crossing&&!surge&&(this.phase===3 ? this.hiddenLane===approach
      : this.phase===2&&(this.waveIndex%3===1||(this.pressure>.48&&this.waveIndex%3===2)));
    const express = !crossing&&!surge&&!requestPending&&(this.phase===3 ? this.expressLane===approach
      : this.phase>=1&&this.waveIndex>=2&&(this.waveIndex%3===2||(this.phase===2&&this.pressure>.40&&this.waveIndex%2===0)));
    const baseTravel = this.settings.travel-(this.phase===3?FINAL_TRAVEL_GAIN:PEAK_TRAVEL_GAIN)*this.pressure;
    const travel = first?FIRST_TRAVEL:baseTravel*(surge?SURGE_FACTOR:express?EXPRESS_FACTOR:1)*(this.mode==='training'?1.12:1);
    this.boats.push({
      id, dock, approach, path: null, progress: first ? .10 : 0, travel,
      crossing, yielded: false, hold: 0, conflict: false,
      express, surge, requestPending, requestRevealed: false,
    });
  }

  private launchTriad(events:Signal[]):void {
    const queued=this.triadQueue.shift();
    if(queued){
      this.spawn(queued.lane);this.next=queued.nextGap;
      if(this.triadQueue.length===0)this.triadIndex++;
      events.push('spawn');return;
    }
    const surge=this.triadIndex%2===0;
    // At the transition, a prior-stage buoy may still have a pending request.
    // Do not begin the first rush while that request (possibly a tug) is unresolved.
    if(surge&&this.boats.some(b=>b.path===null)){this.next=.15;return;}
    this.triadRush=surge;
    const lead=this.triadIndex%3;
    const order=[TRIAD_ORDER[lead],TRIAD_ORDER[(lead+1)%3],TRIAD_ORDER[(lead+2)%3]];
    if(surge){
      this.crossingLane=null;this.hiddenLane=null;this.expressLane=null;
      // Every speed burst changes at least two of the previously requested routes,
      // without reading the player's currently chosen switches.
      this.sameRushLane=this.triadIndex!==0&&this.rng()<.28?order[Math.floor(this.rng()*3)%3]:null;
      this.rushWave++;events.push('rush_start');
    }else{
      this.sameRushLane=null;this.crossingLane=order[0];this.hiddenLane=order[1];
      this.expressLane=this.triadIndex%4===3||this.pressure>.45?order[2]:null;
    }
    const gap1=surge?.92-this.pressure*.07:1.35;
    const gap2=surge?1.04-this.pressure*.07:2.05;
    const interval=this.settings.interval-FINAL_INTERVAL_GAIN*this.pressure+(this.rng()*2-1)*this.settings.wave;
    this.triadQueue=[{lane:order[1],nextGap:gap2},{lane:order[2],nextGap:interval-gap1-gap2}];
    this.spawn(order[0]);this.next=gap1;events.push('spawn');
  }

  private launch(events: Signal[]): void {
    if(this.phase===3){this.launchTriad(events);return;}
    if (this.phase === 0) {
      // End the onboarding cleanly: there is no old single-lane boat when B opens.
      if (this.delivered + this.boats.filter(b => !b.conflict && (b.path === null || b.path === b.dock)).length >= this.threshold(1)) {
        this.next = .15; return;
      }
      this.spawn(0);
      this.next = this.settings.interval + (this.serial % 2 ? -1 : 1)*this.settings.wave;
    } else if (this.partner !== null) {
      this.spawn(this.partner);
      this.partner = null; this.waveIndex++; this.next = this.waveRemainder;
    } else {
      const lead = (this.waveIndex % 2) as Dock;
      const gap = PAIR_GAPS[this.waveIndex % PAIR_GAPS.length] * (1-this.pressure*.22);
      // Each wave has exactly two ferries, one per independent approach.
      // There is at most one tug warning in a wave, always visible from spawn.
      this.crossingLane = this.phase === 2 && (this.waveIndex % 3 !== 0 || this.pressure >= .55)
        ? ((this.waveIndex >> 1) % 2) as Dock : null;
      this.spawn(lead);
      this.partner = (1-lead) as Dock;
      this.waveRemainder = this.settings.interval - PEAK_INTERVAL_GAIN*this.pressure
        + (this.rng()*2-1)*this.settings.wave - gap;
      this.next = gap;
    }
    events.push('spawn');
  }

  private mistake(reason: Reason, events: Signal[]): void {
    this.lastReason = reason; this.streak = 0; this.mistakes++;
    this.mistakesThisStep.push({ mistakes: this.mistakes, reason });
    events.push('error');
    if(this.insured){this.insured=false;events.push('protected');}
    else this.lives--;
    if (this.lives === 0) { this.status = 'lost'; events.push('lose'); }
  }
  private landed(boat: Boat, events: Signal[]): void {
    this.streak++; this.longestStreak = Math.max(this.longestStreak, this.streak);
    this.lastReward = this.settings.points + (this.streak % 3 === 0 ? 50 : 0) + (boat.express?EXPRESS_BONUS:0) + (boat.surge?SURGE_BONUS:0);
    this.score += this.lastReward; this.delivered++; events.push('delivery');
    if (this.streak % REPAIR_STREAK === 0 && this.lives < LIMIT) { this.lives++; events.push('repair'); }
    if (this.phase+1 < PHASES.length && this.delivered >= this.threshold(this.phase+1)) {
      this.phase++; events.push('phase');
      if (this.phase === 1) this.next = Math.min(this.next,.45);
      if (this.phase === 3) {
        this.partner=null;this.crossingLane=null;
        this.next=Math.max(this.next,RUSH_WARNING_SECONDS);
      }
    }
    if (this.delivered === this.target) { this.status = 'won'; events.push('win'); }
  }
  step(seconds: number): Signal[] {
    if (this.status !== 'active' || seconds <= 0) return [];
    const events: Signal[] = [];
    const wasRush=this.rushActive;
    this.mistakesThisStep = [];
    this.elapsed += seconds;
    const slowed=Math.min(seconds,this.slowRemaining);
    this.slowRemaining=Math.max(0,this.slowRemaining-slowed);
    if(slowed>0&&this.slowRemaining===0)events.push('slow_end');
    const simSeconds=seconds-slowed+slowed*SLOW_FACTOR;
    this.next -= simSeconds;
    if (this.next <= 0) this.launch(events);
    for (const b of this.boats) {
      let dt = simSeconds;
      if (b.hold > 0) {
        const held = Math.min(dt,b.hold); b.hold = Math.max(0,b.hold-held);
        dt -= held; if (b.hold === 0) events.push('clear');
      }
      b.progress += dt/b.travel;
      if(b.requestPending && b.progress>=REVEAL_POINT){
        b.requestPending=false;b.requestRevealed=true;events.push('reveal');
      }
      if (b.path === null && b.progress >= FORK) {
        b.path = this.routes[b.approach]; events.push('lock');
        if (b.crossing && !b.yielded) { b.conflict = true; this.mistake('crossing',events); }
      }
      if (this.status !== 'active') break;
      if (b.progress >= 1 && !b.conflict) {
        if (b.path === b.dock) this.landed(b,events); else this.mistake('wrong_dock',events);
      }
      if (this.status !== 'active') break;
    }
    this.boats = this.boats.filter(b => b.progress < 1);
    if(wasRush&&!this.rushActive)events.push('rush_end');
    const countdown=this.rushIn;
    if(countdown!==null&&countdown<=RUSH_WARNING_SECONDS){
      if(!this.warningSent){this.warningSent=true;events.push('rush_warning');}
    }else this.warningSent=false;
    return events;
  }
}
