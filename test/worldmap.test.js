import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWorldMap, checkWorldMap } from '../src/gameplay/worldmap.js';
const W = () => ({ id: 't', start: 'a', nodes: [
  { id: 'a', name: {}, kind: 'town', pos: [0, 0, 0], links: ['b'] },
  { id: 'b', name: {}, kind: 'dungeon', pos: [1, 0, 0], links: ['a', { to: 'c', flag: 'seam_mended' }] },
  { id: 'c', name: {}, kind: 'town', pos: [2, 0, 0], links: ['b', 'd'], locked: true },
  { id: 'd', name: {}, kind: 'dungeon', pos: [3, 0, 0], links: ['c'], locked: true, unlock: { flags: ['gap_open'], visited: ['c'] } },
] });
test('valid world has no errors; shipped main.json passes', () => {
  assert.deepEqual(checkWorldMap(W()), []);
  assert.deepEqual(checkWorldMap(JSON.parse(readFileSync(new URL('../../shard-isles/data/world/main.json', import.meta.url)))), []);
  const bad = W(); bad.nodes[0].links.push('zz'); assert.equal(checkWorldMap(bad).length, 1);
});
test('travel follows unlocked nodes and open links; two-way links', () => {
  const m = createWorldMap(W());
  assert.equal(m.why('c'), 'locked'); assert.equal(m.why('zz'), 'unknown'); assert.equal(m.why('a'), 'same');
  const r = m.travel('b'); assert.deepEqual(r, { ok: true, path: ['a', 'b'], first: true });
  assert.equal(m.travel('a').first, false); assert.equal(m.current, 'a');
});
test('seam link blocks until flag; unlock then path through it', () => {
  const m = createWorldMap(W()); m.unlock('c'); assert.equal(m.why('c'), 'unreachable');
  m.setFlag('seam_mended'); assert.deepEqual(m.path('c'), ['a', 'b', 'c']);
});
test('auto unlock needs flags and visited; events fire', () => {
  const m = createWorldMap(W()), ev = []; m.on((e) => ev.push(e.type + ':' + (e.node ?? e.flag ?? e.to)));
  m.unlock('c'); m.setFlag('seam_mended'); m.setFlag('gap_open'); assert.equal(m.isUnlocked('d'), false);
  m.travel('c'); assert.ok(m.isUnlocked('d')); assert.ok(ev.includes('unlock:d'));
  assert.equal(m.travel('d').ok, true);
});
test('serialize/restore round-trips', () => {
  const m = createWorldMap(W()); m.unlock('c'); m.setFlag('seam_mended'); m.travel('c');
  const s = JSON.parse(JSON.stringify(m.serialize())), r = createWorldMap(W(), s);
  assert.deepEqual(r.serialize(), s); assert.equal(r.current, 'c'); assert.ok(r.hasVisited('c'));
});
