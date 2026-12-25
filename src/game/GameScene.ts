import Phaser from 'phaser';
import { Harbor, TARGET, type Dock } from './Harbor';
import { drawChart, DOCK_NAMES } from './Chart';
function el<T extends HTMLElement = HTMLElement>(id: string): T { return document.getElementById(id) as T; }
export class GameScene extends Phaser.Scene {
  private readonly harbor = new Harbor();
  private chart!: Phaser.Textures.CanvasTexture;
  private hideToastAt = 0;
  constructor() { super('GameScene'); }
  create(): void {
    const texture = this.textures.createCanvas('harbor-chart', Math.max(1,Math.round(this.scale.width)), Math.max(1,Math.round(this.scale.height)));
    if (!texture) throw new Error('Не удалось открыть карту');
    this.chart = texture; const image = this.add.image(0,0,texture.key).setOrigin(0);
    this.scale.on('resize', (size:{width:number;height:number}) => {
      texture.setSize(Math.max(1,Math.round(size.width)),Math.max(1,Math.round(size.height)));
      image.setDisplaySize(texture.width,texture.height); this.redraw();
    });
    for (const route of [0,1] as Dock[]) el('route'+route).onclick = () => this.choose(route);
    el('action').onclick = () => this.harbor.status === 'paused' ? this.togglePause() : this.start();
    el('pause').onclick = () => this.togglePause();
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.harbor.status === 'active') this.togglePause(); });
    window.addEventListener('keydown', e => {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      if (['Escape','KeyP'].includes(e.code) && ['active','paused'].includes(this.harbor.status)) {
        e.preventDefault(); this.togglePause(); return;
      }
      if (this.harbor.status !== 'active') return;
      if (['Digit1','Digit2','Space'].includes(e.code)) {
        e.preventDefault(); this.choose(e.code === 'Space' ? (1-this.harbor.route) as Dock : e.code === 'Digit1' ? 0 : 1);
      }
    });
    this.redraw(); this.hud();
  }
  private togglePause(): void {
    if (this.harbor.status === 'active') {
      this.harbor.pause(); el('eyebrow').textContent = 'РАДИОПАУЗА';
      el('title').textContent = 'Порт на паузе'; el('description').textContent = 'Время остановлено. Паромы продолжат с тех же позиций.';
      el('action').textContent = 'Продолжить'; el('overlay').hidden = false; el('action').focus();
    } else if (this.harbor.status === 'paused') {
      this.harbor.resume(); el('overlay').hidden = true; el('pause').focus();
    }
    this.hud();
  }
  private choose(route: Dock): void {
    if (this.harbor.status !== 'active') return;
    this.harbor.choose(route); this.hud();
    this.toast('Путь открыт: '+DOCK_NAMES[route], 'route');
  }
  private toast(text:string,kind:string):void {
    const out=el('toast');out.hidden=false;out.textContent=text;out.dataset.kind=kind;
    this.hideToastAt=this.harbor.elapsed+2.6;
  }
  private start(): void {
    this.harbor.start(); el('overlay').hidden = true; el('toast').hidden = true;
    el('message').textContent = 'Первый паром идёт на ▲ Русский. Этот путь уже открыт.';
    this.hud(); this.redraw();
  }
  private hud(): void {
    const h = this.harbor;
    el<HTMLButtonElement>('pause').disabled = h.status !== 'active' && h.status !== 'paused';
    el('phase').textContent = (h.phase+1)+' / 3'; el('phase-line').textContent = 'Фаза '+(h.phase+1)+' · '+h.settings.name;
    el('score').textContent = String(h.score).padStart(4,'0');
    el('lives').textContent = '●'.repeat(h.lives)+'○'.repeat(3-h.lives); el('lives').setAttribute('aria-label',String(h.lives)+' из 3'); el('delivered').textContent = h.delivered+' / '+TARGET;
    for (const route of [0,1]) {
      const button = el<HTMLButtonElement>('route'+route); button.disabled = h.status !== 'active';
      button.setAttribute('aria-pressed',String(h.route === route));
    }
  }
  private redraw(): void { drawChart(this.chart.context, this.harbor); this.chart.refresh(); }
  update(_time: number, delta: number): void {
    if (!this.chart || this.harbor.status !== 'active') return;
    const events = this.harbor.step(Math.min(delta / 1000, 0.1));
    if (!el('toast').hidden && this.harbor.elapsed >= this.hideToastAt) el('toast').hidden = true;
    if (events.includes('lock')) this.toast('Буй пройден · путь закреплён','route');
    if (events.includes('delivery')) { el('message').textContent = 'Швартовка прошла точно. Паром доставлен!'; this.toast('✓ Паром у причала','good'); }
    if (events.includes('error')) { el('message').textContent = 'Не тот причал. Следи за знаком над рубкой.'; this.toast('× Ошибка маршрута','error'); }
    if (events.includes('spawn')) {
      const last = this.harbor.boats.at(-1); if (last) el('message').textContent = 'Приближается паром: '+DOCK_NAMES[last.dock];
    }
    if (events.includes('phase')) { el('message').textContent = 'Новый этап: '+this.harbor.settings.name+'. Паромы идут быстрее.'; this.toast('Этап '+(this.harbor.phase+1)+' / 3','good'); }
    if (events.includes('win') || events.includes('lose')) {
      el('toast').hidden = true; el('eyebrow').textContent = 'ЖУРНАЛ СМЕНЫ'; el('title').textContent = events.includes('win') ? 'Смена завершена!' : 'Смена прервана';
      el('description').textContent = 'Доставлено: '+this.harbor.delivered+'. Очки: '+this.harbor.score+'.';
      el('action').textContent = 'Начать заново'; el('overlay').hidden = false; el('action').focus();
    }
    if (events.length) this.hud();
    this.redraw();
  }
}
