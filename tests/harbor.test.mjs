import test from 'node:test';
import assert from 'node:assert/strict';
import { Harbor, PHASES, TARGET, LIMIT, YIELD_TIME } from '../src/game/Harbor.ts';

function snapshot(h) {
  return structuredClone({status:h.status,route:h.route,phase:h.phase,elapsed:h.elapsed,
    next:h.nextArrival,score:h.score,lives:h.lives,delivered:h.delivered,boats:h.boats});
}
function seededHarbor() {
  let state=1977;
  return new Harbor(() => {state=(state*1664525+1013904223)>>>0;return state/2**32;});
}
function sail(h, policy, stopWhen=() => false) {
  const milestones=[];
  for(let i=0; i<20000 && h.status==='active' && !stopWhen(h); i++) {
    policy(h);
    const events=h.step(0.05);
    if(events.includes('phase')) milestones.push(h.delivered);
  }
  return milestones;
}
function guide(h) { if(h.priority) h.yieldWay(); if(h.incoming) h.choose(h.incoming.dock); }
test('alpha: two progress milestones, complete night shift within 10–15 minutes of simulated time', () => {
  const h=seededHarbor(); h.start(); const milestones=sail(h,guide);
  assert.deepEqual(milestones, PHASES.slice(1).map(p=>p.from));
  assert.equal(h.status,'won'); assert.equal(h.delivered,TARGET); assert.equal(h.lives,LIMIT);
  assert.ok(h.elapsed>=600 && h.elapsed<=900); assert.ok(h.score>0);
  const before=snapshot(h); h.step(20); assert.deepEqual(snapshot(h),before);
  h.start(); assert.equal(h.phase,0); assert.equal(h.delivered,0); assert.equal(h.streak,0);
  assert.equal(h.score,0); assert.equal(h.lives,LIMIT); assert.equal(h.boats.length,1);
});
test('three wrong routes lose a shift; changes after the buoy do not reroute a locked boat', () => {
  const h=seededHarbor(); h.start();
  sail(h,h => {if(h.incoming) h.choose(1-h.incoming.dock);}, h=>h.boats[0]?.path!==null);
  const first=h.boats[0]; assert.notEqual(first.path,first.dock); const locked=first.path; h.choose(first.dock);
  h.step(0.05); assert.equal(first.path,locked);
  sail(h,h=>{if(h.incoming) h.choose(1-h.incoming.dock);});
  assert.equal(h.status,'lost'); assert.equal(h.lives,0); assert.equal(h.lastReason,'wrong_dock');
});
test('priority crossing: three missed yields lose; a valid yield pauses a boat once, full pause freezes everything', () => {
  const h=seededHarbor(); h.start(); sail(h,guide,h=>Boolean(h.priority));
  assert.equal(h.phase,2);
  const boat=h.priority;const progress=boat.progress;assert.equal(h.yieldWay(),true);
  assert.ok(boat.yielded); assert.equal(boat.hold,YIELD_TIME);
  assert.equal(h.yieldWay(),false); h.step(0.4); assert.equal(boat.progress,progress);
  for(let i=0;i<5;i++) {
    h.pause();const paused=snapshot(h);h.choose(1-h.route);assert.equal(h.yieldWay(),false);h.step(15);
    assert.deepEqual(snapshot(h),paused);h.resume();
  }
  sail(h,h=>{if(h.incoming) h.choose(h.incoming.dock);}); assert.equal(h.status,'lost');
  assert.equal(h.lastReason,'crossing'); assert.equal(h.lives,0);
});
