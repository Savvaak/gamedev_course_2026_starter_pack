import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnalytics, GAME_VERSION, startAttempt, track } from '../src/game/analytics.ts';

function recorder() {
  const log = []; let sequence = 0;
  const events = createAnalytics((name, params) => log.push({ name, ...params }), () => 'a' + ++sequence);
  return { ...events, log };
}
test('start, milestones, completion, replay: eight distinct goals, identifiers per attempt', () => {
  const a = recorder();
  a.track('first_action'); // before start
  a.startAttempt(); a.track('game_start');
  a.track('first_action', { input: 'keyboard' }); a.track('first_action');
  a.track('first_delivery'); a.track('first_delivery');
  a.track('phase_2_reached'); a.track('phase_2_reached'); a.track('phase_3_reached'); a.track('phase_4_reached'); a.track('phase_4_reached');
  a.track('routing_error', { mistakes: 1, reason: 'wrong_dock', phase: 3 });
  a.track('routing_error', { mistakes: 1, reason: 'wrong_dock', phase: 3 });
  a.track('shift_completed'); a.track('game_over', { outcome: 'win' });
  a.track('game_over'); a.track('first_action'); a.track('restart'); a.track('restart');
  a.startAttempt(); a.track('first_action');
  assert.deepEqual(a.log.map(r => r.name), ['game_start','first_action','first_delivery',
    'phase_reached','phase_reached','phase_reached','routing_error','shift_completed','game_over','restart','game_start','first_action']);
  assert.deepEqual(a.log.filter(r => r.name === 'phase_reached').map(r => r.phase), [2,3,4]);
  assert.equal(GAME_VERSION, '1.4.0');
  assert.ok(a.log.slice(0,10).every(r => r.attempt_id === 'a1' && r.game_version === GAME_VERSION));
  assert.equal(a.log.at(-1).attempt_id, 'a2');
});
test('allowlist, four accumulated errors (after a repair) and loss; no arbitrary or identifying inputs in payload', () => {
  const a = recorder(); a.startAttempt(); a.track('something_private');
  a.track('routing_error', { mistakes: 0 }); a.track('routing_error', {});
  for (const n of [1,2,3,4]) a.track('routing_error', { mistakes:n, reason:'crossing' });
  a.track('game_over', { outcome:'loss', delivered:4.85, phone:'secret', reason:'unsanitized',
    game_version:'wrong', attempt_id:'wrong', score:Infinity, elapsed_s:-2 });
  assert.deepEqual(a.log.at(-1), { name:'game_over', outcome:'loss', delivered:4, game_version:GAME_VERSION, attempt_id:'a1' });
  assert.equal(a.log.filter(r => r.name === 'routing_error').length,4);
  assert.ok(!a.log.some(r => r.name === 'shift_completed'));
});
test('no browser, no counter, or broken receiver must not break gameplay', () => {
  assert.doesNotThrow(() => { startAttempt(); track('first_delivery'); });
  const a = createAnalytics(() => { throw Error('blocked'); }, () => 'id');
  assert.doesNotThrow(() => { a.startAttempt(); a.track('game_over',{outcome:'loss'}); });
});

test('consent defaults to no collection; denial/grant persist separately from game profile', async () => {
  const {createConsentStore,ANALYTICS_CONSENT_KEY}=await import('../src/game/analytics.ts');
  const storage=new Map();
  const adapter={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
  let consent=createConsentStore(adapter);
  assert.equal(consent.get(),'unset');
  assert.equal(consent.set('denied'),true);
  assert.equal(storage.get(ANALYTICS_CONSENT_KEY),'denied');
  consent=createConsentStore(adapter);assert.equal(consent.get(),'denied');
  consent.set('granted');assert.equal(createConsentStore(adapter).get(),'granted');
  consent.sync('garbage');assert.equal(consent.get(),'unset');
  const blocked=createConsentStore({getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}});
  assert.equal(blocked.get(),'unset');assert.equal(blocked.set('granted'),false);assert.equal(blocked.get(),'granted');
});
test('consent gate sends only consented new attempts; refusal and withdrawal drop rather than buffer', async () => {
  const {createConsentGate}=await import('../src/game/analytics.ts');
  let consent='unset';const actual=[];
  const gate=createConsentGate(()=>consent,(goal,params)=>actual.push({goal,params}));
  gate.send('game_start',{attempt_id:'a1'});gate.send('first_action',{});
  consent='granted';gate.send('first_delivery',{}); // cannot opt in retrospectively/mid-attempt
  assert.deepEqual(actual,[]);
  gate.send('game_start',{attempt_id:'a2'});gate.send('first_action',{});
  consent='denied';gate.reset();gate.send('first_delivery',{});
  consent='granted';gate.send('game_over',{});gate.send('restart',{});
  gate.send('game_start',{attempt_id:'a3'});gate.send('first_delivery',{});
  assert.deepEqual(actual.map(e=>e.goal),['game_start','first_action','game_start','first_delivery']);
});
