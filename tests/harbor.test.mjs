import test from 'node:test';
import assert from 'node:assert/strict';
import { Harbor, PHASES, TARGET, LIMIT, YIELD_TIME, REPAIR_STREAK } from '../src/game/Harbor.ts';

function snapshot(h) {
  return structuredClone({status:h.status,routes:h.routes,phase:h.phase,elapsed:h.elapsed,
    next:h.nextArrival,score:h.score,lives:h.lives,mistakes:h.mistakes,delivered:h.delivered,boats:h.boats});
}
function seededHarbor(seed=1977) {
  let state=seed;
  return new Harbor(() => {state=(state*1664525+1013904223)>>>0;return state/2**32;});
}
function sail(h, policy, stopWhen=() => false, dt=0.05) {
  const milestones=[];
  for(let i=0; i<Math.ceil(1500/dt) && h.status==='active' && !stopWhen(h); i++) {
    policy(h);
    const events=h.step(dt);
    if(events.includes('phase')) milestones.push(h.delivered);
  }
  return milestones;
}
function guide(h) {
  // All requests need real actions on their own switch. Yield only the priority request.
  if(h.priority) h.yieldWay();
  for(const approach of [0,1]) {
    const b=h.incomingFor(approach);
    if(b) h.choose(b.dock,approach);
  }
}
test('first phase: immediate decision, at least three actual route changes and phase 2 by 45 s', () => {
  const h=seededHarbor(); h.start();
  const first=h.incomingFor(0); assert.ok(first);
  assert.notEqual(h.routes[0],first.dock,'first arriving ferry must need a conscious route selection');
  h.choose(1,1); assert.equal(h.routes[1],0,'approach B locked in first phase');
  let changes=0;
  sail(h,h=>{
    const before=h.routes[0];guide(h);if(h.routes[0]!==before)changes++;
  },h=>h.phase===1);
  assert.equal(h.phase,1);
  assert.ok(changes>=3,'at least three changed routes before phase two');
  assert.ok(h.elapsed<=45);
  assert.equal(h.lives,LIMIT);
});
test('phase 2: simultaneous opposite requests can be satisfied independently', () => {
  const h=seededHarbor();h.start();
  const simultaneous=h=>h.phase===1 && h.incomingFor(0)?.dock!==h.incomingFor(1)?.dock &&
    h.incomingFor(0)!=null && h.incomingFor(1)!=null;
  sail(h,guide,simultaneous);
  assert.equal(h.phase,1);
  assert.ok(simultaneous(h),'actual seed must produce two competing directions in phase 2');
  const a=h.incomingFor(0), b=h.incomingFor(1);
  const beforeB=h.routes[1];h.choose(a.dock,0);assert.equal(h.routes[1],beforeB);
  h.choose(b.dock,1);assert.equal(h.routes[0],a.dock);
  assert.notEqual(h.routes[0],h.routes[1]);
  const before=h.delivered;
  sail(h,guide,h=>!h.boats.some(x=>x.id===a.id||x.id===b.id));
  assert.ok(h.delivered>=before+2);assert.equal(h.lives,LIMIT);
  assert.equal(a.path,a.dock);assert.equal(b.path,b.dock);
});
test('full alpha: all three milestones and a perfect night shift with seeded and extreme direction patterns', () => {
  for(const h of [seededHarbor(1977),seededHarbor(12345),seededHarbor(19),new Harbor(()=>0),new Harbor(()=>.99)]) {
    h.start(); const milestones=sail(h,guide);
    assert.deepEqual(milestones, PHASES.slice(1).map(p=>p.from));
    assert.equal(h.status,'won'); assert.equal(h.delivered,TARGET); assert.equal(h.lives,LIMIT);
    assert.ok(h.elapsed>=600 && h.elapsed<=900,'shift duration '+h.elapsed); assert.ok(h.score>0);
    const before=snapshot(h); h.step(20); assert.deepEqual(snapshot(h),before);
    h.start(); assert.equal(h.phase,0); assert.equal(h.delivered,0); assert.equal(h.streak,0);
    assert.equal(h.score,0); assert.equal(h.lives,LIMIT); assert.equal(h.boats.length,1);
    assert.deepEqual(h.routes,[0,0]);
  }
});
test('three wrong routes lose a shift; changes after the buoy do not reroute a locked boat', () => {
  const h=seededHarbor(); h.start();
  const wrong=h=>{for(const approach of [0,1]){const b=h.incomingFor(approach);if(b)h.choose(1-b.dock,approach);}};
  sail(h,wrong,h=>h.boats[0]?.path!==null);
  const first=h.boats[0]; assert.notEqual(first.path,first.dock); const locked=first.path; h.choose(first.dock,first.approach);
  h.step(0.05); assert.equal(first.path,locked);
  sail(h,wrong);
  assert.equal(h.status,'lost'); assert.equal(h.lives,0); assert.equal(h.lastReason,'wrong_dock');
});
test('priority crossing: ignored yields lose; a valid yield pauses a boat once, full pause freezes both switches', () => {
  const h=seededHarbor(); h.start(); sail(h,guide,h=>Boolean(h.priority));
  assert.equal(h.phase,2);
  const boat=h.priority;const progress=boat.progress;assert.equal(h.yieldWay(),true);
  assert.ok(boat.yielded); assert.equal(boat.hold,YIELD_TIME);
  // May have another priority ferry, but the same boat must never be held again.
  const firstHold=boat.hold;
  h.yieldWay(); assert.equal(boat.hold,firstHold);
  h.step(0.4); assert.equal(boat.progress,progress);
  for(let i=0;i<5;i++) {
    h.pause();const paused=snapshot(h);h.choose(1-h.routes[0],0);h.choose(1-h.routes[1],1);
    assert.equal(h.yieldWay(),false);h.step(15);
    assert.deepEqual(snapshot(h),paused);h.resume();
  }
  sail(h,h=>{for(const approach of [0,1]) {const b=h.incomingFor(approach);if(b)h.choose(b.dock,approach);}});
  assert.equal(h.status,'lost'); assert.equal(h.lastReason,'crossing'); assert.equal(h.lives,0);
});


test('loss recovery: each 12 correct deliveries repairs one life; total errors never decrease', () => {
  const h=seededHarbor(); h.start();
  // The correct action on the first ferry is deliberately not made.
  sail(h,()=>{},h=>h.mistakes===1);
  assert.equal(h.lives,LIMIT-1);assert.equal(h.mistakes,1);
  sail(h,guide,h=>h.streak>=REPAIR_STREAK-1);
  assert.equal(h.lives,LIMIT-1,'no repair before the required streak');
  sail(h,guide,h=>h.streak>=REPAIR_STREAK);
  assert.equal(h.lives,LIMIT);assert.equal(h.mistakes,1,'repair does not erase telemetry');
  sail(h,()=>{},h=>h.mistakes===2);
  assert.equal(h.mistakes,2);assert.equal(h.streak,0);
  assert.equal(h.lives,LIMIT-1); h.start(); assert.equal(h.mistakes,0);
});

test('simultaneous mistakes: both errors are individually identified for analytics', () => {
  const h=seededHarbor(); h.start();sail(h,guide,h=>h.phase===1);
  // Force two valid phase-2 boats approaching separate buoys at the same instant.
  // This focused unit scenario exercises the otherwise rare equal-arrival boundary.
  h.boats=[
    {id:900,dock:1,path:0,progress:.999,approach:0,travel:7,crossing:false,yielded:false,hold:0,conflict:false},
    {id:901,dock:0,path:1,progress:.999,approach:1,travel:7,crossing:false,yielded:false,hold:0,conflict:false},
  ];
  const before=h.mistakes;const events=h.step(.05);
  assert.equal(events.filter(e=>e==='error').length,2);
  assert.deepEqual(h.mistakesThisStep,[{mistakes:before+1,reason:'wrong_dock'},{mistakes:before+2,reason:'wrong_dock'}]);
  assert.equal(h.mistakes,before+2);
});
