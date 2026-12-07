export const ENGINE_VERSION = '0.0.2';
export const SCHEMA_VERSION = 0;
export { validate } from './core/schema.js';
export { createStage } from './render/stage.js';
export { createGrid, setVox, getVox, buildGeometry, pack, gi } from './render/voxel/mesher.js';
export { buildChunked } from './render/voxel/chunks.js';
export { createOccluderMaterial } from './render/voxel/occlusion.js';
export { createSpriteActor } from './render/sprite/billboard.js';
export { validateManifest, MANIFEST_SCHEMA } from './render/sprite/manifest.js';
