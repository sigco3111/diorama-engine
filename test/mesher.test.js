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
