import test from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, mulberry32, decideAction, autoStep, mergePolicy, PRESETS } from '../src/index.js';

const skills = {
  slash: { id: 'slash', kind: 'phys', power: 2, mp: 0, target: 'one' },
  bolt: { id: 'bolt', kind: 'magic', power: 2.2, mp: 5, target: 'one', elem: 'lightning' },
  fire: { id: 'fire', kind: 'magic', power: 1.8, mp: 8, target: 'all', elem: 'fire' },
  mend: { id: 'mend', kind: 'heal', power: 2.5, mp: 4, target: 'ally' },
};
const mk = (seed) => {
  const units = [
    { id: 'a', side: 'ally', name: 'A', stats: { hp: 60, mp: 20, atk: 9, def: 4, mag: 4, spd: 6 }, skills: ['slash', 'mend'], limitSkill: { id: 'limit', kind: 'phys', power: 4, target: 'all', mp: 0 } },
    { id: 'b', side: 'ally', name: 'B', stats: { hp: 44, mp: 36, atk: 5, def: 3, mag: 10, spd: 7 }, skills: ['bolt', 'fire'] },
    { id: 'c', side: 'ally', name: 'C', stats: { hp: 48, mp: 14, atk: 8, def: 3, mag: 3, spd: 8 }, skills: ['slash'] },
    ...[0, 1, 2].map((i) => ({ id: 'g' + i, side: 'foe', name: 'G', stats: { hp: 150, mp: 0, atk: 9, def: 2, spd: 5 }, skills: [], exp: 10, gil: 5, elem: { weak: ['fire'] } })),
  ];
  const items = { potion: { id: 'potion', hp: 40, target: 'ally', count: 3 }, ether: { id: 'ether', mp: 15, target: 'ally', count: 2 }, phoenix: { id: 'phoenix', revive: 0.4, target: 'ally', count: 1 } };
  return { b: createBattle({ units, skills, items, rng: mulberry32(seed), wait: true }), items };
};
function run(policy, seed) {
  const { b, items } = mk(seed); const ctx = { skills, items }; let mp0 = b.units.filter((u) => u.side === 'ally').reduce((s, u) => s + u.mp, 0), t = 0, cmds = 0;
  while (!b.over && t < 600) { cmds += autoStep(b, policy, ctx); b.tick(0.1); t += 0.1; }
  const mpLeft = b.units.filter((u) => u.side === 'ally').reduce((s, u) => s + u.mp, 0);
  const itemsUsed = (3 - items.potion.count) + (2 - items.ether.count) + (1 - items.phoenix.count);
  return { result: b.over, mpUsed: mp0 - mpLeft, itemsUsed, time: t, cmds };
}
const avg = (pol, n = 40) => { const r = Array.from({ length: n }, (_, i) => run(pol, i + 1)); return { done: r.every((x) => x.result), win: r.filter((x) => x.result === 'victory').length / n, mp: r.reduce((s, x) => s + x.mpUsed, 0) / n, items: r.reduce((s, x) => s + x.itemsUsed, 0) / n }; };

test('auto battle always terminates and mostly wins', () => { const r = avg(PRESETS.balanced); assert.ok(r.done); assert.ok(r.win > 0.7, JSON.stringify(r)); });
test('conserve spends less MP than free', () => { const c = avg({ mp: 'conserve' }), f = avg({ mp: 'free' }); assert.ok(c.mp < f.mp, JSON.stringify({ c, f })); });
test('items: never uses none, free uses at least as many as emergency', () => { const n = avg({ items: 'never' }), e = avg({ items: 'emergency' }), f = avg({ items: 'free' }); assert.equal(n.items, 0); assert.ok(f.items >= e.items, JSON.stringify({ e, f })); });
test('per-character manual override leaves that unit to the player', () => { const { b, items } = mk(1); b.tick(5); const pol = { overrides: { a: { manual: true }, b: { manual: true }, c: { manual: true } } }; assert.equal(decideAction(b, b.units[0], pol, { skills, items }), null); });
test('mergePolicy merges per-unit overrides', () => { const p = mergePolicy({ overrides: { a: { mp: 'free' } } }, { overrides: { a: { items: 'never' } } }); assert.deepEqual(p.overrides.a, { mp: 'free', items: 'never' }); });
test('flee when losing', () => { const { b, items } = mk(2); b.units.filter((u) => u.side === 'ally').forEach((u) => { u.hp = 3; }); assert.equal(decideAction(b, b.units[0], { flee: 'losing' }, { skills, items }).type, 'flee'); });
