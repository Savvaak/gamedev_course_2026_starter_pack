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
