// Minimal JSON-Schema subset validator (type, required, properties, items, enum, minimum, maximum, pattern).
// Enough for data validation in the engine, tools and CI without extra dependencies.
export function validate(schema, value, path = '$') {
  const errs = [];
  const t = schema.type;
  const kind = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
  if (t) {
    const ok = t === 'integer' ? Number.isInteger(value) : t === kind;
    if (!ok) return [`${path}: expected ${t}, got ${kind}`];
  }
  if (schema.enum && !schema.enum.includes(value)) errs.push(`${path}: not in enum`);
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errs.push(`${path}: < ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errs.push(`${path}: > ${schema.maximum}`);
  }
  if (typeof value === 'string' && schema.pattern && !new RegExp(schema.pattern).test(value)) errs.push(`${path}: pattern mismatch`);
  if (kind === 'object') {
    for (const k of schema.required || []) if (!(k in value)) errs.push(`${path}.${k}: required`);
    for (const [k, s] of Object.entries(schema.properties || {})) if (k in value) errs.push(...validate(s, value[k], `${path}.${k}`));
  }
  if (kind === 'array' && schema.items) value.forEach((v, i) => errs.push(...validate(schema.items, v, `${path}[${i}]`)));
  return errs;
}
