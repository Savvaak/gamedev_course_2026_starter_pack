// Original cosmetic vector art. The geometry here also drives the shop previews.
// All variants occupy the same envelope and leave route/special-order cues independent.
export type ShipSkin = 'classic' | 'rescue' | 'icebreaker' | 'regatta' | 'neon' | 'imperial';
type Point = readonly [number,number];
type Rect = { kind: 'rect'; x: number; y: number; w: number; h: number; color: string };
type Polygon = { kind: 'polygon'; points: readonly Point[]; color: string };
type Line = { kind: 'line'; points: readonly Point[]; color: string; width: number };
type Detail = Rect | Polygon | Line;

export type SkinDefinition = {
  title: string;
  cost: number;
  description: string;
  body: string;
  trim: string;
  deck: string;
  glass: string;
  pattern: string;
  hull: readonly Point[];
  details: readonly Detail[];
};

const rect = (x:number,y:number,w:number,h:number,color:string):Rect => ({kind:'rect',x,y,w,h,color});
const poly = (points:readonly Point[],color:string):Polygon => ({kind:'polygon',points,color});
const line = (points:readonly Point[],color:string,width=1.2):Line => ({kind:'line',points,color,width});
const standardHull:readonly Point[] = [[0,-15],[5,-11],[8,-3],[7,12],[-7,12],[-8,-3],[-5,-11]];

export const SKINS: Record<ShipSkin,SkinDefinition> = {
  classic: {
    title:'Портовый',cost:0,description:'Классический кремовый паром с зелёной рубкой.',
    body:'#f0dec0',trim:'#e4cba3',deck:'#3c5c57',glass:'#a8d3c9',pattern:'Классика',
    hull:standardHull,
    details:[
      rect(-4,-4,8,10,'#3c5c57'),rect(-3,-3,6,2,'#a8d3c9'),
      rect(-2,1,4,4,'#bc774d'),rect(-5,9,10,1,'#ad875d')
    ]
  },
  rescue: {
    title:'Спасатель',cost:1600,description:'Ярко-оранжевая ливрея, белые полосы и тёмная рубка.',
    body:'#ef633b',trim:'#ffe4a8',deck:'#1c4057',glass:'#c6f2ee',pattern:'Сигнальные полосы',
    hull:standardHull,
    details:[
      poly([[-7,1],[7,-3],[7,1],[-7,5]],'#fff0d8'),
      rect(-6,9,12,2,'#fff0d8'),rect(-4,-5,8,9,'#1c4057'),
      rect(-3,-3,6,2,'#c6f2ee'),rect(-2,3,4,2,'#ffd064'),
      rect(-5,6,10,1.3,'#ffbb82')
    ]
  },
  icebreaker: {
    title:'Ледокол',cost:2400,description:'Снежный угловатый корпус, ледяное остекление и синяя палуба.',
    body:'#dceef9',trim:'#8ac8f1',deck:'#28619a',glass:'#b7eeff',pattern:'Арктический профиль',
    hull:[[0,-15],[6,-10],[8,-5],[8,9],[5,12],[-5,12],[-8,9],[-8,-5],[-6,-10]],
    details:[
      poly([[-7,-3],[0,-10],[7,-3],[6,1],[0,-5],[-6,1]],'#6dadd7'),
      rect(-5,-4,10,10,'#28619a'),rect(-4,-3,8,2.5,'#b7eeff'),
      rect(-4,1,8,1.3,'#e7f9ff'),rect(-2,3,4,2.8,'#163957'),
      line([[-6,8],[6,8]],'#3f84b6',2)
    ]
  },
  regatta: {
    title:'Регата',cost:3200,description:'Кобальтовый скоростной стиль с белой гоночной полосой.',
    body:'#277bf1',trim:'#d8eeff',deck:'#0d375e',glass:'#b8e6f6',pattern:'Гоночная диагональ',
    hull:[[0,-15],[5,-10],[8,-1],[6,12],[-6,12],[-8,-1],[-5,-10]],
    details:[
      poly([[-5,-8],[-2,-10],[6,3],[6,8],[3,5]],'#fff0c2'),
      rect(-4,-4,8,9,'#0d375e'),rect(-3,-3,6,2,'#b8e6f6'),
      poly([[-5,6],[5,4],[4,8],[-5,10]],'#f4f4eb'),
      rect(-1,9,2,2,'#ebc363')
    ]
  },
  neon: {
    title:'Неон',cost:4200,description:'Фиолетовый техно-корпус, светящиеся бирюзовые и розовые линии.',
    body:'#814ad6',trim:'#e4b7ff',deck:'#24194b',glass:'#8fffee',pattern:'Световой контур',
    hull:[[0,-15],[6,-9],[8,-1],[7,9],[4,12],[-4,12],[-7,9],[-8,-1],[-6,-9]],
    details:[
      line([[-4,-10],[-6,-2],[-5,8]],'#ff99fe',1.8),
      line([[4,-10],[6,-2],[5,8]],'#75ffec',1.8),
      poly([[-4,-4],[4,-4],[5,4],[2,8],[-2,8],[-5,4]],'#24194b'),
      rect(-3,-3,6,2.5,'#8fffee'),rect(-2,2,4,1.25,'#ffa6fa'),
      line([[-4,9],[4,9]],'#bdedff',1.2)
    ]
  },
  imperial: {
    title:'Империал',cost:5600,description:'Бордовый ретро-паром с латунной окантовкой и двумя трубами.',
    body:'#8f3548',trim:'#ffd283',deck:'#e7c58e',glass:'#523947',pattern:'Бронза и дерево',
    hull:[[0,-15],[5,-11],[8,-3],[8,8],[6,12],[-6,12],[-8,8],[-8,-3],[-5,-11]],
    details:[
      line([[-5,-9],[-6,0],[-6,7],[6,7],[6,0],[5,-9]],'#f0bc64',1.3),
      rect(-4,-5,8,11,'#e7c58e'),rect(-3,-3,6,2,'#523947'),
      rect(-3,1,2.5,5,'#704338'),rect(.5,1,2.5,5,'#704338'),
      rect(-3,1,2.5,1.5,'#ffe19b'),rect(.5,1,2.5,1.5,'#ffe19b'),
      rect(-5,9,10,1.5,'#dcac5e')
    ]
  }
};

export const SKIN_IDS = Object.keys(SKINS) as ShipSkin[];

function trace(ctx:CanvasRenderingContext2D, points:readonly Point[], closed:boolean):void {
  ctx.beginPath();
  points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
  if(closed)ctx.closePath();
}

export function drawShipSkin(ctx:CanvasRenderingContext2D, skin:ShipSkin, marking:string, conflict=false):void {
  const art=SKINS[skin]??SKINS.classic;
  // The dark outer edge and contrasting light rim read on every sea palette.
  trace(ctx,art.hull,true);
  ctx.fillStyle=conflict?'#ad9b91':art.body;ctx.fill();
  ctx.lineWidth=2;ctx.strokeStyle='#0b242e';ctx.stroke();
  ctx.lineWidth=.8;ctx.strokeStyle=art.trim;ctx.stroke();
  for(const detail of art.details){
    ctx.fillStyle=detail.color;ctx.strokeStyle=detail.color;
    if(detail.kind==='rect')ctx.fillRect(detail.x,detail.y,detail.w,detail.h);
    else if(detail.kind==='polygon'){trace(ctx,detail.points,true);ctx.fill();}
    else{trace(ctx,detail.points,false);ctx.lineWidth=detail.width;ctx.stroke();}
  }
  // Every skin has exactly the same independent signal stripe, even hidden requests.
  ctx.fillStyle='#102c32';ctx.fillRect(-4.6,-7.2,9.2,3.5);
  ctx.fillStyle=marking;ctx.fillRect(-4,-6.7,8,2.3);
}

const coords=(points:readonly Point[]):string=>points.map(p=>p.join(',')).join(' ');
function svgDetail(detail:Detail):string{
  if(detail.kind==='rect')return `<rect x="${detail.x}" y="${detail.y}" width="${detail.w}" height="${detail.h}" fill="${detail.color}"/>`;
  if(detail.kind==='polygon')return `<polygon points="${coords(detail.points)}" fill="${detail.color}"/>`;
  return `<polyline points="${coords(detail.points)}" stroke="${detail.color}" stroke-width="${detail.width}" fill="none"/>`;
}
/** A pre-rendered, decorative preview using the same geometry as the live ferry. */
export function skinPreviewSvg(skin:ShipSkin):string {
  const art=SKINS[skin]??SKINS.classic;
  const hull=coords(art.hull);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 112" class="skin-preview" aria-hidden="true" focusable="false">
    <g transform="translate(48 50) scale(2.7)">
      <path d="M-5 10l-2 5-1 5M5 10l2 5 1 5" stroke="#a4c9c7" stroke-opacity=".7" stroke-width="1.5" fill="none"/>
      <polygon points="${hull}" fill="${art.body}" stroke="#0b242e" stroke-width="2"/>
      <polygon points="${hull}" fill="none" stroke="${art.trim}" stroke-width=".8"/>
      ${art.details.map(svgDetail).join('')}
      <rect x="-4.6" y="-7.2" width="9.2" height="3.5" fill="#102c32"/>
      <rect x="-4" y="-6.7" width="8" height="2.3" fill="#eee1b6"/>
    </g></svg>`;
}
