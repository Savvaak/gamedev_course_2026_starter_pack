import { FORK, type Boat, type Harbor } from './Harbor';
const W = 720, H = 370;
type Point = [number, number];
const ENTRY: Point = [359, 332], FORK_POINT: Point = [359, 190];
const DOCKS: Point[] = [[117, 81], [605, 81]];
export const COLORS = ['#6aead2', '#fbb47e'];
export const DOCK_NAMES = ['▲ Русский', '◆ Золотой'];
function line(ctx: CanvasRenderingContext2D, a: Point, b: Point, color: string, width: number): void {
  ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
}
function position(boat: Boat): Point {
  const from = boat.progress < FORK ? ENTRY : FORK_POINT;
  const to = boat.progress < FORK ? FORK_POINT : DOCKS[boat.path ?? 0];
  const t = boat.progress < FORK ? boat.progress / FORK : (boat.progress - FORK) / (1 - FORK);
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
}
export function drawChart(ctx: CanvasRenderingContext2D, harbor: Harbor): void {
  ctx.fillStyle = '#102d35'; ctx.fillRect(0, 0, W, H);
  line(ctx, ENTRY, FORK_POINT, '#668b8a', 4);
  DOCKS.forEach((dock, i) => {
    line(ctx, FORK_POINT, dock, harbor.route === i ? COLORS[i] : '#466369', harbor.route === i ? 5 : 2);
    ctx.fillStyle = COLORS[i]; ctx.fillRect(dock[0]-18, dock[1]-6, 36, 12);
    ctx.textAlign = 'center'; ctx.font = 'bold 21px system-ui'; ctx.fillText(DOCK_NAMES[i], dock[0], dock[1]-16);
  });
  ctx.fillStyle = '#f3eacf'; ctx.beginPath(); ctx.arc(...FORK_POINT, 8, 0, 2*Math.PI); ctx.fill();
  for (const boat of harbor.boats) {
    const [x,y] = position(boat); ctx.fillStyle = '#f0e8ce';
    ctx.beginPath(); ctx.moveTo(x,y-10); ctx.lineTo(x+7,y-3); ctx.lineTo(x+7,y+12); ctx.lineTo(x-7,y+12); ctx.lineTo(x-7,y-3); ctx.closePath(); ctx.fill();
    ctx.fillStyle = COLORS[boat.dock]; ctx.font = 'bold 23px system-ui'; ctx.fillText(boat.dock === 0 ? '▲' : '◆', x+22, y-11);
  }
}
