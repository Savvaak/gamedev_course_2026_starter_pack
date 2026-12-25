export type Dock = 0 | 1;
export type Status = 'ready' | 'paused' | 'active' | 'won' | 'lost';
export type Signal = 'spawn' | 'lock' | 'delivery' | 'error' | 'phase' | 'win' | 'lose';
export type Boat = { id: number; dock: Dock; path: Dock | null; progress: number };
export const TARGET = 20;
export const PHASES = [
  { from: 0, name: 'Тихая вода', travel: 11.8, interval: 13.2, points: 100 },
  { from: 7, name: 'Вечерний прилив', travel: 10.4, interval: 12, points: 120 },
  { from: 15, name: 'Последние огни', travel: 9.2, interval: 10.6, points: 140 },
] as const;
export const LIMIT = 3;
export const FORK = 0.54;

export class Harbor {
  status: Status = 'ready';
  route: Dock = 0;
  elapsed = 0;
  delivered = 0;
  score = 0;
  lives = LIMIT;
  boats: Boat[] = [];
  phase = 0;
  get settings() { return PHASES[this.phase]; }
  get nextArrival(): number { return this.next; }
  pause(): void { if (this.status === 'active') this.status = 'paused'; }
  resume(): void { if (this.status === 'paused') this.status = 'active'; }
  private next = 0;
  private serial = 0;
  constructor(private readonly random: () => number = Math.random) {}
  start(): void {
    this.status = 'active'; this.route = 0; this.elapsed = 0; this.delivered = 0;
    this.score = 0; this.lives = LIMIT; this.serial = 0; this.boats = []; this.phase = 0;
    this.spawn(true); this.next = this.settings.interval - 2;
  }
  choose(route: Dock): void { if (this.status === 'active') this.route = route; }
  private spawn(first = false): void {
    this.boats.push({ id: ++this.serial, dock: first ? 0 : this.random() < 0.5 ? 0 : 1, path: null, progress: first ? 0.18 : 0 });
  }
  step(seconds: number): Signal[] {
    if (this.status !== 'active') return [];
    const events: Signal[] = [];
    this.elapsed += seconds; this.next -= seconds;
    if (this.next <= 0) { this.spawn(); this.next += this.settings.interval; events.push('spawn'); }
    for (const boat of this.boats) {
      boat.progress += seconds / this.settings.travel;
      if (boat.path === null && boat.progress >= FORK) { boat.path = this.route; events.push('lock'); }
      if (boat.progress < 1) continue;
      if (boat.path === boat.dock) { this.score += this.settings.points; this.delivered++; events.push('delivery');
        if (this.phase + 1 < PHASES.length && this.delivered >= PHASES[this.phase+1].from) { this.phase++; events.push('phase'); } }
      else { this.lives--; events.push('error'); }
      if (this.delivered >= TARGET || this.lives <= 0) {
        this.status = this.lives <= 0 ? 'lost' : 'won'; events.push(this.status === 'won' ? 'win' : 'lose'); break;
      }
    }
    this.boats = this.boats.filter(boat => boat.progress < 1);
    return events;
  }
}
