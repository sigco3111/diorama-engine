import * as THREE from 'three';
import { buildGeometry } from './mesher.js';

/**
 * Split a voxel grid into chunk meshes. Culling and AO read the whole grid, so chunk borders have no seams.
 * Returns { group, chunks:[{key, mesh}], rebuild(cx,cy,cz) } so edits can remesh a single chunk.
 */
export function buildChunked(grid, { chunk = 16, vs = 0.25, origin = [0, 0, 0], material, ao = 0.85 } = {}) {
  const group = new THREE.Group();
  const chunks = new Map();
  const mat = material ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  const nx = Math.ceil(grid.X / chunk), ny = Math.ceil(grid.Y / chunk), nz = Math.ceil(grid.Z / chunk);
  function build(cx, cy, cz) {
    const key = `${cx},${cy},${cz}`;
    const old = chunks.get(key);
    if (old) { group.remove(old); old.geometry.dispose(); chunks.delete(key); }
    const range = [cx * chunk, Math.min(grid.X, (cx + 1) * chunk), cy * chunk, Math.min(grid.Y, (cy + 1) * chunk), cz * chunk, Math.min(grid.Z, (cz + 1) * chunk)];
    const geo = buildGeometry(grid, { vs, origin, ao, range });
    if (!geo.getAttribute('position').count) { geo.dispose(); return null; }
    const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh); chunks.set(key, mesh); return mesh;
  }
  for (let cz = 0; cz < nz; cz++) for (let cy = 0; cy < ny; cy++) for (let cx = 0; cx < nx; cx++) build(cx, cy, cz);
  return { group, chunks, rebuild: build, count: () => chunks.size };
}
