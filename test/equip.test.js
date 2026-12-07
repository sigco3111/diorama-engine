import test from 'node:test'; import assert from 'node:assert/strict';
import { gearBonus, optimize, withGear, scoreGear } from '../src/index.js';
const gear = { sword: { slot: 'weapon', bonus: { atk: 4 } }, staff: { slot: 'weapon', bonus: { mag: 4 } }, vest: { slot: 'armor', bonus: { def: 3 } }, ring: { slot: 'charm', bonus: { spd: 2 } } };
const fighter = { id: 'f', atk: 10, mag: 2 }, mage = { id: 'm', atk: 3, mag: 9 };
test('gearBonus sums', () => assert.deepEqual(gearBonus({ weapon: 'sword', armor: 'vest' }, gear), { atk: 4, def: 3 }));
test('withGear', () => assert.equal(withGear({ atk: 10 }, { weapon: 'sword' }, gear).atk, 14));
test('fighter prefers sword, mage prefers staff', () => { assert.ok(scoreGear(gear.sword, fighter) > scoreGear(gear.staff, fighter)); assert.ok(scoreGear(gear.staff, mage) > scoreGear(gear.sword, mage)); });
test('optimize gives each unit the matching weapon', () => { const r = optimize([fighter, mage], { sword: 1, staff: 1, vest: 1 }, gear); assert.equal(r.f.weapon, 'sword'); assert.equal(r.m.weapon, 'staff'); assert.equal(r.f.armor, 'vest'); assert.equal(r.m.armor, null); });
test('optimize uses each copy once and respects locked', () => { const r = optimize([fighter, mage], { sword: 1, vest: 1 }, gear, { locked: { f: { weapon: 'sword' } } }); assert.equal(r.f.weapon, 'sword'); assert.notEqual(r.m.weapon, 'sword'); });

test('piece goes to who benefits most, not first in line', () => { const r = optimize([fighter, mage], { staff: 1 }, gear); assert.equal(r.m.weapon, 'staff'); assert.equal(r.f.weapon, null); });
