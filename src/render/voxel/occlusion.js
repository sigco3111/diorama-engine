// Dither-fade of terrain/trees that sit between the camera and an actor.
// Approach taken from sigco3111/od-lore-diorama src/cw/gfx.js (uOcc/uOccN shader block, MIT):
// actor positions go to view space; fragments in front of an actor and within an ellipse around it are
// discarded with a Bayer-like dither, down to 28% density, so the actor shows through without sorting.
import * as THREE from 'three';

export function createOccluderMaterial({ max = 16, ellipse = [0.5, 0.62], minAlpha = 0.28, front = 0.3 } = {}) {
  const uOcc = { value: Array.from({ length: max }, () => new THREE.Vector3()) }, uOccN = { value: 0 };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uOcc = uOcc; sh.uniforms.uOccN = uOccN;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uOcc[${max}]; uniform int uOccN;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 vp = -vViewPosition; float oa = 1.0;
  for (int i = 0; i < ${max}; i++) { if (i >= uOccN) break;
    vec3 U = uOcc[i]; vec2 q = (vp.xy - U.xy) / vec2(${ellipse[0].toFixed(3)}, ${ellipse[1].toFixed(3)});
    if (vp.z > U.z + ${front.toFixed(3)}) oa = min(oa, mix(${minAlpha.toFixed(3)}, 1.0, smoothstep(0.55, 1.0, length(q)))); }
  if (oa < 0.999) { vec2 fc = floor(gl_FragCoord.xy); float bay = fract(dot(fc, vec2(0.06711056, 0.00583715))); bay = fract(52.9829189 * bay); if (bay > oa) discard; }
}`);
  };
  const v = new THREE.Vector3();
  return {
    material: mat,
    /** call once per frame after the camera moved. points: world-space Vector3s (e.g. actor chest height). */
    update(camera, points) {
      camera.updateMatrixWorld(); let n = 0;
      for (const p of points) { if (n >= max) break; uOcc.value[n++].copy(p).applyMatrix4(camera.matrixWorldInverse); }
      uOccN.value = n;
    },
  };
}
