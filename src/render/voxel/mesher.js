// Voxel grid -> face-culled mesh with per-vertex AO.
// Ported from sigco3111/od-lore-diorama src/mesher.js (MIT). Changes: `range` option for chunked meshing.
import * as THREE from 'three';

// 복셀 그리드(Uint32Array, 0 = 빈칸, bit24 | 0xRRGGBB = 색) -> 면 컬링 + 정점 AO 메시
export const FILLED = 0x1000000;
// paint: 이후 setVox가 기록하는 표면 속성(레이어/흔들림). bit25-28 layer+1, bit29 sway
export const paint = { layer: -1, sway: 0 };
export const pack = (hex) => (hex & 0xffffff) | FILLED | ((paint.layer + 1) << 25) | (paint.sway ? (1 << 29) : 0);

const colCache = new Map();
function lin(hex) {
  let c = colCache.get(hex);
  if (!c) { const t = new THREE.Color().setHex(hex); c = [t.r, t.g, t.b]; colCache.set(hex, c); }
  return c;
}

export function createGrid(X, Y, Z) {
  return { X, Y, Z, d: new Uint32Array(X * Y * Z) };
}
export const gi = (g, x, y, z) => x + g.X * (y + g.Y * z);
export function setVox(g, x, y, z, hex, overwrite = false) {
  if (x < 0 || y < 0 || z < 0 || x >= g.X || y >= g.Y || z >= g.Z) return false;
  const i = gi(g, x, y, z);
  if (g.d[i] && !overwrite) return false;
  g.d[i] = pack(hex);
  return true;
}
export function getVox(g, x, y, z) {
  if (x < 0 || y < 0 || z < 0 || x >= g.X || y >= g.Y || z >= g.Z) return 0;
  return g.d[gi(g, x, y, z)];
}

const AO_CURVE = [0.5, 0.68, 0.85, 1.0];

/**
 * opts: vs (복셀 한 변 길이), origin [x,y,z] (월드 오프셋, 복셀 단위 아님), gain (색 배율, 발광용), ao (0~1)
 */
export function buildGeometry(g, opts = {}) {
  const vs = opts.vs ?? 0.25, gain = opts.gain ?? 1, aoK = opts.ao ?? 1;
  const ox = opts.origin?.[0] ?? 0, oy = opts.origin?.[1] ?? 0, oz = opts.origin?.[2] ?? 0;
  const pos = [], nor = [], col = [], idx = [], uvs = [], surf = [];
  const emis = opts.emis ?? 0, rough = opts.rough ?? 0.92;
  const dims = [g.X, g.Y, g.Z];
  const p = [0, 0, 0], n = [0, 0, 0], q = [0, 0, 0];
  const solid = (x, y, z) => getVox(g, x, y, z) !== 0;
  const [rx0, rx1, ry0, ry1, rz0, rz1] = opts.range ?? [0, g.X, 0, g.Y, 0, g.Z];
  for (let z = rz0; z < rz1; z++) for (let y = ry0; y < ry1; y++) for (let x = rx0; x < rx1; x++) {
    const v = g.d[gi(g, x, y, z)];
    if (!v) continue;
    const base = lin(v & 0xffffff);
    const layer = ((v >>> 25) & 15) - 1, lyr = layer < 0 ? 8 : layer, sway = (v >>> 29) & 1;
    for (let d = 0; d < 3; d++) {
      for (let s = -1; s <= 1; s += 2) {
        const nx = x + (d === 0 ? s : 0), ny = y + (d === 1 ? s : 0), nz = z + (d === 2 ? s : 0);
        if (solid(nx, ny, nz)) continue;
        const u = (d + 1) % 3, w = (d + 2) % 3;
        const c = [x, y, z];
        const order = s > 0 ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, 1], [1, 1], [1, 0], [0, 0]];
        const start = pos.length / 3;
        const aos = [];
        for (const [a, b] of order) {
          p[d] = c[d] + (s > 0 ? 1 : 0); p[u] = c[u] + a; p[w] = c[w] + b;
          // AO: 면이 놓인 층(이웃 층)의 인접 3칸
          q[d] = c[d] + s;
          const su = a ? 1 : -1, sw = b ? 1 : -1;
          q[u] = c[u] + su; q[w] = c[w];
          const s1 = solid(q[0], q[1], q[2]) ? 1 : 0;
          q[u] = c[u]; q[w] = c[w] + sw;
          const s2 = solid(q[0], q[1], q[2]) ? 1 : 0;
          q[u] = c[u] + su; q[w] = c[w] + sw;
          const cn = solid(q[0], q[1], q[2]) ? 1 : 0;
          const ao = s1 && s2 ? 0 : 3 - (s1 + s2 + cn);
          aos.push(ao);
          const k = (1 - aoK) + aoK * AO_CURVE[ao];
          pos.push(ox + p[0] * vs, oy + p[1] * vs, oz + p[2] * vs);
          n[0] = n[1] = n[2] = 0; n[d] = s; nor.push(n[0], n[1], n[2]);
          col.push(base[0] * k * gain, base[1] * k * gain, base[2] * k * gain);
          // 면 평면 UV (4복셀 = 텍스처 1회 반복) + 복셀별 오프셋으로 반복감 제거
          const ho = ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) >>> 0, jx = (ho & 15) / 16, jy = ((ho >>> 4) & 15) / 16;
          const pu = (d === 1 ? p[0] : (d === 0 ? p[2] : p[0])), pv = (d === 1 ? p[2] : p[1]);
          uvs.push(pu * 0.25 + jx, pv * 0.25 + jy);
          surf.push(lyr, rough, sway ? 0.5 : 0, emis);
        }
        if (aos[0] + aos[2] >= aos[1] + aos[3]) idx.push(start, start + 1, start + 2, start, start + 2, start + 3);
        else idx.push(start + 1, start + 2, start + 3, start + 1, start + 3, start);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aSurf', new THREE.Float32BufferAttribute(surf, 4));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}
