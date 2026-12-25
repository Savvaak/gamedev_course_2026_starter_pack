import { FORK, YIELD_TIME, type Boat, type Dock, type Lane, type Harbor } from './Harbor';
import type { MapTheme } from './economy';
import { drawShipSkin, type ShipSkin } from './skins';
type P = [number,number];
type G = CanvasRenderingContext2D;
export const COLORS = ['#88e7c2','#ffc08b'];
export const DOCK_NAMES = ['▲ Русский','◆ Золотой'];
const TAU = Math.PI*2;
const PALETTES = {
  night: {
    start:['#27484f','#24424e','#2c3c50','#263e5c'],end:['#14383f','#17323d','#222f43','#16283f'],
    land:['#2c4d48','#284542'],coast:'#87a28a',topo:'#73907b40',dots:['#507064','#99aa81'],grid:'#adcbb51d',ring:'#91c1b313',wave:'#a6cbc525'
  },
  sunset: {
    start:['#73514a','#60464b','#543954','#64425f'],end:['#302e40','#372b3c','#2a253b','#322549'],
    land:['#755744','#694d3f'],coast:'#dbb088',topo:'#f0c28d40',dots:['#a77f62','#e6bf91'],grid:'#ffd7a02a',ring:'#ffd0ad20',wave:'#f9c99b28'
  },
  radar: {
    start:['#122d25','#0d2c24','#0b211d','#123541'],end:['#081c19','#071a18','#061713','#071c25'],
    land:['#203a2b','#172c23'],coast:'#75bf86',topo:'#7ade8c36',dots:['#366849','#95de9d'],grid:'#70e1942d',ring:'#70e19435',wave:'#92ef9a28'
  }
} as const;
let cache: HTMLCanvasElement | undefined;
let signature = '';
const lerp = (a:number,b:number,t:number) => a+(b-a)*t;
function path(c:G,points:P[],fill?:string,stroke?:string,width=1):void {
  c.beginPath(); points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
  if(fill){c.closePath();c.fillStyle=fill;c.fill()} if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke()}
}
function circle(c:G,x:number,y:number,r:number,color:string,outline=false):void {
  c.beginPath();c.arc(x,y,r,0,TAU);if(outline){c.strokeStyle=color;c.lineWidth=1;c.stroke()}else{c.fillStyle=color;c.fill()}
}
function print(c:G,s:string,x:number,y:number,color:string,size=11,align:CanvasTextAlign='center',bold=false):void {
  c.fillStyle=color;c.textAlign=align;c.font=(bold?'700 ':'500 ')+size+'px ui-monospace, Consolas, monospace';c.fillText(s,x,y);
}
function terrain(c:G,w:number,h:number,points:P[],palette:typeof PALETTES[MapTheme],other=false):void {
  const scaled=points.map(([x,y])=>[x*w,y*h] as P);
  c.save();path(c,scaled,palette.land[other?1:0],palette.coast,2);c.clip();
  for(let i=0;i<12;i++){
    c.beginPath();for(let j=0;j<=100;j++){
      const x=j*w/100, y=(other?.65:.18)*h+i*8+Math.sin(j*.15+i*.18)*h*.045+Math.cos(j*.09)*h*.04;
      j?c.lineTo(x,y):c.moveTo(x,y);
    }c.strokeStyle=palette.topo;c.lineWidth=1;c.stroke();
  }
  for(let i=0;i<100;i++){
    const x=((i*347+41)%997)/997*w,y=((i*271+13)%641)/641*h;
    c.fillStyle=palette.dots[i%6?0:1];c.fillRect(x,y,2+i%4,1);
  }c.restore();
}
function environment(c:G,w:number,h:number,phase:number,theme:MapTheme):void{
  const palette=PALETTES[theme];
  const sea=c.createLinearGradient(0,0,w,h);
  sea.addColorStop(0,palette.start[phase]);sea.addColorStop(1,palette.end[phase]);
  c.fillStyle=sea;c.fillRect(0,0,w,h);
  for(let x=0;x<w;x+=26)for(let y=0;y<h;y+=26){c.fillStyle=palette.grid;c.fillRect(x,y,1.3,1.3)}
  for(let i=1;i<7;i++) {c.beginPath();c.ellipse(w*.5,h*.5,w*(.1+i*.077),h*(.1+i*.085),0,0,TAU);c.strokeStyle=palette.ring;c.lineWidth=1;c.stroke()}
  for(let i=0;i<85;i++){const x=((i*197+21)%821)*w/821,y=((i*139+23)%641)*h/641;path(c,[[x,y],[x+3,y-.5],[x+7,y+.5]],undefined,palette.wave)}
  terrain(c,w,h,[[0,0],[.38,0],[.32,.07],[.26,.095],[.24,.15],[.18,.17],[.165,.24],[.12,.26],[.10,.30],[.05,.28],[0,.35]],palette);
  terrain(c,w,h,[[.65,0],[1,0],[1,.37],[.93,.31],[.90,.32],[.86,.24],[.81,.21],[.785,.16],[.74,.14],[.72,.09]],palette);
  terrain(c,w,h,[[0,.84],[.05,.80],[.10,.83],[.15,.90],[.18,.92],[.20,1],[0,1]],palette,true);
  terrain(c,w,h,[[.82,1],[.86,.91],[.92,.89],[.96,.80],[1,.78],[1,1]],palette,true);
  // Small dock buildings, yellow windows, docks and beacons are original cartographic marks.
  for(const side of [0,1]){
    const xx=w*(side?.862:.135), yy=h*.19;
    c.save();c.translate(xx,yy);c.rotate(side?.40:-.40);
    for(let j=0;j<4;j++){c.fillStyle='#182f31';c.fillRect(-19+j*9,-10-(j%2)*3,7,11);c.fillStyle='#e2bb7f';c.fillRect(-17+j*9,-7,2,2)}
    c.restore();
  }
  if(w>550){print(c,'ПОЛУОСТРОВ',w*.055,h*.14,'#a4b79f',9,'left');print(c,'МЫС',w*.965,h*.13,'#a4b79f',9,'right')}
  const cx=w-22,cy=h-27;
  path(c,[[cx,cy-12],[cx-3,cy+1],[cx,cy-2],[cx+3,cy+1]],'#b5c9b7');print(c,'N',cx,cy-15,'#c4cfba',9);
  print(c,'УСЛОВНАЯ СХЕМА  /  1 : 24 000',12,h-11,'#a1b9aa',8,'left');
}
const LANE_NAMES = ['А','Б','В'];
const LANE_COLORS = ['#ccedcf','#b6d2fb','#ecd2ff'];
function geo(w:number,h:number){
  return {
    entries: [[w*.275,h*.89],[w*.725,h*.89],[w*.50,h*.89]] as P[],
    gates: [[w*.32,h*.56],[w*.68,h*.56],[w*.50,h*.69]] as P[],
    docks: [[w*.175,h*.25],[w*.825,h*.25]] as P[],
    approachBends: [[w*.32,h*.76],[w*.68,h*.76],[w*.50,h*.80]] as P[],
    bends: [
      [[w*.14,h*.49],[w*.55,h*.45]],
      [[w*.45,h*.33],[w*.86,h*.49]],
      [[w*.29,h*.49],[w*.72,h*.49]]
    ] as P[][]
  };
}
function curve(a:P,b:P,d:P,t:number):P{
  const u=1-t;return [u*u*a[0]+2*t*u*b[0]+t*t*d[0],u*u*a[1]+2*t*u*b[1]+t*t*d[1]];
}
function drawCurve(c:G,a:P,b:P,d:P,color:string,width:number,dash:number[]=[]):void{
  c.beginPath();c.moveTo(...a);c.quadraticCurveTo(...b,...d);c.strokeStyle=color;c.lineWidth=width;
  c.setLineDash(dash);c.stroke();c.setLineDash([]);
}
type Vessel = Pick<Boat,'dock'|'path'|'progress'> & Partial<Boat>;
function place(boat:Vessel,w:number,h:number,p=boat.progress):P{
  const g=geo(w,h), lane=boat.approach??0;
  if(p<=FORK)return curve(g.entries[lane],g.approachBends[lane],g.gates[lane],p/FORK);
  const dock=boat.path??0;
  return curve(g.gates[lane],g.bends[lane][dock],g.docks[dock],Math.min(1,(p-FORK)/(1-FORK)));
}
function laneRoute(c:G,h:Harbor,w:number,ht:number,lane:Lane,selected: boolean):void{
  const g=geo(w,ht);
  for (const dock of [0,1] as Dock[]) {
    if ((h.routes[lane] === dock) !== selected) continue;
    const a=g.gates[lane],b=g.bends[lane][dock],d=g.docks[dock];
    if(selected)drawCurve(c,a,b,d,'#0a2733c9',7);
    drawCurve(c,a,b,d,selected?COLORS[dock]:'#79978f80',selected?3:1.3,selected?[]:[3,7]);
    if(selected){
      const mid=curve(a,b,d,.61),next=curve(a,b,d,.62);
      c.save();c.translate(...mid);c.rotate(Math.atan2(next[1]-mid[1],next[0]-mid[0]));
      path(c,[[-6,-4],[5,0],[-6,4]],COLORS[dock]);c.restore();
    }
  }
}
function drawTug(c:G,h:Harbor,w:number,ht:number):void{
  const b=h.boats.find(b=>b.crossing&&b.path===null&&(!b.yielded||b.hold>0));
  if(!b)return;
  const [gx,gy]=geo(w,ht).gates[b.approach];
  const dx=Math.min(w*.17,100),dy=10;
  const a:P=[gx-dx,gy+dy],z:P=[gx+dx,gy-dy];
  c.setLineDash([3,5]);path(c,[a,z],undefined,'#f8bc7f',1.5);c.setLineDash([]);
  const t=b.yielded?.50+(1-b.hold/YIELD_TIME)*.49:.08+.40*Math.min(1,b.progress/FORK);
  const x=lerp(a[0],z[0],t),y=lerp(a[1],z[1],t);
  c.save();c.translate(x,y);c.rotate(-.10);
  path(c,[[-11,-5],[5,-5],[12,0],[5,5],[-11,5]],'#f9bd7c','#453223',1.5);
  c.fillStyle='#574331';c.fillRect(-6,-2.5,7,5);c.restore();
  print(c,'БУКСИР '+LANE_NAMES[b.approach],x,y-13,'#ffd29d',w<550?9:11,'center',true);
}
function lanes(c:G,h:Harbor,w:number,ht:number):void{
  const g=geo(w,ht),compact=w<550,enabled:Lane[]=h.openLanes===3?[0,1,2]:h.openLanes===2?[0,1]:[0];
  for(const lane of enabled){
    drawCurve(c,g.entries[lane],g.approachBends[lane],g.gates[lane],'#061f2977',7);
    drawCurve(c,g.entries[lane],g.approachBends[lane],g.gates[lane],LANE_COLORS[lane],2,lane===0?[3,7]:lane===1?[8,6]:[8,4,2,4]);
    print(c,'ВХОД '+LANE_NAMES[lane],g.entries[lane][0],g.entries[lane][1]+15,LANE_COLORS[lane],compact?10:12,'center',true);
  }
  // Paint closed lanes first, then open lanes on top at shared crossings.
  for(const lane of enabled)laneRoute(c,h,w,ht,lane,false);
  for(const lane of enabled)laneRoute(c,h,w,ht,lane,true);
  for(const dock of [0,1] as Dock[]){
    const [x,y]=g.docks[dock];c.fillStyle='#0e262c';c.fillRect(x-14,y-5,28,8);
    path(c,[[x-14,y+4],[x+14,y+4]],undefined,COLORS[dock],2);
    print(c,DOCK_NAMES[dock],x,y-12,COLORS[dock],compact?12:16,'center',true);
  }
  if(h.phase>=2)drawTug(c,h,w,ht);
  for(const lane of enabled){
    const [x,y]=g.gates[lane],b=h.incomingFor(lane),urgent=!!b&&h.untilFork(b)<1.2;
    const danger=!!b&&b.crossing&&!b.yielded;
    const ring=danger||urgent?'#ffd099':LANE_COLORS[lane];
    circle(c,x,y,14+Math.sin(h.elapsed*(urgent?8:2))*2,ring+'99',true);
    if(lane===2){
      // The center approach is also a distinct diamond, not merely a different color.
      path(c,[[x,y-12],[x+12,y],[x,y+12],[x-12,y],[x,y-12]],'#0d2936',ring,1.5);
    }else{
      circle(c,x,y,10,'#0d2936');circle(c,x,y,10,ring,true);
    }
    print(c,LANE_NAMES[lane],x,y+4,ring,13,'center',true);
    print(c,'БУЙ '+LANE_NAMES[lane],x+(lane===1?15:-15),y+(lane===2?-12:20),ring,compact?9:11,lane===1?'left':'right',true);
  }
}
function vessel(c:G,b:Vessel,w:number,h:number,skin:ShipSkin):void{
  const a=place(b,w,h),next=place(b,w,h,Math.min(.9999,b.progress+.002));
  const ang=Math.atan2(next[1]-a[1],next[0]-a[0])+Math.PI/2;
  const marking=b.requestPending?'#ffe1a1':COLORS[b.dock];
  c.save();c.translate(...a);c.rotate(ang);const f=h<170?.8:w<550?.9:1.12;c.scale(f,f);
  path(c,[[-5,10],[-7,15],[-8,20]],undefined,'#aecfc18a',1.5);
  path(c,[[5,10],[7,15],[8,20]],undefined,'#aecfc18a',1.5);
  drawShipSkin(c,skin,marking,!!b.conflict);
  // The express badge and bonus wake are gameplay signals, not part of a skin.
  if(b.express){
    path(c,[[-3,-2],[0,-5],[3,-2],[0,-.5]],'#ffe49a','#102c32',.65);
    path(c,[[-3,12],[-3,25]],undefined,'#ffe0a6',1.4);
    path(c,[[3,12],[3,25]],undefined,'#ffe0a6',1.4);
  }
  if(b.surge){
    // Independent cyan double chevrons and a long foaming wake identify a speed-wave boat.
    for(const y of [1,5])path(c,[[-3,y+2],[0,y-1],[3,y+2]],undefined,'#b8f6ff',1.7);
    path(c,[[-6,10],[-10,18],[-12,27]],undefined,'#9bdae6',1.4);
    path(c,[[6,10],[10,18],[12,27]],undefined,'#9bdae6',1.4);
  }
  c.restore();

  const lane=b.approach??0,side=lane===0?-1:1;
  const x=a[0]+side*(w<550?25:30),y=a[1]-14;
  const label=LANE_NAMES[lane]+' '+(b.requestPending?'?':b.dock===0?'▲':'◆');
  c.fillStyle='#102c32';c.fillRect(x-15,y-10,30,19);
  c.strokeStyle=marking;c.lineWidth=b.express||b.surge||b.requestPending?2:1;c.strokeRect(x-15,y-10,30,19);
  print(c,label,x,y+4,marking,12,'center',true);
  if(b.path===null&&(b.surge||b.express||b.requestPending||b.requestRevealed)){
    const tag=b.surge?'ТУРБО':b.express?'ЭКСП.':b.requestPending?'ОЖИД.':'УТОЧН.';
    const tint=b.surge?'#aaf4ff':b.requestPending?'#ffe1a1':b.express?'#fff0ad':'#b9effe';
    c.fillStyle='#132832';c.fillRect(x-21,y-22,42,13);
    print(c,tag,x,y-12,tint,8,'center',true);
  }
  if(b.crossing&&!b.yielded&&b.path===null){
    circle(c,a[0]-side*16,a[1]-12,9,'#ffbe82');
    print(c,'!',a[0]-side*16,a[1]-8,'#402618',12,'center',true);
  }
  if(b.hold&&b.hold>0)print(c,'ОЖИДАНИЕ',a[0],a[1]+24,'#fbd3a7',9,'center',true);
}
function drawRushWater(c:G,h:Harbor,w:number,ht:number):void {
  if(h.phase!==3||(!h.rushActive&&(h.rushIn===null||h.rushIn>3)))return;
  const active=h.rushActive,offset=(h.elapsed*(active?.62:.22))%1;
  c.save();
  // Three moving wavefronts, behind the routes and ships. They never mask a request.
  for(let i=0;i<3;i++){
    const base=ht*(.28+((i/3+offset)%1)*.62);
    c.beginPath();
    for(let j=0;j<=32;j++){
      const x=j*w/32,y=base+Math.sin(j*.62+h.elapsed*3+i)*Math.max(2,ht*.014);
      j?c.lineTo(x,y):c.moveTo(x,y);
    }
    c.strokeStyle=active?'#a5ecff55':'#c1dffa33';c.lineWidth=active?2:1;
    c.setLineDash(active?[9,7]:[4,8]);c.stroke();
  }
  c.restore();
}
export function drawChart(c:G,h:Harbor,theme:MapTheme='night',skin:ShipSkin='classic'):void{
  const w=c.canvas.width,ht=c.canvas.height,key=[w,ht,h.phase,theme].join(':');
  if(!cache||signature!==key){
    cache=document.createElement('canvas');cache.width=w;cache.height=ht;
    const ctx=cache.getContext('2d');if(ctx)environment(ctx,w,ht,h.phase,theme);signature=key;
  }
  c.drawImage(cache,0,0);drawRushWater(c,h,w,ht);lanes(c,h,w,ht);
  if(h.status==='ready'){
    vessel(c,{id:0,dock:1,path:1,progress:.76,approach:0},w,ht,skin);
    vessel(c,{id:0,dock:1,path:null,progress:.10,approach:0},w,ht,skin);
  }
  for(const boat of h.boats)vessel(c,boat,w,ht,skin);
}
