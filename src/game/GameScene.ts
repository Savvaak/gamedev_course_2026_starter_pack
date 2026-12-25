import Phaser from 'phaser';
import { Harbor, TARGET, LIMIT, REPAIR_STREAK, type Dock, type Signal } from './Harbor';
import { drawChart, DOCK_NAMES } from './Chart';
import { startAttempt, track } from './analytics';

function el<T extends HTMLElement = HTMLElement>(id: string): T { return document.getElementById(id) as T; }
function time(sec: number): string { const n = Math.floor(sec); return Math.floor(n/60)+':'+String(n%60).padStart(2,'0'); }
const LANES = ['А','Б'];
function personalBest(value = 0): number {
  try {
    const key='vvo-ferry.best.v1.1',old=Number(localStorage.getItem(key))||0;
    if(value>old)localStorage.setItem(key,String(value));
    return Math.max(value,old);
  } catch { return value; }
}

export class GameScene extends Phaser.Scene {
  private readonly harbor = new Harbor();
  private chart!: Phaser.Textures.CanvasTexture;
  private hideToastAt = 0;
  private briefingUntil = 0;
  private trafficStamp: [string,string] = ['',''];

  constructor() { super('GameScene'); }

  create(): void {
    const texture = this.textures.createCanvas('harbor-chart',Math.max(1,Math.round(this.scale.width)),Math.max(1,Math.round(this.scale.height)));
    if (!texture) throw new Error('Не удалось открыть карту');
    this.chart = texture; const image = this.add.image(0,0,texture.key).setOrigin(0);
    this.scale.on('resize',(size:{width:number;height:number}) => {
      texture.setSize(Math.max(1,Math.round(size.width)),Math.max(1,Math.round(size.height)));
      image.setDisplaySize(texture.width,texture.height); this.redraw();
    });
    for (const lane of [0,1] as Dock[]) for(const dock of [0,1] as Dock[]) {
      el('route'+(lane*2+dock)).onclick = () => this.choose(dock,lane,'pointer');
    }
    el('action').onclick = () => this.harbor.status==='paused' ? this.togglePause() : this.start();
    el('pause').onclick = () => this.togglePause();
    el('yield').onclick = () => this.yieldWay('pointer');
    document.addEventListener('visibilitychange',() => {
      if(document.hidden && this.harbor.status==='active')this.togglePause();
    });
    window.addEventListener('keydown',e=>this.handleKey(e));
    this.redraw(); this.hud();
  }

  private handleKey(e: KeyboardEvent): void {
    if(e.repeat || e.altKey || e.ctrlKey || e.metaKey)return;
    if(['Escape','KeyP'].includes(e.code) && ['active','paused'].includes(this.harbor.status)){
      e.preventDefault(); this.togglePause(); return;
    }
    if(this.harbor.status!=='active')return;
    if(e.code==='KeyH'){e.preventDefault();this.yieldWay('keyboard');return;}
    if(e.code==='Space'){
      e.preventDefault();this.choose((1-this.harbor.routes[0]) as Dock,0,'keyboard');return;
    }
    if(/^(Digit|Numpad)[1-4]$/.test(e.code)){
      const n=Number(e.code.at(-1))-1;
      const lane=Math.floor(n/2) as Dock,dock=(n%2) as Dock;
      e.preventDefault();this.choose(dock,lane,'keyboard');
    }
  }

  private togglePause(): void {
    if(this.harbor.status==='active'){
      this.harbor.pause();this.dialog('РАДИОПАУЗА','Порт на паузе','Время остановлено. Паромы продолжат с тех же позиций.','Продолжить');
    }else if(this.harbor.status==='paused'){
      this.harbor.resume();el('overlay').hidden=true;el('pause').focus();
    }
    this.hud();
  }

  private choose(dock: Dock, lane: Dock, input:'keyboard'|'pointer'): void {
    if(this.harbor.status!=='active' || (lane===1 && this.harbor.phase===0)) return;
    this.harbor.choose(dock,lane); track('first_action',{...this.stats(),input});
    this.hud();
    // A persistent status on the chosen button avoids covering the other lane.
    if(this.harbor.phase===0)this.toast('Вход А → '+DOCK_NAMES[dock],'route');
  }
  private yieldWay(input:'keyboard'|'pointer'): void {
    const priority=this.harbor.priority;
    if(this.harbor.yieldWay() && priority){
      track('first_action',{...this.stats(),input});
      this.toast('Буксир проходит · вход '+LANES[priority.approach],'good');
      el('message').textContent='Паром '+LANES[priority.approach]+' ждёт буксир. Другой вход остаётся свободным.';
      this.hud();
    }
  }
  private dialog(kicker:string,title:string,body:string,action:string): void {
    el('eyebrow').textContent=kicker;el('title').textContent=title;el('description').textContent=body;
    el('action').textContent=action;el('overlay').hidden=false;el('action').focus();
  }
  private toast(text:string,kind:string): void {
    const out=el('toast');out.hidden=false;out.textContent=text;out.dataset.kind=kind;
    this.hideToastAt=this.harbor.elapsed+2.1;
  }
  private start(): void {
    if(this.harbor.status==='won'||this.harbor.status==='lost')track('restart',this.stats());
    this.harbor.start();startAttempt();this.trafficStamp=['',''];this.briefingUntil=0;el('overlay').hidden=true;el('toast').hidden=true;
    el('message').textContent='Срочно: вход А, рейс 01 на ◆ Золотой! Нажми «Золотой» до буя.';
    this.hud();this.redraw();
  }

  private hud(): void {
    const h=this.harbor, active=h.status==='active';
    el<HTMLButtonElement>('pause').disabled=!active&&h.status!=='paused';
    el('pause').setAttribute('aria-label',h.status==='paused'?'Продолжить':'Пауза');
    el('phase').textContent=(h.phase+1)+' / 3';
    el('phase-line').textContent='Этап '+(h.phase+1)+' · '+h.settings.name;
    el('score').textContent=String(h.score).padStart(4,'0');
    el('delivered').textContent=h.delivered+' / '+TARGET;
    el('lives').textContent='●'.repeat(h.lives)+'○'.repeat(LIMIT-h.lives);
    el('lives').setAttribute('aria-label',h.lives+' из '+LIMIT);
    el('lives').title='12 доставок подряд восстанавливают 1 запас ошибки, максимум 3';
    el('lane-b').hidden=h.phase===0;
    for(const lane of [0,1] as Dock[]) for(const dock of [0,1] as Dock[]){
      const b=el<HTMLButtonElement>('route'+(lane*2+dock));
      b.disabled=!active||(lane===1&&h.phase===0);
      b.setAttribute('aria-pressed',String(h.routes[lane]===dock));
    }
    el('crossing').hidden=h.phase<2;
    const p=h.priority,waiting=h.boats.find(b=>b.hold>0);
    el<HTMLButtonElement>('yield').disabled=!active||!p;
    el('crossing-message').textContent=p?'! Буксир у буя '+LANES[p.approach]+'. Уступи до буя.'
      :waiting?'Вход '+LANES[waiting.approach]+' пропускает буксир.':'Поперечный фарватер свободен.';
    this.traffic();
  }

  private traffic(): void {
    const h=this.harbor;
    for(const lane of [0,1] as Dock[]){
      if(lane===1&&h.phase===0)continue;
      const b=h.incomingFor(lane),suffix=lane===0?'':'-b';
      const line1=b?'РЕЙС '+String(b.id).padStart(2,'0')+' / '+DOCK_NAMES[b.dock]:'ВХОД '+LANES[lane]+' СВОБОДЕН';
      const line2=b?(b.hold>0?'Пропуск':b.crossing&&!b.yielded?'! Буксир':'Буй')+' · '+Math.ceil(h.untilFork(b))+' с':'Ожидает рейс';
      if(line1+line2!==this.trafficStamp[lane]){
        el('callsign'+suffix).textContent=line1;el('request'+suffix).textContent=line2;
        el('traffic'+suffix).dataset.urgent=String(!!b&&(b.crossing&&!b.yielded||h.untilFork(b)<1.2));
        this.trafficStamp[lane]=line1+line2;
      }
    }
  }

  private stats(): Record<string,number> {
    const h=this.harbor;
    return {phase:h.phase+1,delivered:h.delivered,score:h.score,mistakes:h.mistakes,elapsed_s:Math.floor(h.elapsed)};
  }
  private record(events: Signal[]): void {
    const h=this.harbor,stats=this.stats();
    // Dedupe in analytics protects milestones even if multiple boats arrive in one frame.
    if(events.includes('delivery'))track('first_delivery',stats);
    if(events.includes('phase'))track(h.phase===1?'phase_2_reached':'phase_3_reached',stats);
    for(const error of h.mistakesThisStep)track('routing_error',{...stats,...error});
    if(events.includes('win'))track('shift_completed',stats);
    if(events.includes('win')||events.includes('lose'))track('game_over',{...stats,outcome:h.status==='won'?'win':'loss'});
  }

  private report(events: Signal[]): void {
    const h=this.harbor;
    if(events.includes('spawn')){
      const b=h.boats.at(-1);
      if(b&&h.elapsed>=this.briefingUntil)el('message').textContent='Вход '+LANES[b.approach]+' · рейс '+b.id+' на '+DOCK_NAMES[b.dock]+'.'+(b.crossing?' Буксир!':'');
    }
    if(events.includes('clear'))this.toast('Буксир прошёл · полный вперёд','good');
    if(events.includes('delivery')){
      const bonus=h.streak%3===0?' · +50 за серию':'';
      if(h.elapsed>=this.briefingUntil)el('message').textContent='Точная швартовка! Серия: '+h.streak+bonus+'.';
      this.toast('✓ Доставка  +'+h.lastReward,'good');
    }
    if(events.includes('repair')){
      el('message').textContent=REPAIR_STREAK+' верных рейсов подряд: восстановлен 1 запас ошибки.';
      this.toast('✓ +1 запас ошибки','good');
    }
    if(events.includes('error')){
      const reason=h.lastReason==='crossing'?'Не уступили буксиру':'Не тот причал';
      el('message').textContent=reason+'. Запас ошибок: '+h.lives+'.';this.toast('× '+reason,'error');
    }
    if(events.includes('phase')){
      this.briefingUntil=h.elapsed+6;
      el('message').textContent=h.phase===1?'Вход Б открыт! Каждый буй управляется отдельно. А: 1/2. Б: 3/4.'
        :'Час пик! При «!» нажми «Пропустить буксир» (H) до буя. Входы независимы.';
      this.toast('Этап '+(h.phase+1)+': '+h.settings.name,'good');
    }
    if(events.includes('win')||events.includes('lose')){
      el('toast').hidden=true;
      const won=h.status==='won',record=personalBest(h.score);
      this.dialog('ЖУРНАЛ СМЕНЫ · '+time(h.elapsed),won?'Все паромы дома.':'Смена прервана.',
        'Доставлено: '+h.delivered+' из '+TARGET+'. Очки: '+h.score+'. Ошибок: '+h.mistakes+'. Лучшая серия: '+h.longestStreak+'. Рекорд: '+record+'.',
        'Начать новую смену');
    }
  }
  private redraw(): void {drawChart(this.chart.context,this.harbor);this.chart.refresh();}
  update(_time:number,delta:number): void {
    if(!this.chart||this.harbor.status!=='active')return;
    const events=this.harbor.step(Math.min(delta/1000,.10));
    if(!el('toast').hidden&&this.harbor.elapsed>=this.hideToastAt)el('toast').hidden=true;
    if(events.length){this.record(events);this.report(events);this.hud();}else this.traffic();
    this.redraw();
  }
}
