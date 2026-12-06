// Stage 0 placeholder: a minimal three.js stage so games can mount something.
// The real renderer (Soup, litMaterial, post chain) is ported in stage 1.
import * as THREE from 'three';
export function createStage(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: false });
  r.setPixelRatio(1);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x14161c);
  const cam = new THREE.OrthographicCamera(-8, 8, 5, -5, 0.1, 100); cam.position.set(10, 10, 10); cam.lookAt(0, 0, 0);
  scene.add(new THREE.HemisphereLight(0xfff0d0, 0x202030, 1.4));
  const sun = new THREE.DirectionalLight(0xffe0b0, 2); sun.position.set(5, 10, 3); scene.add(sun);
  const island = new THREE.Group();
  const mat = (c) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 1 });
  for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) {
    if (x * x + z * z > 10) continue;
    const h = 1 + ((x * 7 + z * 13) & 1);
    const b = new THREE.Mesh(new THREE.BoxGeometry(1, h, 1), mat((x + z) & 1 ? 0x6a8f4a : 0x5d8042));
    b.position.set(x, h / 2, z); island.add(b);
  }
  scene.add(island);
  function resize() { const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight; r.setSize(w, h, false); const a = w / h; cam.left = -5 * a; cam.right = 5 * a; cam.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize();
  let t = 0; let frames = 0;
  const stage = { scene, cam, renderer: r, frames: () => frames };
  r.setAnimationLoop(() => { t += 0.01; island.rotation.y = t; r.render(scene, cam); frames++; });
  return stage;
}
