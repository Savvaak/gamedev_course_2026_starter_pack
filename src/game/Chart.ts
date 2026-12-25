import { FORK, type Boat, type Dock, type Harbor } from './Harbor';
type P = [number,number];
type G = CanvasRenderingContext2D;
export const COLORS = ['#88e7c2','#ffc08b'];
export const DOCK_NAMES = ['▲ Русский','◆ Золотой'];
const TAU = Math.PI*2;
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
function terrain(c:G,w:number,h:number,points:P[],other=false):void {
  const scaled=points.map(([x,y])=>[x*w,y*h] as P);
  c.save();path(c,scaled,other?'#284542':'#2c4d48','#87a28a',2);c.clip();
  for(let i=0;i<12;i++){
    c.beginPath();for(let j=0;j<=100;j++){
      const x=j*w/100, y=(other?.65:.18)*h+i*8+Math.sin(j*.15+i*.18)*h*.045+Math.cos(j*.09)*h*.04;
      j?c.lineTo(x,y):c.moveTo(x,y);
    }c.strokeStyle='#73907b40';c.lineWidth=1;c.stroke();
  }
  for(let i=0;i<100;i++){
    const x=((i*347+41)%997)/997*w,y=((i*271+13)%641)/641*h;
    c.fillStyle=i%6?'#507064':'#99aa81';c.fillRect(x,y,2+i%4,1);
  }c.restore();
}
function environment(c:G,w:number,h:number,phase:number):void{
  const sea=c.createLinearGradient(0,0,w,h);
  sea.addColorStop(0,['#27484f','#24424e','#2c3c50'][phase]);sea.addColorStop(1,['#14383f','#17323d','#222f43'][phase]);
  c.fillStyle=sea;c.fillRect(0,0,w,h);
  for(let x=0;x<w;x+=26)for(let y=0;y<h;y+=26){c.fillStyle='#adcbb51d';c.fillRect(x,y,1.3,1.3)}
  for(let i=1;i<7;i++) {c.beginPath();c.ellipse(w*.5,h*.5,w*(.1+i*.077),h*(.1+i*.085),0,0,TAU);c.strokeStyle='#91c1b313';c.lineWidth=1;c.stroke()}
  for(let i=0;i<85;i++){const x=((i*197+21)%821)*w/821,y=((i*139+23)%641)*h/641;path(c,[[x,y],[x+3,y-.5],[x+7,y+.5]],undefined,'#a6cbc525')}
  terrain(c,w,h,[[0,0],[.38,0],[.32,.07],[.26,.095],[.24,.15],[.18,.17],[.165,.24],[.12,.26],[.10,.30],[.05,.28],[0,.35]]);
  terrain(c,w,h,[[.65,0],[1,0],[1,.37],[.93,.31],[.90,.32],[.86,.24],[.81,.21],[.785,.16],[.74,.14],[.72,.09]]);
  terrain(c,w,h,[[0,.84],[.05,.80],[.10,.83],[.15,.90],[.18,.92],[.20,1],[0,1]],true);
  terrain(c,w,h,[[.82,1],[.86,.91],[.92,.89],[.96,.80],[1,.78],[1,1]],true);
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
function geo(w:number,h:number){
  return {entry:[w*.50,h*.89] as P,fork:[w*.50,h*.49] as P,
    docks:[[w*.175,h*.26],[w*.825,h*.26]] as P[], bends:[[w*.31,h*.47],[w*.69,h*.47]] as P[]};
}
function curve(a:P,b:P,d:P,t:number):P{const u=1-t;return [u*u*a[0]+2*t*u*b[0]+t*t*d[0],u*u*a[1]+2*t*u*b[1]+t*t*d[1]]}
type Vessel = Pick<Boat,'dock'|'path'|'progress'> & Partial<Boat>;
function place(boat:Vessel,w:number,h:number,p=boat.progress):P{
  const g=geo(w,h);if(p<=FORK){
    const entry:P=boat.approach===1?[w*.80,h*.83]:g.entry;
    const bend:P=boat.approach===1?[w*.73,h*.57]:[g.entry[0],lerp(g.entry[1],g.fork[1],.5)];
    return curve(entry,bend,g.fork,p/FORK);
  }
  const dock=boat.path??0;return curve(g.fork,g.bends[dock],g.docks[dock],Math.min(1,(p-FORK)/(1-FORK)));
}
function lanes(c:G,h:Harbor,w:number,ht:number):void {
  const g=geo(w,ht);const compact=w<550;
  path(c,[g.entry,g.fork],undefined,'#061f2977',7);c.setLineDash([4,7]);path(c,[g.entry,g.fork],undefined,'#aacdc1',2);c.setLineDash([]);
  if(h.phase>=1){ c.setLineDash([4,7]);c.beginPath();c.moveTo(w*.8,ht*.83);c.quadraticCurveTo(w*.73,ht*.57,...g.fork);c.strokeStyle='#afbeb4';c.lineWidth=2;c.stroke();c.setLineDash([]);print(c,'ВХОД  Б',w*.81,ht*.83+15,'#b5c0b2',9) }
  if(h.phase>=2) {
    const crossing=h.boats.find(b=>b.crossing&&b.path===null&&(!b.yielded||b.hold>0));
    c.setLineDash([2,7]);path(c,[[w*.23,ht*.56],[w*.75,ht*.42]],undefined,crossing?'#f1ba82':'#8b9e94',1);c.setLineDash([]);
    if(crossing){
      const p=crossing.yielded?.50+(1-crossing.hold/2.8)*.47:.11+.38*Math.min(1,crossing.progress/FORK);
      const x=lerp(w*.23,w*.75,p),y=lerp(ht*.56,ht*.42,p);
      c.save();c.translate(x,y);c.rotate(-.16);path(c,[[-9,-4],[4,-4],[10,0],[4,4],[-9,4]],'#f2b276','#483327',1);
      c.fillStyle='#513d33';c.fillRect(-5,-2,6,4);c.restore();
      print(c,'БУКСИР',x,y-10,'#ffc08b',8,'center',true);
    }
  }
  for(const i of [0,1] as Dock[]){
    const selected=h.route===i;const [x,y]=g.docks[i];const [bx,by]=g.bends[i];c.beginPath();c.moveTo(...g.fork);c.quadraticCurveTo(bx,by,x,y);
    c.strokeStyle=selected?COLORS[i]:'#76918a';c.lineWidth=selected?3:1.5;c.setLineDash(selected?[]:[3,7]);c.stroke();c.setLineDash([]);
    const a=curve(g.fork,g.bends[i],g.docks[i],.63),b=curve(g.fork,g.bends[i],g.docks[i],.64);
    c.save();c.translate(...a);c.rotate(Math.atan2(b[1]-a[1],b[0]-a[0]));path(c,[[-5,-4],[4,0],[-5,4]],selected?COLORS[i]:'#79968e');c.restore();
    c.fillStyle='#0e262c';c.fillRect(x-14,y-5,28,8);path(c,[[x-14,y+4],[x+14,y+4]],undefined,COLORS[i],2);
    print(c,DOCK_NAMES[i],x,y-11,COLORS[i],compact?12:16,'center',true);
  }
  const [x,y]=g.fork;circle(c,x,y,14+Math.sin(h.elapsed*2)*2,'#ead69445',true);circle(c,x,y,6,'#e9dc9d');circle(c,x,y,3,'#fff1c8');
  print(c,'БУЙ 04',x+17,y+19,'#c5ceb4',9,'left');
  print(c,'ВХОД  A',g.entry[0],g.entry[1]+15,'#adc6b9',9);
}
function vessel(c:G,b:Vessel,w:number,h:number):void {
  const a=place(b,w,h), next=place(b,w,h,Math.min(.9999,b.progress+.002));
  const ang=Math.atan2(next[1]-a[1],next[0]-a[0])+Math.PI/2;
  c.save();c.translate(...a);c.rotate(ang);const f=w<550?.85:1;c.scale(f,f);
  path(c,[[-5,10],[-7,15],[-8,20]],undefined,'#aecfc18a',1.5);path(c,[[5,10],[7,15],[8,20]],undefined,'#aecfc18a',1.5);
  path(c,[[0,-15],[5,-11],[8,-3],[7,12],[-7,12],[-8,-3],[-5,-11]],'#f0dec0','#0c2b32',1.5);
  c.fillStyle='#3c5c57';c.fillRect(-4,-4,8,10);c.fillStyle=COLORS[b.dock];c.fillRect(-4,-6,8,2);c.fillStyle='#bc774d';c.fillRect(-2,1,4,4);c.restore();
  const s=compactOffset(w),x=a[0]+s,y=a[1]-9;circle(c,x,y,10,'#102c32');circle(c,x,y,10,COLORS[b.dock],true);
  print(c,b.dock===0?'▲':'◆',x,y+4,COLORS[b.dock],13,'center',true);
  if(b.crossing&&!b.yielded&&b.path===null){c.fillStyle='#ffbe82';c.fillRect(a[0]-30,a[1]-22,16,14);print(c,'!',a[0]-22,a[1]-11,'#402618',11,'center',true)}
  if(b.hold&&b.hold>0)print(c,'ОЖИДАНИЕ',a[0],a[1]+25,'#fbd3a7',9);
}
function compactOffset(w:number):number{return w<550?17:21}
export function drawChart(c:G,h:Harbor):void{
  const w=c.canvas.width,ht=c.canvas.height;const key=[w,ht,h.phase].join(':');
  if(!cache||signature!==key){
    cache=document.createElement('canvas');cache.width=w;cache.height=ht;const ctx=cache.getContext('2d');if(ctx)environment(ctx,w,ht,h.phase);signature=key;
  }
  c.drawImage(cache,0,0);lanes(c,h,w,ht);
  if(h.status==='ready') {
    vessel(c,{id:0,dock:1,path:1,progress:.76},w,ht);
    vessel(c,{id:0,dock:0,path:null,progress:.10},w,ht);
  }
  for(const boat of h.boats)vessel(c,boat,w,ht);
}
