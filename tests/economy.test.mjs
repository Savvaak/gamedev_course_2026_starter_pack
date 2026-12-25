import test from 'node:test';
import assert from 'node:assert/strict';
import { createEconomy, THEMES, ECONOMY_KEY } from '../src/game/economy.ts';
import { SKINS, skinPreviewSvg } from '../src/game/skins.ts';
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

test('v1.2 profile migration preserves wallet, themes, journal and record while unlocking classic skin',()=>{
  const older={balance:7777,best:18010,owned:['night','sunset'],theme:'sunset',shifts:7,wins:3,
    last:{delivered:112,mistakes:2,won:true,elapsed:655,score:18010}};
  const s=memory({[ECONOMY_KEY]:JSON.stringify(older)}); const e=createEconomy(s);
  assert.equal(e.balance,older.balance);assert.equal(e.best,older.best);assert.equal(e.theme,older.theme);
  assert.ok(e.owns('sunset'));assert.equal(e.shifts,7);assert.equal(e.wins,3);assert.deepEqual(e.last,older.last);
  assert.equal(e.skin,'classic');assert.ok(e.ownsSkin('classic'));assert.ok(!e.ownsSkin('rescue'));
  assert.ok(e.buySkin('rescue'));assert.ok(e.selectSkin('rescue'));
  const r=createEconomy(s);assert.equal(r.balance,older.balance-SKINS.rescue.cost);assert.ok(r.ownsSkin('rescue'));
  assert.equal(r.skin,'rescue');assert.equal(r.best,older.best);assert.equal(r.theme,'sunset');
  assert.deepEqual(r.last,older.last);assert.equal(r.shifts,7);
});

test('all skins use shared catalog prices, unlock once, are persisted and free to reselect',()=>{
  const s=memory(),e=createEconomy(s);
  assert.equal(e.buySkin('classic'),true);assert.equal(e.balance,0);
  assert.equal(e.buySkin('rescue'),false);assert.equal(e.selectSkin('rescue'),false);
  const skins=Object.keys(SKINS);e.earn(skins.reduce((sum,id)=>sum+SKINS[id].cost,0)+650);
  for(const id of skins){
    const before=e.balance;assert.ok(e.buySkin(id));assert.equal(e.balance,before-SKINS[id].cost);
    assert.ok(e.buySkin(id));assert.equal(e.balance,before-SKINS[id].cost);
    assert.ok(e.selectSkin(id));assert.equal(e.skin,id);assert.equal(createEconomy(s).skin,id);
  }
  const r=createEconomy(s);assert.equal(r.balance,650);
  assert.ok(skins.every(id=>r.ownsSkin(id)));assert.ok(r.selectSkin('classic'));assert.equal(r.balance,650);
  assert.equal(r.buySkin('invalid'),false);assert.equal(r.buySkin('__proto__'),false);assert.equal(r.balance,650);
  assert.ok(r.spend(600));assert.equal(r.balance,50);assert.equal(r.buyTheme('radar'),false);
});

test('corrupt or unowned saved skin falls back to classic, valid old fields survive',()=>{
  const s=memory({[ECONOMY_KEY]:JSON.stringify({balance:1000,owned:['night','radar'],theme:'radar',
    ownedSkins:['__proto__','neon','neon','wrong'],skin:'imperial',best:99,shifts:1,wins:1})});
  const e=createEconomy(s);
  assert.equal(e.skin,'classic');assert.ok(e.ownsSkin('neon'));assert.ok(!e.ownsSkin('imperial'));assert.equal(e.balance,1000);
  assert.equal(e.theme,'radar');assert.equal(e.best,99);
  assert.ok(e.selectSkin('neon'));const r=createEconomy(s);assert.equal(r.skin,'neon');assert.equal(r.balance,1000);
  assert.deepEqual(JSON.parse(s.getItem(ECONOMY_KEY)).ownedSkins,['classic','neon']);
});


test('each catalog entry has a distinct vector preview and non-empty descriptive metadata',()=>{
  const skins=Object.keys(SKINS);assert.equal(skins.length,6);
  const pictures=skins.map(id=>skinPreviewSvg(id));assert.equal(new Set(pictures).size,6);
  assert.ok(pictures.every(s=>s.startsWith('<svg')&&s.includes('viewBox')));
  assert.ok(skins.every(id=>SKINS[id].title&&SKINS[id].description));
});
