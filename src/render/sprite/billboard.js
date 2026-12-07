// Sprite sheet actor drawn as a yaw-only billboard in the 3D scene.
// Approach ported from sigco3111/od-defense js/battle3d.js (makeUnitObj / sync): plane per unit, nearest filter,
// alphaTest, foot anchor at origin, depth material for shadows, slight emissive so sprites stay readable.
import * as THREE from 'three';

const texCache = new WeakMap();
function sheetTexture(img) {
  let t = texCache.get(img);
  if (!t) {
    t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
    texCache.set(img, t);
  }
  return t;
}

/**
 * @param manifest sprite manifest v1
 * @param img      loaded HTMLImageElement for the sheet
 * @param opts     { bodyWorldH: world height of the body (manifest.bodyH px) , facing: 1 (right) | -1 (left) }
 */
export function createSpriteActor(manifest, img, opts = {}) {
  const m = manifest, base = sheetTexture(img);
  const tex = base.clone(); tex.needsUpdate = true;
  tex.repeat.set(m.cw / img.width, m.ch / img.height);
  const bodyWorldH = opts.bodyWorldH ?? 1.3;
  const h = bodyWorldH * m.ch / (m.bodyH ?? m.ch), w = h * m.cw / m.ch;
  const geo = new THREE.PlaneGeometry(w, h);
  geo.translate(w * (0.5 - m.ax / m.cw), h * (m.ay / m.ch - 0.5), 0);
  const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: opts.emissive ?? 0.22 });
  const body = new THREE.Mesh(geo, mat);
  body.castShadow = true;
  body.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5 });
  // Occlusion silhouette: same quad drawn only where something is in front of it (GreaterDepth), translucent, so actors stay readable behind trees/terrain.
  const ghostMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: opts.ghostOpacity ?? 0.6, alphaTest: 0.5, side: THREE.DoubleSide, depthFunc: THREE.GreaterDepth, depthWrite: false, fog: false, color: 0xbfd8ff });
  const ghost = new THREE.Mesh(geo, ghostMat); ghost.renderOrder = 10; ghost.visible = opts.ghost !== false;
  const root = new THREE.Group(); root.add(body); body.add(ghost);
  const st = { anim: 'idle', t: 0, facing: opts.facing ?? 1, once: false, done: false, worldDir: null };
  const native = m.flip?.native === 'left' ? -1 : 1;
  function frameOf(a, t) { return a.loop === false ? Math.min(Math.floor(t * a.fps), a.n - 1) : Math.floor(t * a.fps) % a.n; }
  function apply() {
    const a = m.anims[st.anim] ?? m.anims.idle;
    const f = frameOf(a, st.t);
    tex.offset.set(f * m.cw / img.width, 1 - (a.row + 1) * m.ch / img.height);
    body.scale.x = st.facing * native;
  }
  apply();
  return {
    root, body, ghost, state: st,
    setAnim(name, { restart = false } = {}) { if (st.anim !== name || restart) { st.anim = name; st.t = 0; st.done = false; } },
    setFacing(f) { st.facing = f < 0 ? -1 : 1; st.worldDir = null; },
    /** Face a world-space direction (dx,dz). Screen-side (left/right) is re-derived every frame from the camera, so rotation never makes an actor moonwalk. */
    setFacingWorld(dx, dz) { const l = Math.hypot(dx, dz); if (l > 1e-6) st.worldDir = [dx / l, dz / l]; }, // normalised: the side dead zone must not depend on how far the target is
    /** camera: yaw-only billboard toward the camera position */
    update(dt, camera) {
      st.t += dt;
      const a = m.anims[st.anim] ?? m.anims.idle;
      if (a.loop === false && st.t * a.fps >= a.n) st.done = true;
      if (camera) {
        const ry = Math.atan2(camera.position.x - root.position.x, camera.position.z - root.position.z);
        body.rotation.y = ry;
        if (st.worldDir) {
          const side = st.worldDir[0] * Math.cos(ry) - st.worldDir[1] * Math.sin(ry); // dot(dir, billboard +x)
          if (Math.abs(side) > 0.2) st.facing = side > 0 ? 1 : -1; // dead zone: facing straight toward/away keeps last side
        }
      }
      apply();
    },
    dispose() { ghostMat.dispose(); geo.dispose(); mat.dispose(); tex.dispose(); body.customDepthMaterial.dispose(); },
  };
}
