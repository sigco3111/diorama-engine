// Sprite manifest v1 (superset of od-defense assets/units.json).
// mode "side": one sheet, rows = animations, columns = frames. Facing is left/right only.
import { validate } from '../../core/schema.js';
export const MANIFEST_SCHEMA = {
  type: 'object', required: ['id', 'cw', 'ch', 'ax', 'ay', 'anims', 'source'],
  properties: {
    id: { type: 'string', pattern: '^[a-z][a-z0-9_-]*$' },
    cw: { type: 'integer', minimum: 1 }, ch: { type: 'integer', minimum: 1 },
    ax: { type: 'number' }, ay: { type: 'number' },
    bodyH: { type: 'number', minimum: 1 },
    anims: { type: 'object', required: ['idle'] },
    flip: { type: 'object' },
    source: { type: 'object', required: ['pack', 'license'] },
  },
};
export function validateManifest(m) {
  const errs = validate(MANIFEST_SCHEMA, m);
  for (const [k, a] of Object.entries(m.anims || {})) {
    if (!(a.n >= 1) || !(a.row >= 0)) errs.push(`anims.${k}: bad row/n`);
  }
  return errs;
}
