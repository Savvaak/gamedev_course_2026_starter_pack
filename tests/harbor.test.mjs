import test from 'node:test';
import assert from 'node:assert/strict';
import { Harbor, PHASES, TARGET, LIMIT, YIELD_TIME, REPAIR_STREAK, SUPPLIES, TRAINING_TARGET, SLOW_DURATION, SLOW_FACTOR, EXPRESS_BONUS, REVEAL_POINT } from '../src/game/Harbor.ts';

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
    if(b&&!b.requestPending) h.choose(b.dock,approach);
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

test('supplies debit only after validation; repair, shield and slow apply and reset with correct limits', () => {
  const h=seededHarbor();let bank=10000;const debit=n=>{if(n>bank)return false;bank-=n;return true};
  h.start();assert.equal(h.buy('repair',debit),false);assert.equal(bank,10000);
  assert.equal(h.buy('slow',()=>false),false);assert.equal(h.slowRemaining,0);
  h.pause();assert.ok(h.buy('slow',debit));assert.equal(h.slowRemaining,SLOW_DURATION);
  assert.equal(h.buy('slow',debit),false);const paused=snapshot(h);
  h.step(2);assert.deepEqual(snapshot(h),paused);assert.equal(h.slowRemaining,SLOW_DURATION);
  h.resume();const first=h.boats[0],progress=first.progress;h.step(1);
  assert.ok(Math.abs((first.progress-progress)*first.travel-SLOW_FACTOR)<1e-8);
  assert.equal(h.slowRemaining,SLOW_DURATION-1);
  assert.ok(h.buy('shield',debit));assert.equal(h.buy('shield',debit),false);
  sail(h,()=>{},h=>h.mistakes===1);
  assert.equal(h.insured,false);assert.equal(h.lives,LIMIT);assert.equal(h.delivered,0);
  sail(h,h=>{for(const lane of [0,1]){const b=h.incomingFor(lane);if(b)h.choose(1-b.dock,lane)}},h=>h.mistakes===2);
  assert.equal(h.lives,LIMIT-1);assert.ok(h.buy('repair',debit));assert.equal(h.lives,LIMIT);
  assert.equal(h.buy('repair',debit),false);assert.equal(h.mistakes,2);
  assert.equal(bank,10000-SUPPLIES.slow.price-SUPPLIES.shield.price-SUPPLIES.repair.price);
  assert.equal(h.spent,SUPPLIES.slow.price+SUPPLIES.shield.price+SUPPLIES.repair.price);
  h.start();assert.deepEqual(h.supplies,{repair:0,slow:0,shield:0});assert.equal(h.spent,0);assert.equal(h.slowRemaining,0);
});

test('training reaches both new stages, reveals requests fairly; express gains bonus and never overlaps with special order', () => {
  const h=seededHarbor();h.start('training');assert.equal(h.target,TRAINING_TARGET);
  let pending=0,express=0,reveals=0,phases=[];
  for(let i=0;i<10000&&h.status==='active';i++){
    guide(h);
    for(const b of h.boats){
      if(b.requestPending){pending++;assert.ok(!b.express&&!b.crossing);assert.ok((.54-REVEAL_POINT)*b.travel>2);}
      if(b.express){express++;assert.ok(!b.crossing&&!b.requestPending);}
    }
    const ev=h.step(.05);
    if(ev.includes('reveal'))reveals++;
    if(ev.includes('phase'))phases.push(h.delivered);
  }
  assert.deepEqual(phases,[3,8]);assert.equal(h.status,'won');assert.equal(h.delivered,15);
  assert.equal(h.lives,LIMIT);assert.ok(express>0);assert.ok(pending>0);assert.ok(reveals>0);
  const e=seededHarbor();e.start();e.boats=[{id:999,dock:0,path:0,progress:.999,approach:0,travel:7,crossing:false,yielded:false,hold:0,conflict:false,express:true}];
  e.step(.05);assert.equal(e.score,100+EXPRESS_BONUS);
});
