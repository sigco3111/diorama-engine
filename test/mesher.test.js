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
