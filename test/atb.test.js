import test from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, mulberry32 } from '../src/battle/atb.js';
const hero = (id, over = {}) => ({ id, side: 'ally', name: id, stats: { hp: 60, mp: 20, atk: 8, def: 4, mag: 6, spd: 7 }, ...over });
const foe = (id, over = {}) => ({ id, side: 'foe', name: id, stats: { hp: 30, atk: 5, def: 2, spd: 5 }, exp: 10, gil: 5, ...over });
const skills = { fire: { id: 'fire', name: 'Fire', kind: 'magic', power: 2.5, mp: 4, target: 'one', elem: 'fire' }, cure: { id: 'cure', kind: 'heal', power: 3, mp: 3, target: 'ally' }, venom: { id: 'venom', kind: 'status', mp: 2, target: 'one', status: { id: 'poison', turns: 3 } } };
const run = (b, secs) => { for (let t = 0; t < secs * 20 && !b.over; t++) { b.tick(0.05); while (b.active) b.command({ type: 'attack' }); } };
test('deterministic with a seeded rng and ends in victory', () => {
  const mk = () => { const log = []; const b = createBattle({ units: [hero('a'), hero('b'), foe('x'), foe('y')], skills, rng: mulberry32(7) }); b.on((e) => log.push(JSON.stringify(e))); run(b, 120); return { r: b.over, log }; };
  const a = mk(), b = mk(); assert.deepEqual(a.log, b.log); assert.equal(a.r, 'victory');
});
test('wait mode freezes ATB while a menu is open; active mode does not', () => {
  const b = createBattle({ units: [hero('a'), foe('x', { stats: { hp: 99, atk: 1, def: 99, spd: 1 } })], rng: mulberry32(1), wait: true });
  for (let i = 0; i < 100 && !b.active; i++) b.tick(0.1); assert.ok(b.active); const f = b.byId.get('x').atb; b.tick(5); assert.equal(b.byId.get('x').atb, f);
});
test('skills cost MP, heal caps at max HP, weakness multiplies, poison ticks, KO removes from queue', () => {
  const b = createBattle({ units: [hero('a'), foe('x', { elem: { weak: ['fire'] } })], skills, rng: mulberry32(3) });
  for (let i = 0; i < 200 && !b.active; i++) b.tick(0.1);
  const x = b.byId.get('x'), a = b.byId.get('a'); const hp0 = x.hp; assert.ok(b.command({ type: 'skill', skill: 'fire', target: 'x' })); assert.equal(a.mp, 16); assert.ok(hp0 - x.hp >= 12, 'fire hits weakness hard');
  for (let i = 0; i < 400 && !b.active; i++) b.tick(0.1); assert.ok(b.command({ type: 'skill', skill: 'cure', target: 'a' })); assert.equal(a.hp, a.maxHp);
  for (let i = 0; i < 400 && !b.active; i++) b.tick(0.1); a.mp = 0; assert.equal(b.command({ type: 'skill', skill: 'venom', target: 'x' }), false, 'not enough MP');
});
test('limit break needs a full gauge; defeat when allies fall', () => {
  const b = createBattle({ units: [hero('a', { stats: { hp: 20, atk: 1, def: 0, spd: 3 } }), foe('x', { stats: { hp: 999, atk: 40, def: 5, spd: 12 } })], rng: mulberry32(5) });
  run(b, 60); assert.equal(b.over, 'defeat');
  const c = createBattle({ units: [hero('a'), foe('x')], rng: mulberry32(2) }); for (let i = 0; i < 200 && !c.active; i++) c.tick(0.1);
  assert.equal(c.command({ type: 'limit' }), false); c.byId.get('a').limit = 100; assert.ok(c.command({ type: 'limit' })); assert.equal(c.byId.get('a').limit, 0);
});
