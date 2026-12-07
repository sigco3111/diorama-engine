import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCutscene, checkCutscene } from '../src/gameplay/cutscene.js';
const gunner = JSON.parse(readFileSync(new URL('../../shard-isles/data/dialogue/gunner.json', import.meta.url)));
const S = (steps, extra = {}) => ({ id: 's', steps, ...extra });
const rec = (c) => { const ev = []; c.on((e) => ev.push(e)); return ev; };
test('validation: unknown type, missing dialogue ref, bad unlock node', () => {
  assert.equal(checkCutscene(S([{ type: 'zap' }])).length, 1);
  assert.match(checkCutscene(S([{ type: 'dialogue', ref: 'nope' }])).join(), /missing/);
  assert.match(checkCutscene(S([{ type: 'unlock', node: 'x' }]), { nodes: new Set(['a']) }).join(), /unlock node/);
  assert.throws(() => createCutscene(S([]), {}), /invalid cutscene/);
});
test('dialogue (existing format) blocks until advanced; wait blocks until time', () => {
  const c = createCutscene(S([{ type: 'dialogue', ref: 'gunner' }, { type: 'wait', duration: 1 }, { type: 'set', flag: 'met' }]), { dialogues: { gunner } });
  const ev = rec(c); assert.equal(c.node.id, 'a'); c.tick(5); assert.equal(c.node.id, 'a');
  assert.ok(c.advance()); assert.equal(c.node.id, 'b'); assert.ok(c.advance()); assert.equal(c.node, null); assert.equal(c.done, false);
  c.tick(0.5); assert.equal(c.done, false); c.tick(0.5); assert.ok(c.done);
  assert.deepEqual(ev.filter((e) => e.type === 'set').map((e) => e.flag), ['met']); assert.equal(ev.at(-1).skipped, false);
});
test('choices need an index', () => {
  const d = { id: 'q', portrait: 'p', speaker: {}, nodes: [{ id: 'a', text: {}, choices: [{ text: {}, next: 'b' }, { text: {}, next: 'c' }] }, { id: 'b', text: {} }, { id: 'c', text: {} }] };
  const c = createCutscene(S([{ type: 'dialogue', dialogue: d }]));
  const ev = rec(c); assert.equal(c.advance(), false); assert.ok(c.advance(1)); assert.equal(c.node.id, 'c'); assert.ok(ev.some((e) => e.type === 'choice' && e.index === 1));
});
test('camera tween interpolates, instant cut is immediate, async runs alongside', () => {
  const c = createCutscene(S([{ type: 'camera', to: { target: [0, 0, 0], zoom: 1 } }, { type: 'camera', to: { target: [10, 0, 0], zoom: 3 }, duration: 2, ease: 'linear' }, { type: 'camera', to: { zoom: 9 }, duration: 1, async: true }, { type: 'wait', duration: 1 }]));
  assert.deepEqual(c.camera.target, [0, 0, 0]); c.tick(1); assert.deepEqual(c.camera.target, [5, 0, 0]); assert.equal(c.camera.zoom, 2);
  c.tick(1); assert.equal(c.camera.zoom, 3); c.tick(0.5); assert.equal(c.done, false); c.tick(0.5); assert.ok(c.done); assert.equal(c.camera.zoom, 9);
});
test('parallel waits for all children; actor with duration blocks, async does not', () => {
  const c = createCutscene(S([{ type: 'parallel', steps: [{ type: 'wait', duration: 1 }, { type: 'wait', duration: 2 }] }, { type: 'actor', actor: 'hero', action: 'move', args: { to: [1, 0, 1] }, duration: 1, async: true }, { type: 'emit', name: 'x' }]));
  const ev = rec(c); c.tick(1); assert.ok(!ev.some((e) => e.type === 'emit')); c.tick(1); assert.ok(ev.some((e) => e.type === 'emit')); assert.equal(c.done, false); c.tick(1); assert.ok(c.done);
});
test('skip applies remaining effects once, in order, and ends skipped', () => {
  const c = createCutscene(S([{ type: 'set', flag: 'one' }, { type: 'dialogue', ref: 'gunner' }, { type: 'camera', to: { zoom: 4 }, duration: 5 }, { type: 'unlock', node: 'b' }, { type: 'set', flag: 'two' }]), { dialogues: { gunner } });
  const ev = rec(c); assert.ok(c.skip()); assert.ok(c.done); assert.equal(c.camera.zoom, 4);
  assert.deepEqual(ev.filter((e) => ['set', 'unlock'].includes(e.type)).map((e) => e.flag ?? e.node), ['b', 'two']); assert.equal(ev.at(-1).skipped, true); assert.deepEqual(ev.at(-1).flags, ['one', 'two']);
  assert.equal(c.skip(), false);
});
test('unskippable cutscene refuses skip', () => {
  const c = createCutscene(S([{ type: 'wait', duration: 1 }], { skippable: false })); assert.equal(c.skip(), false);
});
test('deterministic: same script and ticks give same events', () => {
  const run = () => { const c = createCutscene(S([{ type: 'camera', to: { zoom: 2 }, duration: 1 }, { type: 'set', flag: 'f' }])); const l = []; c.on((e) => l.push(JSON.stringify(e))); for (let i = 0; i < 30; i++) c.tick(0.05); return l; };
  assert.deepEqual(run(), run());
});
