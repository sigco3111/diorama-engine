import test from 'node:test';
import assert from 'node:assert/strict';
import { createGrid, setVox, buildGeometry } from '../src/render/voxel/mesher.js';
import { validateManifest } from '../src/render/sprite/manifest.js';
test('single voxel has 6 faces; two adjacent share a hidden face', () => {
  const g = createGrid(4, 4, 4); setVox(g, 1, 1, 1, 0xff0000);
  assert.equal(buildGeometry(g).getIndex().count / 6, 6);
  setVox(g, 2, 1, 1, 0x00ff00);
  assert.equal(buildGeometry(g).getIndex().count / 6, 10);
});
test('range option meshes only that region but culls across the border', () => {
  const g = createGrid(8, 2, 2); for (let x = 0; x < 8; x++) setVox(g, x, 0, 0, 0xffffff);
  const a = buildGeometry(g, { range: [0, 4, 0, 2, 0, 2] }).getIndex().count / 6;
  const b = buildGeometry(g, { range: [4, 8, 0, 2, 0, 2] }).getIndex().count / 6;
  assert.equal(a + b, buildGeometry(g).getIndex().count / 6);
});
test('sprite manifest validation', () => {
  const ok = { id: 'x', cw: 10, ch: 10, ax: 5, ay: 10, anims: { idle: { row: 0, n: 2, fps: 8 } }, source: { pack: 'p', license: 'CC0' } };
  assert.deepEqual(validateManifest(ok), []);
  assert.ok(validateManifest({ ...ok, source: undefined }).length > 0);
});
import { createGrid as cg, setVox as sv } from '../src/render/voxel/mesher.js';
import { createWalker } from '../src/gameplay/walker.js';
test('walker: climbs 1 voxel, blocked by 4-high wall, stops at island edge', () => {
  const g = cg(16, 16, 16);
  for (let x = 0; x < 8; x++) for (let z = 0; z < 8; z++) sv(g, x, 0, z, 0x00ff00);      // ground top at y=0 -> feet y=1
  sv(g, 4, 1, 4, 0x888888);                                                              // 1-high step
  for (let y = 1; y <= 4; y++) sv(g, 6, y, 6, 0x888888);                                 // tall pillar
  const w = createWalker(g, { vs: 1, radius: 0 });
  let p = { x: 3.5, y: 1, z: 4.5 };
  p = w.move(p, 1, 0); assert.equal(p.y, 2);                                              // stepped up onto the 1-high block
  let q = { x: 5.5, y: 1, z: 6.5 }; q = w.move(q, 1, 0); assert.equal(q.moved, false);   // pillar blocks
  let e = { x: 7.5, y: 1, z: 1.5 }; e = w.move(e, 1, 0); assert.equal(e.moved, false);   // edge
});
test('findPath: goes around a wall, climbs a step, ends at nearest column when goal is blocked', () => {
  const g = cg(16, 16, 16);
  for (let x = 0; x < 12; x++) for (let z = 0; z < 12; z++) sv(g, x, 0, z, 0x00ff00);
  for (let z = 0; z < 9; z++) for (let y = 1; y <= 4; y++) sv(g, 6, y, z, 0x888888); // wall with a gap at z=9..11
  const w = createWalker(g, { vs: 1, radius: 0 });
  const path = w.findPath({ x: 2.5, y: 1, z: 2.5 }, { x: 9.5, y: 1, z: 2.5 });
  const last = path[path.length - 1];
  assert.ok(path.length > 7 && Math.floor(last.x) === 9 && Math.floor(last.z) === 2);
  assert.ok(path.some((p) => p.z >= 9), 'must detour through the gap');
  const blocked = w.findPath({ x: 2.5, y: 1, z: 2.5 }, { x: 6.5, y: 1, z: 3.5 }); // goal inside the wall
  assert.ok(blocked.length > 0 && Math.abs(blocked[blocked.length - 1].x - 6.5) <= 1.5);
});
import { createDialogue, checkDialogue } from '../src/gameplay/dialogue.js';
test('dialogue: linear, choices, validation', () => {
  const d = { nodes: [{ id: 'a', text: {}, next: 'b' }, { id: 'b', text: {}, choices: [{ text: {}, next: 'c' }, { text: {}, next: 'a' }] }, { id: 'c', text: {} }] };
  assert.deepEqual(checkDialogue(d), []);
  const r = createDialogue(d); assert.equal(r.node.id, 'a'); r.advance(); assert.equal(r.node.id, 'b');
  assert.equal(r.advance().id, 'b'); r.advance(1); assert.equal(r.node.id, 'a'); r.advance(); r.advance(0); assert.equal(r.node.id, 'c'); assert.equal(r.advance(), null);
  assert.ok(checkDialogue({ nodes: [{ id: 'x', text: {}, next: 'zz' }] }).length);
});
