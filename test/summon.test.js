import test from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, mulberry32 } from '../src/battle/atb.js';
import { createSummons } from '../src/battle/summon.js';
const hero = (id, over = {}) => ({ id, side: 'ally', name: id, stats: { hp: 60, mp: 20, atk: 8, def: 4, mag: 6, spd: 7 }, summons: ['ifrit'], ...over });
const foe = (id, over = {}) => ({ id, side: 'foe', name: id, stats: { hp: 40, atk: 1, def: 2, spd: 1 }, ...over });
const SUM = { ifrit: { id: 'ifrit', name: 'Ifrit', power: 3, mp: 12, elem: 'fire', uses: 2, cooldown: 2 }, free: { id: 'free', name: 'Free', power: 1, mp: 0 } };
function setup(units, summons = SUM) {
  const sm = createSummons({ summons });
  const b = createBattle({ units, rng: mulberry32(4), handlers: sm.handlers }); sm.attach(b);
  const log = []; b.on((e) => log.push(e));
  return { b, sm, log };
}
const ready = (b, id) => { for (let i = 0; i < 400 && !b.byId.get(id).ready; i++) b.tick(0.1); b.byId.get(id).ready = true; if (!b.queue.includes(id)) b.queue.push(id); };
test('summon hits every foe, spends MP, emits summon then dmg events', () => {
  const { b, log } = setup([hero('a'), foe('x'), foe('y'), foe('z')]);
  ready(b, 'a'); assert.ok(b.command({ type: 'summon', summon: 'ifrit' }, 'a'));
  assert.equal(b.byId.get('a').mp, 8);
  const i = log.findIndex((e) => e.t === 'summon'); assert.ok(i >= 0); assert.equal(log[i].usesLeft, 1); assert.equal(log[i].mp, 12);
  assert.equal(log[i - 1].t, 'act');
  const hits = log.filter((e) => e.t === 'dmg' && e.src === 'a'); assert.deepEqual(hits.map((e) => e.tgt).sort(), ['x', 'y', 'z']);
  assert.ok(hits.every((e) => e.label === 'Ifrit' && e.amount > 0));
});
test('weakness multiplies summon damage; KOs end the battle', () => {
  const plain = setup([hero('a'), foe('x', { stats: { hp: 999, atk: 1, def: 2, spd: 1 } })]); ready(plain.b, 'a'); plain.b.command({ type: 'summon', summon: 'ifrit' }, 'a');
  const weak = setup([hero('a'), foe('x', { stats: { hp: 999, atk: 1, def: 2, spd: 1 }, elem: { weak: ['fire'] } })]); ready(weak.b, 'a'); weak.b.command({ type: 'summon', summon: 'ifrit' }, 'a');
  assert.ok(weak.log.find((e) => e.t === 'dmg').amount > plain.log.find((e) => e.t === 'dmg').amount * 1.3);
  const k = setup([hero('a'), foe('x', { stats: { hp: 5, atk: 1, def: 0, spd: 1 } })]); ready(k.b, 'a'); k.b.command({ type: 'summon', summon: 'ifrit' }, 'a');
  assert.equal(k.b.over, 'victory'); assert.ok(k.log.some((e) => e.t === 'ko'));
});
test('restrictions: MP, not learned, unknown, silence, dead; rejected command changes nothing', () => {
  const { b, sm, log } = setup([hero('a'), hero('n', { summons: [] }), foe('x', { stats: { hp: 999, atk: 1, def: 2, spd: 1 } })]);
  ready(b, 'a'); ready(b, 'n');
  assert.equal(b.command({ type: 'summon', summon: 'ifrit' }, 'n'), false); assert.equal(sm.why(b.byId.get('n'), 'ifrit'), 'not-learned');
  assert.equal(b.command({ type: 'summon', summon: 'nope' }, 'a'), false); assert.equal(sm.why(b.byId.get('a'), 'nope'), 'unknown');
  b.byId.get('a').status.silence = 2; assert.equal(sm.why(b.byId.get('a'), 'ifrit'), 'silenced'); assert.equal(b.command({ type: 'summon', summon: 'ifrit' }, 'a'), false); delete b.byId.get('a').status.silence;
  b.byId.get('a').mp = 11; assert.equal(b.command({ type: 'summon', summon: 'ifrit' }, 'a'), false); assert.equal(sm.why(b.byId.get('a'), 'ifrit'), 'mp');
  assert.equal(b.byId.get('a').mp, 11); assert.ok(b.queue.includes('a'), 'still ready, still queued'); assert.ok(!log.some((e) => e.t === 'summon'));
  b.byId.get('a').mp = 20; assert.ok(b.command({ type: 'summon', summon: 'ifrit' }, 'a'));
});
test('uses per battle and cooldown (counted in party actions)', () => {
  const { b, sm } = setup([hero('a', { stats: { hp: 999, mp: 99, atk: 8, def: 4, mag: 6, spd: 7 } }), foe('x', { stats: { hp: 99999, atk: 1, def: 99, spd: 1 } })]);
  ready(b, 'a'); assert.ok(b.command({ type: 'summon', summon: 'ifrit' }, 'a')); assert.equal(sm.cooldownLeft('ifrit'), 2);
  ready(b, 'a'); assert.equal(b.command({ type: 'summon', summon: 'ifrit' }, 'a'), false); assert.equal(sm.why(b.byId.get('a'), 'ifrit'), 'cooldown');
  assert.ok(b.command({ type: 'attack' }, 'a')); assert.equal(sm.cooldownLeft('ifrit'), 1);
  ready(b, 'a'); assert.ok(b.command({ type: 'attack' }, 'a')); assert.equal(sm.cooldownLeft('ifrit'), 0);
  ready(b, 'a'); assert.ok(b.command({ type: 'summon', summon: 'ifrit' }, 'a')); assert.equal(sm.usesLeft('ifrit'), 0);
  for (let i = 0; i < 3; i++) { ready(b, 'a'); b.command({ type: 'attack' }, 'a'); }
  ready(b, 'a'); assert.equal(sm.why(b.byId.get('a'), 'ifrit'), 'uses'); assert.equal(b.command({ type: 'summon', summon: 'ifrit' }, 'a'), false);
});
test('battles without handlers are unchanged: summon is a no-op action', () => {
  const b = createBattle({ units: [hero('a'), foe('x')], rng: mulberry32(4) }); const log = []; b.on((e) => log.push(e.t)); ready(b, 'a');
  b.command({ type: 'summon', summon: 'ifrit' }, 'a'); assert.ok(!log.includes('summon') && !log.includes('dmg')); assert.equal(b.byId.get('a').mp, 20);
});
