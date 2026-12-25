export type Dock = 0 | 1;
export type Status = 'ready' | 'active' | 'won' | 'lost';
export type Signal = 'spawn' | 'lock' | 'delivery' | 'error' | 'win' | 'lose';
export type Boat = { id: number; dock: Dock; path: Dock | null; progress: number };
export const TARGET = 8;
export const LIMIT = 3;
export const FORK = 0.54;
const TRAVEL = 9;
const ARRIVAL = 10.5;
export class Harbor {
  status: Status = 'ready';
  route: Dock = 0;
  elapsed = 0;
  delivered = 0;
  score = 0;
  lives = LIMIT;
  boats: Boat[] = [];
  private next = 0;
  private serial = 0;
  constructor(private readonly random: () => number = Math.random) {}
  start(): void {
    this.status = 'active'; this.route = 0; this.elapsed = 0; this.delivered = 0;
    this.score = 0; this.lives = LIMIT; this.serial = 0; this.boats = [];
    this.spawn(true); this.next = ARRIVAL - 2;
  }
  choose(route: Dock): void { if (this.status === 'active') this.route = route; }
  private spawn(first = false): void {
    this.boats.push({ id: ++this.serial, dock: first ? 0 : this.random() < 0.5 ? 0 : 1, path: null, progress: first ? 0.18 : 0 });
  }
  step(seconds: number): Signal[] {
    if (this.status !== 'active') return [];
    const events: Signal[] = [];
    this.elapsed += seconds; this.next -= seconds;
    if (this.next <= 0) { this.spawn(); this.next += ARRIVAL; events.push('spawn'); }
    for (const boat of this.boats) {
      boat.progress += seconds / TRAVEL;
      if (boat.path === null && boat.progress >= FORK) { boat.path = this.route; events.push('lock'); }
      if (boat.progress < 1) continue;
      if (boat.path === boat.dock) { this.score += 100; this.delivered++; events.push('delivery'); }
      else { this.lives--; events.push('error'); }
      if (this.delivered >= TARGET || this.lives <= 0) {
        this.status = this.lives <= 0 ? 'lost' : 'won'; events.push(this.status === 'won' ? 'win' : 'lose'); break;
      }
    }
    this.boats = this.boats.filter(boat => boat.progress < 1);
    return events;
  }
}
