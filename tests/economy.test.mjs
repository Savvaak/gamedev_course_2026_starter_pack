import test from 'node:test';
import assert from 'node:assert/strict';
import { createEconomy, THEMES, ECONOMY_KEY } from '../src/game/economy.ts';
function memory(initial={}) {
  const m=new Map(Object.entries(initial));
  return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};
}
test('one wallet: score earns credits 1:1, spending cannot exceed balance or create money',()=>{
  const storage=memory(),e=createEconomy(storage);
  assert.equal(e.balance,0); e.earn(700);e.earn(150);
  assert.equal(e.balance,850);assert.equal(e.spend(851),false);
  for(const bad of [-1,NaN,Infinity,0.1,'50']){e.earn(bad);assert.equal(e.spend(bad),false);}
  assert.equal(e.spend(600),true);assert.equal(e.balance,250);
  assert.equal(createEconomy(storage).balance,250);
});
test('persistent theme purchases are charged once, active selection is restricted to purchased themes',()=>{
  const s=memory(),e=createEconomy(s);
  assert.equal(e.theme,'night');assert.equal(e.buyTheme('sunset'),false);assert.equal(e.selectTheme('radar'),false);
  e.earn(THEMES.sunset.cost+THEMES.radar.cost);
  assert.equal(e.buyTheme('sunset'),true);assert.equal(e.buyTheme('sunset'),true);
  assert.equal(e.balance,THEMES.radar.cost);assert.equal(e.selectTheme('sunset'),true);
  const reloaded=createEconomy(s);assert.equal(reloaded.theme,'sunset'); assert.ok(reloaded.owns('sunset'));
  assert.ok(reloaded.buyTheme('radar'));assert.ok(reloaded.selectTheme('radar'));assert.equal(reloaded.balance,0);
  assert.ok(reloaded.selectTheme('night'));assert.equal(reloaded.balance,0);
});
test('journal stores score, cumulative outcome and last shift independently of credits',()=>{
  const s=memory(),e=createEconomy(s);e.earn(1000);e.spend(600);
  e.record(700,{delivered:5,mistakes:3,elapsed:39.9,won:false});
  e.record(550,{delivered:5,mistakes:1,elapsed:38.2,won:true});
  const r=createEconomy(s);assert.equal(r.balance,400);assert.equal(r.best,700);
  assert.equal(r.shifts,2);assert.equal(r.wins,1);
  assert.deepEqual(r.last,{delivered:5,mistakes:1,elapsed:38,won:true,score:550});
});
test('malformed saves and storage denial are safe, invalid theme IDs ignored',()=>{
  const damaged=createEconomy(memory({[ECONOMY_KEY]:JSON.stringify({balance:-15,best:'900',owned:['hack','sunset','sunset'],theme:'radar',wins:50,shifts:2})}));
  assert.equal(damaged.balance,0);assert.equal(damaged.best,0);assert.equal(damaged.theme,'night');assert.equal(damaged.wins,2);
  assert.equal(damaged.buyTheme('hack'),false);assert.equal(damaged.selectTheme('hack'),false);
  const offline=createEconomy({getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}});
  offline.earn(25);assert.equal(offline.balance,25);assert.ok(offline.spend(20));assert.equal(offline.balance,5);
});
