import Phaser from 'phaser';
import { Harbor, TARGET, LIMIT, type Dock, type Signal } from './Harbor';
import { drawChart, DOCK_NAMES } from './Chart';
import { startAttempt, track } from './analytics';
function el<T extends HTMLElement=HTMLElement>(id:string):T{return document.getElementById(id) as T}
function time(sec:number):string{const n=Math.floor(sec);return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')}
function personalBest(value=0):number{
  try{const key='vvo-ferry.best.v1',old=Number(localStorage.getItem(key))||0;
    if(value>old)localStorage.setItem(key,String(value));return Math.max(value,old);
  }catch{return value}
}
export class GameScene extends Phaser.Scene {
  private readonly harbor=new Harbor();
  private chart!:Phaser.Textures.CanvasTexture;
  private hideToastAt=0;private trafficStamp='';
  constructor(){super('GameScene')}
  create():void{
    const texture=this.textures.createCanvas('harbor-chart',Math.max(1,Math.round(this.scale.width)),Math.max(1,Math.round(this.scale.height)));
    if(!texture)throw new Error('Не удалось открыть карту');
    this.chart=texture;const image=this.add.image(0,0,texture.key).setOrigin(0);
    this.scale.on('resize',(size:{width:number;height:number})=>{
      texture.setSize(Math.max(1,Math.round(size.width)),Math.max(1,Math.round(size.height)));
      image.setDisplaySize(texture.width,texture.height);this.redraw();
    });
    for(const r of [0,1] as Dock[])el('route'+r).onclick=()=>this.choose(r,'pointer');
    el('action').onclick=()=>this.harbor.status==='paused'?this.togglePause():this.start();
    el('pause').onclick=()=>this.togglePause();el('yield').onclick=()=>this.yieldWay('pointer');
    document.addEventListener('visibilitychange',()=>{if(document.hidden&&this.harbor.status==='active')this.togglePause()});
    window.addEventListener('keydown',e=>this.handleKey(e));
    this.redraw();this.hud();
  }
  private handleKey(e:KeyboardEvent):void{
    if(e.repeat||e.altKey||e.ctrlKey||e.metaKey)return;
    if(['Escape','KeyP'].includes(e.code)&&['active','paused'].includes(this.harbor.status)){e.preventDefault();this.togglePause();return}
    if(this.harbor.status!=='active')return;
    if(e.code==='KeyH'){e.preventDefault();this.yieldWay('keyboard');return}
    if(['Digit1','Digit2','Numpad1','Numpad2','Space'].includes(e.code)){
      e.preventDefault();this.choose(e.code==='Space'?(1-this.harbor.route) as Dock:e.code.endsWith('1')?0:1,'keyboard');
    }
  }
  private togglePause():void{
    if(this.harbor.status==='active'){
      this.harbor.pause();this.dialog('РАДИОПАУЗА','Порт на паузе','Время остановлено. Паромы продолжат с тех же позиций.','Продолжить');
    }else if(this.harbor.status==='paused'){
      this.harbor.resume();el('overlay').hidden=true;el('pause').focus();
    }
    this.hud();
  }
  private choose(route:Dock,input:'keyboard'|'pointer'):void{
    if(this.harbor.status!=='active')return;
    this.harbor.choose(route);track('first_action',{...this.stats(),input});this.hud();this.toast('Путь открыт: '+DOCK_NAMES[route],'route');
  }
  private yieldWay(input:'keyboard'|'pointer'):void{
    if(this.harbor.yieldWay()){
      track('first_action',{...this.stats(),input});
      this.toast('Паром ждёт · буксир проходит','good');
      el('message').textContent='Приоритет отдан буксиру. Паром продолжит рейс сам.';this.hud();
    }
  }
  private dialog(kicker:string,title:string,body:string,action:string):void{
    el('eyebrow').textContent=kicker;el('title').textContent=title;el('description').textContent=body;
    el('action').textContent=action;el('overlay').hidden=false;el('action').focus();
  }
  private toast(text:string,kind:string):void{
    const out=el('toast');out.hidden=false;out.textContent=text;out.dataset.kind=kind;this.hideToastAt=this.harbor.elapsed+2.6;
  }
  private start():void{
    if(this.harbor.status==='won'||this.harbor.status==='lost')track('restart',this.stats());
    this.harbor.start();startAttempt();this.trafficStamp='';el('overlay').hidden=true;el('toast').hidden=true;
    el('message').textContent='Первый паром идёт на ▲ Русский. Этот путь уже открыт.';this.hud();this.redraw();
  }
  private hud():void{
    const h=this.harbor,active=h.status==='active';
    el<HTMLButtonElement>('pause').disabled=!active&&h.status!=='paused';el('pause').setAttribute('aria-label',h.status==='paused'?'Продолжить':'Пауза');
    el('phase').textContent=(h.phase+1)+' / 3';el('phase-line').textContent='Этап '+(h.phase+1)+' · '+h.settings.name;
    el('score').textContent=String(h.score).padStart(4,'0');el('delivered').textContent=h.delivered+' / '+TARGET;
    el('lives').textContent='●'.repeat(h.lives)+'○'.repeat(LIMIT-h.lives);el('lives').setAttribute('aria-label',h.lives+' из '+LIMIT);
    for(const r of [0,1]){const b=el<HTMLButtonElement>('route'+r);b.disabled=!active;b.setAttribute('aria-pressed',String(h.route===r))}
    el('traffic').hidden=!active;el('crossing').hidden=h.phase<2;
    el<HTMLButtonElement>('yield').disabled=!active||!h.priority;
    el('crossing-message').textContent=h.priority?'⚑ Встречный буксир! Уступи ему до буя.':'Поперечный фарватер свободен.';
    this.traffic();
  }
  private traffic():void{
    const h=this.harbor,b=h.incoming;
    const line1=b?'РЕЙС '+String(b.id).padStart(2,'0')+'  /  '+DOCK_NAMES[b.dock]:'ДО СЛЕДУЮЩЕГО РЕЙСА';
    const line2=b?(b.hold>0?'Ждёт буксир':b.crossing&&!b.yielded?'! Нужен пропуск':'Вход '+(b.approach?'Б':'А'))+' · буй через '+Math.ceil(h.untilFork(b))+' с':Math.max(0,Math.ceil(h.nextArrival))+' с';
    if(line1+line2!==this.trafficStamp){el('callsign').textContent=line1;el('request').textContent=line2;this.trafficStamp=line1+line2}
  }
  private stats():Record<string,number>{
    const h=this.harbor;return {phase:h.phase+1,delivered:h.delivered,score:h.score,mistakes:LIMIT-h.lives,elapsed_s:Math.floor(h.elapsed)};
  }
  private record(events:Signal[]):void{
    const h=this.harbor,stats=this.stats();
    if(events.includes('delivery')&&h.delivered===1)track('first_delivery',stats);
    if(events.includes('phase'))track(h.phase===1?'phase_2_reached':'phase_3_reached',stats);
    if(events.includes('error'))track('routing_error',{...stats,reason:h.lastReason});
    if(events.includes('win'))track('shift_completed',stats);
    if(events.includes('win')||events.includes('lose'))track('game_over',{...stats,outcome:h.status==='won'?'win':'loss'});
  }
  private report(events:Signal[]):void{
    const h=this.harbor;
    if(events.includes('spawn')){
      const b=h.boats.at(-1);if(b)el('message').textContent='На связи рейс '+b.id+': идём на '+DOCK_NAMES[b.dock]+'.'+(b.crossing?' Впереди буксир!':'');
    }
    if(events.includes('lock'))this.toast('Буй пройден · путь закреплён','route');
    if(events.includes('clear'))this.toast('Буксир прошёл · полный вперёд','good');
    if(events.includes('delivery')){el('message').textContent='Точная швартовка! '+(h.streak%3===0?'Три подряд: премия +50.':'Паром у своего причала.');this.toast('✓ Доставка  +'+h.lastReward,'good')}
    if(events.includes('error')){
      const reason=h.lastReason==='crossing'?'Не уступили буксиру':'Не тот причал';el('message').textContent=reason+'. Ошибок осталось: '+h.lives+'.';this.toast('× '+reason,'error');
    }
    if(events.includes('phase')){
      el('message').textContent=h.phase===1?'Открыт вход Б. Следи за двумя подходами к бую.':'Буксиры пересекают фарватер. Увидишь «!» — нажми «Пропустить буксир» до буя.';
      this.toast('Этап '+(h.phase+1)+': '+h.settings.name,'good');
    }
    if(events.includes('win')||events.includes('lose')){
      el('toast').hidden=true;const won=h.status==='won',record=personalBest(h.score);
      this.dialog('ЖУРНАЛ СМЕНЫ · '+time(h.elapsed),won?'Все паромы дома.':'Смена прервана.',
        'Доставлено: '+h.delivered+' из '+TARGET+'. Очки: '+h.score+'. Лучшая серия: '+h.longestStreak+'. Рекорд на этом устройстве: '+record+'.',
        'Начать новую смену');
    }
  }
  private redraw():void{drawChart(this.chart.context,this.harbor);this.chart.refresh()}
  update(_time:number,delta:number):void{
    if(!this.chart||this.harbor.status!=='active')return;
    const events=this.harbor.step(Math.min(delta/1000,.10));
    if(!el('toast').hidden&&this.harbor.elapsed>=this.hideToastAt)el('toast').hidden=true;
    if(events.length){this.record(events);this.report(events);this.hud()}else this.traffic();
    this.redraw();
  }
}
