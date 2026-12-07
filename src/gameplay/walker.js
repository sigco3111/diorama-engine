import { getVox } from '../render/voxel/mesher.js';

/**
 * Voxel-grid walking: ground following, step limit, headroom and edge blocking.
 * World coords are the mesh coords: voxel (x,y,z) occupies [origin + v*vs, origin + (v+1)*vs).
 * opts: vs, origin [x,y,z], stepVox (max climb), dropVox (max snap-down), headVox (clear voxels needed above feet), radius (world)
 */
export function createWalker(grid, { vs = 0.25, origin = [0, 0, 0], stepVox = 2, dropVox = 6, headVox = 4, radius = 0.18 } = {}) {
  const toV = (w, o) => Math.floor((w - o) / vs);
  const solid = (x, y, z) => getVox(grid, x, y, z) !== 0;
  /** Feet voxel y for a column given the previous feet y, or null when blocked. */
  function footY(vx, vz, fromY) {
    if (vx < 0 || vz < 0 || vx >= grid.X || vz >= grid.Z) return null;
    let y = fromY;
    if (solid(vx, y, vz)) { // climb
      let up = 0; while (solid(vx, y, vz) && up <= stepVox) { y++; up++; }
      if (solid(vx, y, vz)) return null;
    } else { // snap down
      let d = 0; while (!solid(vx, y - 1, vz) && d < dropVox) { y--; d++; }
      if (!solid(vx, y - 1, vz)) return null; // no ground: island edge
    }
    for (let h = 0; h < headVox; h++) if (solid(vx, y + h, vz)) return null;
    return y;
  }
  /** Ground feet world-y at a point, from a hint feet y (world). */
  function groundY(wx, wz, hintWorldY) {
    const fy = footY(toV(wx, origin[0]), toV(wz, origin[2]), toV(hintWorldY, origin[1]));
    return fy === null ? null : origin[1] + fy * vs;
  }
  /** Attempt to move; slides along axes. Returns new {x,y,z,moved}. */
  function move(pos, dx, dz) {
    let { x, y, z } = pos;
    const probe = (nx, nz) => {
      const fy0 = toV(y, origin[1]);
      let fy = fy0;
      for (const [ox, oz] of [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]]) {
        const r = footY(toV(nx + ox, origin[0]), toV(nz + oz, origin[2]), fy0);
        if (r === null) return null; fy = Math.max(fy, r === fy0 ? fy : r);
        if (ox === 0 && oz === 0) fy = r;
      }
      return fy;
    };
    let moved = false;
    let fy = probe(x + dx, z + dz);
    if (fy !== null) { x += dx; z += dz; y = origin[1] + fy * vs; moved = true; }
    else {
      fy = dx ? probe(x + dx, z) : null; if (fy !== null) { x += dx; y = origin[1] + fy * vs; moved = true; }
      else { fy = dz ? probe(x, z + dz) : null; if (fy !== null) { z += dz; y = origin[1] + fy * vs; moved = true; } }
    }
    return { x, y, z, moved };
  }
  return { groundY, move, footY };
}
