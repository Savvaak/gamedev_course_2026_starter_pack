export type Dock = 0 | 1;
export type Mode = 'normal' | 'training';
export type Supply = 'repair' | 'slow' | 'shield';
export type Status = 'ready' | 'paused' | 'active' | 'won' | 'lost';
export type Signal = 'spawn' | 'lock' | 'delivery' | 'error' | 'phase' | 'win' | 'lose' | 'clear' | 'repair' | 'reveal' | 'protected' | 'slow_end';
export type Reason = 'wrong_dock' | 'crossing';
export type Boat = {
  id: number; dock: Dock; path: Dock | null; progress: number; approach: Dock;
  travel: number; crossing: boolean; yielded: boolean; hold: number; conflict: boolean;
  express?: boolean; requestPending?: boolean; requestRevealed?: boolean;
};

export const TARGET = 112, TRAINING_TARGET = 15, LIMIT = 3, FORK = .54, YIELD_TIME = 1.8;
export const EXPRESS_FACTOR = .72, EXPRESS_BONUS = 60, REVEAL_POINT = .18;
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
] as const;
const PAIR_GAPS = [.9, 3.4, 1.5, 4.2] as const;
const FIRST_TRAVEL = 6.6;
export const REPAIR_STREAK = 12;
const FIRST_ARRIVAL = 5.4;
const PEAK_TRAVEL_GAIN = 1.0;
const PEAK_INTERVAL_GAIN = 1.5;

export class Harbor {
  status: Status = 'ready';
  mode: Mode = 'normal';
  supplies: Record<Supply,number> = {repair:0,slow:0,shield:0};
  slowRemaining = 0;
  insured = false;
  spent = 0;
  routes: [Dock, Dock] = [0, 0];
  phase = 0; elapsed = 0; delivered = 0; score = 0; lives = LIMIT; mistakes = 0;
  streak = 0; longestStreak = 0; lastReward = 0; lastReason: Reason = 'wrong_dock';
  mistakesThisStep: { mistakes: number; reason: Reason }[] = [];
  boats: Boat[] = [];
  private next = 0;
  private serial = 0;
  private waveIndex = 0;
  private partner: Dock | null = null;
  private waveRemainder = 0;
  private crossingLane: Dock | null = null;
  private lastRequested: [Dock, Dock] = [0, 0];

  private readonly rng: () => number;
  constructor(rng: () => number = Math.random) { this.rng = rng; }

  get target(): number { return this.mode === 'training' ? TRAINING_TARGET : TARGET; }
  private threshold(phase: number): number { return this.mode === 'training' ? [0,3,8][phase] : PHASES[phase].from; }
  get route(): Dock { return this.routes[0]; }
  get settings() { return PHASES[this.phase]; }
  get nextArrival(): number { return this.next; }
  get pressure(): number {
    return this.phase === 2 && this.mode === 'normal' ? (this.delivered - PHASES[2].from) / (TARGET - PHASES[2].from) : 0;
  }
  get incoming(): Boat | undefined {
    return this.boats.filter(b => b.path === null).sort((a,b) => this.untilFork(a)-this.untilFork(b))[0];
  }
  incomingFor(approach: Dock): Boat | undefined {
    return this.boats.filter(b => b.approach === approach && b.path === null)
      .sort((a,b) => this.untilFork(a)-this.untilFork(b))[0];
  }
  get priority(): Boat | undefined {
    return this.boats.filter(b => b.path === null && b.crossing && !b.yielded)
      .sort((a,b) => this.untilFork(a)-this.untilFork(b))[0];
  }
  untilFork(b: Boat): number {
    const sim = Math.max(0,(FORK-b.progress)*b.travel)+b.hold;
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
    this.status = 'active'; this.routes = [0,0]; this.phase = 0;
    this.elapsed = 0; this.delivered = 0; this.score = 0; this.lives = LIMIT; this.mistakes = 0;
    this.serial = 0; this.streak = 0; this.longestStreak = 0; this.lastReward = 0; this.boats = [];
    this.waveIndex = 0; this.partner = null; this.waveRemainder = 0; this.crossingLane = null;
    this.lastRequested = [0,0]; this.mistakesThisStep = [];
    this.spawn(0, true); this.next = FIRST_ARRIVAL;
  }
  pause(): void { if (this.status === 'active') this.status = 'paused'; }
  resume(): void { if (this.status === 'paused') this.status = 'active'; }
  choose(route: Dock, approach: Dock = 0): void {
    if (this.status === 'active' && (approach === 0 || this.phase >= 1)) this.routes[approach] = route;
  }
  yieldWay(): boolean {
    const b = this.priority;
    if (this.status !== 'active' || !b) return false;
    b.yielded = true; b.hold = YIELD_TIME; return true;
  }

  private spawn(approach: Dock, first = false): void {
    const id = ++this.serial;
    const previous = this.lastRequested[approach];
    // In the short tutorial each arrival requires the other destination.
    // Afterwards requests are biased to change, but are not deterministic.
    const dock = (this.phase === 0 ? id % 2
      : this.waveIndex === 0 ? 1-this.routes[approach]
      : this.rng() < .70 ? 1-previous : previous) as Dock;
    this.lastRequested[approach] = dock;
    const crossing = this.phase===2 && this.crossingLane===approach;
    // Never stack a hidden destination, express and tug on a single ferry.
    // A standard confirmation always has over two simulated seconds left before the buoy.
    const requestPending = this.phase===2 && !crossing && (this.waveIndex%3===1 || (this.pressure>.48 && this.waveIndex%3===2));
    const express = this.phase>=1 && this.waveIndex>=2 && !crossing && !requestPending
      && (this.waveIndex%3===2 || (this.phase===2 && this.pressure>.40 && this.waveIndex%2===0));
    const baseTravel = this.settings.travel-PEAK_TRAVEL_GAIN*this.pressure;
    const travel = first ? FIRST_TRAVEL : baseTravel*(express?EXPRESS_FACTOR:1)*(this.mode==='training'?1.12:1);
    this.boats.push({
      id, dock, approach, path: null, progress: first ? .10 : 0, travel,
      crossing, yielded: false, hold: 0, conflict: false,
      express, requestPending, requestRevealed: false,
    });
  }

  private launch(events: Signal[]): void {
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
    this.lastReward = this.settings.points + (this.streak % 3 === 0 ? 50 : 0) + (boat.express?EXPRESS_BONUS:0);
    this.score += this.lastReward; this.delivered++; events.push('delivery');
    if (this.streak % REPAIR_STREAK === 0 && this.lives < LIMIT) { this.lives++; events.push('repair'); }
    if (this.phase+1 < PHASES.length && this.delivered >= this.threshold(this.phase+1)) {
      this.phase++; events.push('phase');
      if (this.phase === 1) this.next = Math.min(this.next,.45);
    }
    if (this.delivered === this.target) { this.status = 'won'; events.push('win'); }
  }
  step(seconds: number): Signal[] {
    if (this.status !== 'active' || seconds <= 0) return [];
    const events: Signal[] = [];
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
    return events;
  }
}
