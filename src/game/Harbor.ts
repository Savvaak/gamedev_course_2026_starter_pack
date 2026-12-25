export type Dock = 0 | 1;
export type Status = 'ready' | 'paused' | 'active' | 'won' | 'lost';
export type Signal = 'spawn' | 'lock' | 'delivery' | 'error' | 'phase' | 'win' | 'lose' | 'clear';
export type Boat = {
  id:number; dock:Dock; path:Dock|null; progress:number; approach:Dock;
  travel:number; crossing:boolean; yielded:boolean; hold:number; conflict:boolean;
};
export const TARGET=50, LIMIT=3, FORK=.54, YIELD_TIME=2.8;
export const PHASES=[
  {from:0,name:'Тихая вода',travel:18,interval:15.8,wave:0,points:100},
  {from:8,name:'Два фарватера',travel:16,interval:14.1,wave:2.8,points:120},
  {from:20,name:'Встречный трафик',travel:14.4,interval:12.3,wave:3.3,points:140},
] as const;
export class Harbor {
  status:Status='ready';route:Dock=0;phase=0;elapsed=0;delivered=0;score=0;lives=LIMIT;
  streak=0;longestStreak=0;lastReward=0;lastReason:'wrong_dock'|'crossing'='wrong_dock';
  boats:Boat[]=[];
  private next=0;private serial=0;private rng:()=>number;
  constructor(random:()=>number=Math.random){this.rng=random}
  get settings(){return PHASES[this.phase]}
  get nextArrival():number{return this.next}
  get incoming():Boat|undefined{return this.boats.filter(b=>b.path===null).sort((a,b)=>this.untilFork(a)-this.untilFork(b))[0]}
  get priority():Boat|undefined{return this.boats.find(b=>b.path===null&&b.crossing&&!b.yielded)}
  untilFork(b:Boat):number{return Math.max(0,(FORK-b.progress)*b.travel)+b.hold}
  start():void{
    this.status='active';this.route=0;this.phase=0;this.elapsed=0;this.delivered=0;this.score=0;this.lives=LIMIT;
    this.serial=0;this.streak=0;this.longestStreak=0;this.lastReward=0;this.boats=[];this.spawn(true);this.next=6.4;
  }
  pause():void{if(this.status==='active')this.status='paused'}
  resume():void{if(this.status==='paused')this.status='active'}
  choose(route:Dock):void{if(this.status==='active')this.route=route}
  yieldWay():boolean{
    const b=this.priority;if(this.status!=='active'||!b)return false;
    b.yielded=true;b.hold=YIELD_TIME;return true;
  }
  private spawn(first=false):void{
    const id=++this.serial,phase=this.phase;
    this.boats.push({id,dock:first?0:this.rng()<.5?0:1,path:null,progress:first?.16:0,
      approach:phase===0?0:(id%2) as Dock,travel:first?7:this.settings.travel,
      crossing:phase>=2&&id%3===1,yielded:false,hold:0,conflict:false});
  }
  private mistake(reason:'wrong_dock'|'crossing',events:Signal[]):void{
    this.lastReason=reason;this.streak=0;this.lives--;events.push('error');
    if(this.lives===0){this.status='lost';events.push('lose')}
  }
  private landed(events:Signal[]):void{
    this.streak++;this.longestStreak=Math.max(this.longestStreak,this.streak);
    this.lastReward=this.settings.points+(this.streak%3===0?50:0);this.score+=this.lastReward;
    this.delivered++;events.push('delivery');
    if(this.phase+1<PHASES.length&&this.delivered>=PHASES[this.phase+1].from){this.phase++;events.push('phase')}
    if(this.delivered===TARGET){this.status='won';events.push('win')}
  }
  step(seconds:number):Signal[]{
    if(this.status!=='active'||seconds<=0)return [];
    const events:Signal[]=[];this.elapsed+=seconds;this.next-=seconds;
    if(this.next<=0){
      this.spawn();this.next+=this.settings.interval+(this.serial%2?-1:1)*this.settings.wave;events.push('spawn');
    }
    for(const b of this.boats){
      let dt=seconds;if(b.hold>0){const held=Math.min(dt,b.hold);b.hold=Math.max(0,b.hold-held);dt-=held;if(b.hold===0)events.push('clear')}
      b.progress+=dt/b.travel;
      if(b.path===null&&b.progress>=FORK){
        b.path=this.route;events.push('lock');
        if(b.crossing&&!b.yielded){b.conflict=true;this.mistake('crossing',events)}
      }
      if(this.status!=='active')break;
      if(b.progress>=1&&!b.conflict) {
        if(b.path===b.dock)this.landed(events);else this.mistake('wrong_dock',events);
      }
      if(this.status!=='active')break;
    }
    this.boats=this.boats.filter(b=>b.progress<1);
    return events;
  }
}
