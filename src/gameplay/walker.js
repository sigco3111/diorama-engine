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
  /**
   * A* over voxel columns (8-neighbour, diagonals need both side columns walkable).
   * Returns world waypoints (column centres, feet height) from `from` to `to`; when `to` is unreachable (tree, wall, edge)
   * the path ends at the explored column closest to it. Returns [] when already there or start is invalid.
   */
  function findPath(from, to, { maxNodes = 8000 } = {}) {
    const sx = toV(from.x, origin[0]), sz = toV(from.z, origin[2]), sy = toV(from.y, origin[1]);
    const gx = Math.max(0, Math.min(grid.X - 1, toV(to.x, origin[0]))), gz = Math.max(0, Math.min(grid.Z - 1, toV(to.z, origin[2])));
    const key = (x, z) => x + z * grid.X;
    const h = (x, z) => { const dx = Math.abs(x - gx), dz = Math.abs(z - gz); return Math.max(dx, dz) + 0.41 * Math.min(dx, dz); };
    const open = [{ x: sx, z: sz, y: sy, g: 0, f: h(sx, sz), prev: null }], best = new Map(); best.set(key(sx, sz), open[0]);
    const closed = new Set(); let closest = open[0], n = 0;
    while (open.length && n++ < maxNodes) {
      let bi = 0; for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
      const c = open.splice(bi, 1)[0]; const ck = key(c.x, c.z); if (closed.has(ck)) continue; closed.add(ck);
      if (h(c.x, c.z) < h(closest.x, closest.z)) closest = c;
      if (c.x === gx && c.z === gz) { closest = c; break; }
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        if (!dx && !dz) continue; const nx = c.x + dx, nz = c.z + dz;
        if (closed.has(key(nx, nz))) continue;
        const ny = footY(nx, nz, c.y); if (ny === null || Math.abs(ny - c.y) > stepVox + 1) continue;
        if (dx && dz) { const a = footY(c.x + dx, c.z, c.y), b = footY(c.x, c.z + dz, c.y); if (a === null || b === null) continue; }
        const g = c.g + (dx && dz ? 1.41 : 1) + Math.abs(ny - c.y) * 0.3, old = best.get(key(nx, nz));
        if (old && old.g <= g) continue;
        const node = { x: nx, z: nz, y: ny, g, f: g + h(nx, nz), prev: c }; best.set(key(nx, nz), node); open.push(node);
      }
    }
    const pts = []; for (let c = closest; c && c.prev; c = c.prev) pts.push({ x: origin[0] + (c.x + 0.5) * vs, y: origin[1] + c.y * vs, z: origin[2] + (c.z + 0.5) * vs });
    return pts.reverse();
  }
  return { groundY, move, footY, findPath };
}
