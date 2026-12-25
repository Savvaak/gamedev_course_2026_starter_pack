import Phaser from 'phaser';
import { Harbor, LIMIT, REPAIR_STREAK, SUPPLIES, SUPPLY_IDS, type Dock, type Lane, type Mode, type Signal, type Supply } from './Harbor';
import { drawChart, DOCK_NAMES } from './Chart';
import { startAttempt, track } from './analytics';
import { economy } from './economy';
import { createMenu } from '../menu';

function el<T extends HTMLElement = HTMLElement>(id: string): T { return document.getElementById(id) as T; }
function time(sec:number): string { const n=Math.floor(sec);return Math.floor(n/60)+':'+String(n%60).padStart(2,'0'); }
const LANES = ['А','Б','В'] as const;
const ALL_LANES: Lane[] = [0,1,2];
const SUFFIXES = ['', '-b', '-c'] as const;
const TRAINING_CREDITS = 1800;
const fmt = (n:number) => new Intl.NumberFormat('ru-RU').format(n);

export class GameScene extends Phaser.Scene {
  private readonly harbor = new Harbor();
  private chart!: Phaser.Textures.CanvasTexture;
  private menu!: ReturnType<typeof createMenu>;
  private menuVisible = true;
  private shopOpen = false;
  private trainingWallet = TRAINING_CREDITS;
  private hideToastAt = 0;
  private briefingUntil = 0;
  private trafficStamp: [string,string,string] = ['','',''];
  private rushStamp = '';
  private effectStamp = '';

  constructor() { super('GameScene'); }

  create(): void {
    const texture = this.textures.createCanvas('harbor-chart',Math.max(1,Math.round(this.scale.width)),Math.max(1,Math.round(this.scale.height)));
    if(!texture)throw new Error('Не удалось открыть карту');
    this.chart=texture;const image=this.add.image(0,0,texture.key).setOrigin(0);
    this.scale.on('resize',(size:{width:number;height:number})=>{
      texture.setSize(Math.max(1,Math.round(size.width)),Math.max(1,Math.round(size.height)));
      image.setDisplaySize(texture.width,texture.height);this.redraw();
    });
    for(const lane of ALL_LANES)for(const dock of [0,1] as Dock[])
      el('route'+(lane*2+dock)).onclick=()=>this.choose(dock,lane,'pointer');
    el('action').onclick=()=>this.harbor.status==='paused'?this.togglePause():this.start(this.harbor.mode);
    el('home').onclick=()=>this.showHome();
    el('pause').onclick=()=>this.togglePause();
    el('yield').onclick=()=>this.yieldWay('pointer');
    el('supply-toggle').onclick=()=>this.openSupply();
    el('supply-close').onclick=()=>this.closeSupply();
    for(const id of SUPPLY_IDS)el('buy-'+id).onclick=()=>this.purchase(id);
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden&&this.harbor.status==='active')this.togglePause();
    });
    window.addEventListener('keydown',e=>this.handleKey(e));
    this.redraw();this.hud();
    this.menu=createMenu({onPlay:mode=>this.start(mode)});
  }

  private get balance():number {return this.harbor.mode==='training'?this.trainingWallet:economy.balance;}
  private get station():HTMLElement {return document.querySelector<HTMLElement>('main.station')!;}
  private addCredits(amount:number):void {
    if(amount<=0)return;
    if(this.harbor.mode==='training')this.trainingWallet+=amount;else economy.earn(amount);
  }
  private debit(amount:number):boolean {
    if(this.harbor.mode==='normal')return economy.spend(amount);
    if(amount>this.trainingWallet)return false;
    this.trainingWallet-=amount;return true;
  }
  private emit(name:Parameters<typeof track>[0],params:Parameters<typeof track>[1]):void {
    if(this.harbor.mode==='normal')track(name,params);
  }

  private handleKey(e: KeyboardEvent): void {
    if(e.repeat||e.altKey||e.ctrlKey||e.metaKey||this.menuVisible)return;
    if(this.shopOpen){
      if(['Escape','KeyP','KeyC'].includes(e.code)){e.preventDefault();this.closeSupply();}
      return;
    }
    if(['Escape','KeyP'].includes(e.code)&&['active','paused'].includes(this.harbor.status)){
      e.preventDefault();this.togglePause();return;
    }
    if(this.harbor.status!=='active')return;
    if(e.code==='KeyC'){e.preventDefault();this.openSupply();return;}
    if(e.code==='KeyH'){e.preventDefault();this.yieldWay('keyboard');return;}
    if(e.code==='Space'){
      e.preventDefault();this.choose((1-this.harbor.routes[0]) as Dock,0,'keyboard');return;
    }
    if(/^(Digit|Numpad)[1-6]$/.test(e.code)){
      const n=Number(e.code.at(-1))-1;
      e.preventDefault();this.choose((n%2) as Dock,Math.floor(n/2) as Lane,'keyboard');
    }
  }

  private showHome():void {
    if(this.harbor.status==='paused')this.harbor.abandon();
    this.menuVisible=true;this.shopOpen=false;
    el('overlay').hidden=true;el('supply-overlay').hidden=true;el('toast').hidden=true;
    this.menu.show();
  }
  private togglePause(): void {
    if(this.harbor.status==='active'){
      this.harbor.pause();
      this.dialog('РАДИОПАУЗА','Порт на паузе','Время остановлено. Паромы продолжат с тех же позиций. При выходе в меню смена прекратится, заработанные кредиты сохранятся.','Продолжить','Завершить смену и выйти');
    }else if(this.harbor.status==='paused'){
      this.harbor.resume();el('overlay').hidden=true;this.station.inert=false;el('pause').focus();
    }
    this.hud();
  }

  private openSupply():void {
    if(this.harbor.status!=='active'||this.menuVisible||this.shopOpen)return;
    this.harbor.pause();this.shopOpen=true;this.station.inert=true;
    el('supply-overlay').hidden=false;
    el('supply-hint').textContent=this.harbor.mode==='training'
      ? 'Учебные кредиты не сохраняются. Расходники действуют только в этой тренировке.'
      : 'Покупки действуют только в текущей смене. Рекорд не уменьшается.';
    this.hud();el('supply-close').focus();
  }
  private closeSupply():void {
    if(!this.shopOpen)return;
    this.shopOpen=false;el('supply-overlay').hidden=true;
    this.station.inert=false;this.harbor.resume();this.hud();el('supply-toggle').focus();
  }
  private purchase(id:Supply):void {
    if(!this.shopOpen)return;
    if(this.harbor.buy(id,amount=>this.debit(amount))){
      const feedback=id==='repair'?'Запас ошибки восстановлен.':id==='slow'?'Замедление включится после возвращения к пульту.':'Страховка действует до первой ошибки.';
      el('supply-hint').textContent='Покупка успешна. '+feedback;
      this.toast(SUPPLIES[id].name+' · активировано','good');
    }else{
      el('supply-hint').textContent=this.balance<SUPPLIES[id].price?'Не хватает кредитов для покупки.':'Расходник сейчас недоступен.';
    }
    this.hud();
  }

  private choose(dock: Dock,lane: Lane,input:'keyboard'|'pointer'):void {
    if(this.harbor.status!=='active'||lane>=this.harbor.openLanes)return;
    this.harbor.choose(dock,lane);this.emit('first_action',{...this.stats(),input});this.hud();
    if(this.harbor.phase===0)this.toast('Вход А → '+DOCK_NAMES[dock],'route');
  }
  private yieldWay(input:'keyboard'|'pointer'):void {
    const priority=this.harbor.priority;
    if(this.harbor.yieldWay()&&priority){
      this.emit('first_action',{...this.stats(),input});
      this.toast('Буксир проходит · вход '+LANES[priority.approach],'good');
      el('message').textContent='Паром '+LANES[priority.approach]+' ждёт буксир. Другие входы остаются свободными.';
      this.hud();
    }
  }
  private dialog(kicker:string,title:string,body:string,action:string,home='В главное меню'):void {
    el('eyebrow').textContent=kicker;el('title').textContent=title;el('description').textContent=body;
    el('action').textContent=action;el('home').textContent=home;
    this.station.inert=true;el('overlay').hidden=false;el('action').focus();
  }
  private toast(text:string,kind:string):void {
    const out=el('toast');out.hidden=false;out.textContent=text;out.dataset.kind=kind;
    this.hideToastAt=this.harbor.elapsed+2.1;
  }
  private start(mode:Mode='normal'):void {
    if((this.harbor.status==='won'||this.harbor.status==='lost')&&this.harbor.mode==='normal'&&mode==='normal')
      this.emit('restart',this.stats());
    this.menuVisible=false;this.shopOpen=false;this.trainingWallet=TRAINING_CREDITS;
    this.harbor.start(mode);if(mode==='normal')startAttempt();
    this.trafficStamp=['','',''];this.effectStamp='';this.rushStamp='';this.briefingUntil=0;
    this.station.inert=false;el('overlay').hidden=true;el('supply-overlay').hidden=true;el('toast').hidden=true;
    el('message').textContent='Срочно: вход А, рейс 01 на ◆ Золотой! Нажми «Золотой» до буя.';
    this.hud();this.redraw();
  }

  private hud():void {
    const h=this.harbor,active=h.status==='active';
    el<HTMLButtonElement>('pause').disabled=!active&&h.status!=='paused';
    el('pause').setAttribute('aria-label',h.status==='paused'?'Продолжить':'Пауза');
    el('phase').textContent=(h.phase+1)+' / 4';
    this.station.dataset.phase=String(h.phase+1);
    el('phase-line').textContent=(h.mode==='training'?'ТРЕН. · ':'Этап ')+(h.phase+1)+' · '+h.settings.name;
    el('score').textContent=String(h.score).padStart(4,'0');el('delivered').textContent=h.delivered+' / '+h.target;
    el('lives').textContent='●'.repeat(h.lives)+'○'.repeat(LIMIT-h.lives);
    el('lives').setAttribute('aria-label',h.lives+' из '+LIMIT);
    el('lives').title=REPAIR_STREAK+' доставок подряд восстанавливают 1 запас ошибки';
    el('lane-b').hidden=h.openLanes<2;
    el('lane-c').hidden=h.openLanes<3;
    for(const lane of ALL_LANES)for(const dock of [0,1] as Dock[]){
      const b=el<HTMLButtonElement>('route'+(lane*2+dock));
      b.disabled=!active||lane>=h.openLanes;
      b.setAttribute('aria-pressed',String(h.routes[lane]===dock));
    }
    el('crossing').hidden=h.phase<2;
    const p=h.priority,waiting=h.boats.find(b=>b.hold>0);
    el<HTMLButtonElement>('yield').disabled=!active||!p;
    el('crossing-message').textContent=p?'! Буксир у буя '+LANES[p.approach]+'. Уступи до буя.'
      :waiting?'Вход '+LANES[waiting.approach]+' пропускает буксир.':'Поперечный фарватер свободен.';
    this.traffic();this.supplyHud();this.effects();this.rushHud();
  }
  private supplyHud():void {
    const h=this.harbor,balance=this.balance,amount=balance>99999?(balance/1000).toFixed(0)+'k':String(balance);
    el('wallet-balance').textContent=amount;el('supply-balance').textContent=fmt(balance);
    const toggle=el<HTMLButtonElement>('supply-toggle');
    toggle.disabled=h.status!=='active';toggle.setAttribute('aria-label','Снабжение, '+fmt(balance)+' кредитов');
    for(const id of SUPPLY_IDS){
      const info=SUPPLIES[id],remaining=info.limit-h.supplies[id],button=el<HTMLButtonElement>('buy-'+id);
      button.disabled=!this.shopOpen||!h.canBuy(id)||balance<info.price;
      const reason=remaining===0?'Лимит смены исчерпан':id==='repair'&&h.lives===LIMIT?'Запас уже полный'
        :id==='slow'&&h.slowRemaining>0?'Замедление уже активно':id==='shield'&&h.insured?'Страховка уже активна'
        :balance<info.price?'Не хватает '+fmt(info.price-balance)+' кр.':remaining+' из '+info.limit+' доступно';
      el('stock-'+id).textContent=reason;
    }
  }
  private effects():void {
    const h=this.harbor,parts:string[]=[];
    if(h.slowRemaining>0)parts.push('ЗАМЕДЛЕНИЕ '+Math.ceil(h.slowRemaining)+'с');
    if(h.insured)parts.push('СТРАХОВКА');
    const stamp=parts.join(' · ');
    if(stamp!==this.effectStamp){
      this.effectStamp=stamp;el('effect-tag').hidden=!stamp;el('effect-tag').textContent=stamp;
      el('supply-toggle').dataset.boost=String(!!stamp);
    }else if(!stamp){el('effect-tag').hidden=true;el('supply-toggle').dataset.boost='false';}
  }

  private traffic():void {
    const h=this.harbor;
    for(const lane of ALL_LANES){
      if(lane>=h.openLanes)continue;
      const b=h.incomingFor(lane),suffix=SUFFIXES[lane];
      const line1=b?'РЕЙС '+String(b.id).padStart(2,'0')+' / '+(b.requestPending?'? УТОЧНЯЕТСЯ':DOCK_NAMES[b.dock]):'ВХОД '+LANES[lane]+' СВОБОДЕН';
      const label=b?.hold?'Пропуск':b?.crossing&&!b.yielded?'! Буксир':b?.requestPending?'Жди заявку':b?.surge?'ТУРБО':b?.express?'ЭКСПРЕСС':b?.requestRevealed?'Новая заявка':'Буй';
      const remain=b?h.untilFork(b):0;
      const timer=remain<=3?(Math.ceil(remain*10)/10).toFixed(1):String(Math.ceil(remain));
      const line2=b?label+' · '+timer+' с':'Ожидает рейс';
      const special=b?.surge?'surge':b?.requestPending?'pending':b?.express?'express':b?.requestRevealed?'revealed':'';
      if(line1+line2+special!==this.trafficStamp[lane]){
        el('callsign'+suffix).textContent=line1;el('request'+suffix).textContent=line2;
        const row=el('traffic'+suffix);
        row.dataset.urgent=String(!!b&&(b.crossing&&!b.yielded||remain<1.2));row.dataset.special=special;
        this.trafficStamp[lane]=line1+line2+special;
      }
    }
  }

  private rushHud():void {
    const h=this.harbor;
    const rush=h.rushActive;
    const warning=h.rushIn!==null && h.rushIn<=3 && !rush && h.phase===3;
    const stamp=rush?'СКОРОСТНАЯ ВОЛНА · '+h.rushWave:warning?'ВОЛНА ЧЕРЕЗ '+Math.ceil(h.rushIn!)+' с':'';
    if(stamp!==this.rushStamp){
      this.rushStamp=stamp;const badge=el('rush-status');badge.hidden=!stamp;badge.textContent=stamp;
      badge.dataset.state=rush?'active':'warning';
      this.station.dataset.rush=rush?'active':warning?'warning':'none';
    }else if(!stamp){el('rush-status').hidden=true;this.station.dataset.rush='none';}
  }

  private stats():Record<string,number> {
    const h=this.harbor;
    return {phase:h.phase+1,delivered:h.delivered,score:h.score,mistakes:h.mistakes,elapsed_s:Math.floor(h.elapsed)};
  }
  private record(events:Signal[]):void {
    const h=this.harbor,stats=this.stats();
    if(events.includes('delivery'))this.emit('first_delivery',stats);
    if(events.includes('phase'))this.emit('phase_'+(h.phase+1)+'_reached',stats);
    for(const error of h.mistakesThisStep)this.emit('routing_error',{...stats,...error});
    if(events.includes('win'))this.emit('shift_completed',stats);
    if(events.includes('win')||events.includes('lose'))this.emit('game_over',{...stats,outcome:h.status==='won'?'win':'loss'});
  }

  private report(events:Signal[]):void {
    const h=this.harbor;
    if(events.includes('spawn')){
      const b=h.boats.at(-1);
      if(b&&h.elapsed>=this.briefingUntil){
        const request=b.requestPending?'ожидает подтверждения причала.': 'на '+DOCK_NAMES[b.dock]+'.';
        el('message').textContent='Вход '+LANES[b.approach]+' · '+(b.surge?'ТУРБО ':b.express?'ЭКСПРЕСС ':'рейс ')+b.id+' '+request+(b.crossing?' Буксир!':'');
      }
    }
    if(events.includes('rush_start')){
      el('message').textContent='Скоростная волна! Три входа, мало времени: проверь А, Б и В.';
      this.toast('ТУРБО · +90 за рейс','surge');
    }
    if(events.includes('rush_end')){
      el('message').textContent='Скоростная волна прошла. Готовься к следующей.';
      this.toast('Волна завершена','route');
    }
    if(events.includes('reveal')){
      const b=h.boats.find(x=>x.requestRevealed&&x.path===null);
      if(b)this.toast('Заявка '+LANES[b.approach]+': '+DOCK_NAMES[b.dock],'good');
    }
    if(events.includes('clear'))this.toast('Буксир прошёл · полный вперёд','good');
    if(events.includes('slow_end'))this.toast('Обычный темп восстановлен','route');
    if(events.includes('delivery')){
      const bonus=h.streak%3===0?' · +50 за серию':'';
      if(h.elapsed>=this.briefingUntil)el('message').textContent='Точная швартовка! Серия: '+h.streak+bonus+'.';
      this.toast('✓ Доставка +'+h.lastReward+' кр.','good');
    }
    if(events.includes('repair')){
      el('message').textContent=REPAIR_STREAK+' верных рейсов подряд: восстановлен 1 запас ошибки.';
      this.toast('✓ +1 запас ошибки','good');
    }
    if(events.includes('error')){
      const reason=h.lastReason==='crossing'?'Не уступили буксиру':'Не тот причал';
      el('message').textContent=reason+'. Запас ошибок: '+h.lives+'.';
      this.toast('× '+reason,'error');
    }
    if(events.includes('protected')){
      el('message').textContent='Страховка погасила один штраф. Этот рейс потерян.';
      this.toast('Страховка сработала','good');
    }
    if(events.includes('phase')){
      this.briefingUntil=h.elapsed+6;
      el('message').textContent=h.phase===1?'Вход Б открыт! А: 1/2. Б: 3/4. Экспрессам нужно меньше времени.'
        :h.phase===2?'Час пик! «?» — жди причал. «!» — уступи буксиру. Входы независимы.'
        :'Вход В открыт! 5/6 управляют его буем. Скоростные волны: смотри обратный отсчёт и действуй быстрее.';
      this.toast('Этап '+(h.phase+1)+': '+h.settings.name,'good');
    }
    if(events.includes('win')||events.includes('lose')){
      el('toast').hidden=true;const won=h.status==='won';
      if(h.mode==='normal')economy.record(h.score,{delivered:h.delivered,mistakes:h.mistakes,won,elapsed:h.elapsed});
      const summary='Доставлено: '+h.delivered+' из '+h.target+'. Очки: '+h.score+'. Ошибок: '+h.mistakes+'. Потрачено: '+h.spent+' кр. '
        +(h.mode==='normal'?'Кошелёк: '+fmt(this.balance)+' кр. Рекорд: '+economy.best+'.':'Тренировка не учитывается в рекорде.');
      this.dialog((h.mode==='normal'?'ЖУРНАЛ СМЕНЫ':'УЧЕБНАЯ СМЕНА')+' · '+time(h.elapsed),won?'Все паромы дома.':'Смена прервана.',summary,
        h.mode==='normal'?'Начать новую смену':'Повторить тренировку');
    }
  }
  private redraw():void {drawChart(this.chart.context,this.harbor,economy.theme,economy.skin);this.chart.refresh();}
  update(_time:number,delta:number):void {
    if(!this.chart||this.harbor.status!=='active')return;
    const before=this.harbor.score,events=this.harbor.step(Math.min(delta/1000,.10));
    this.addCredits(this.harbor.score-before);
    if(!el('toast').hidden&&this.harbor.elapsed>=this.hideToastAt)el('toast').hidden=true;
    if(events.length){this.record(events);this.report(events);this.hud();}else{this.traffic();this.effects();this.rushHud();}
    this.redraw();
  }
}
