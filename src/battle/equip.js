// Equipment helpers: stat bonuses and one-tap optimisation. Pure logic, no rendering.
export const SLOTS = ['weapon', 'armor', 'charm', 'shard1', 'shard2'];
/** 'shard1' and 'shard2' are two slots of type 'shard'. */
export const slotType = (slot) => slot.replace(/\d+$/, '');
export const GOALS = {
  balanced: { atk: 1, mag: 1, def: 1, mdef: 1, hp: 0.15, mp: 0.15, spd: 0.8 },
  attack: { atk: 2, mag: 2, def: 0.3, mdef: 0.3, hp: 0.1, mp: 0.1, spd: 1 },
  defense: { atk: 0.3, mag: 0.3, def: 2, mdef: 2, hp: 0.4, mp: 0.1, spd: 0.3 },
};
/** Sum the bonuses of an equipped set { slot: gearId } using gear table { id: { slot, bonus:{stat:n} } }. */
export function gearBonus(equipped = {}, gear = {}) {
  const out = {};
  for (const id of Object.values(equipped)) { const g = id && gear[id]; if (g) for (const [k, v] of Object.entries(g.bonus ?? {})) out[k] = (out[k] ?? 0) + v; }
  return out;
}
/** How good a piece is for a unit under a goal. Casters (mag > atk) weigh magic more, fighters weigh attack more. */
export function scoreGear(g, unit = {}, goal = 'balanced') {
  const w = typeof goal === 'string' ? GOALS[goal] ?? GOALS.balanced : goal;
  const caster = (unit.mag ?? 0) > (unit.atk ?? 0);
  let s = 0;
  if (g.summon) s += 3;
  for (const sk of g.grants ?? []) if (!(unit.skills ?? []).includes(sk)) s += 2; // a shard is worth something only if it teaches a new skill
  for (const [k, v] of Object.entries(g.bonus ?? {})) { let m = w[k] ?? 0; if (k === 'atk' && caster) m *= 0.3; if (k === 'mag' && !caster) m *= 0.3; s += v * m; }
  return s;
}
/**
 * Pick the best owned gear for each unit and slot. Each owned copy is used once.
 * units: [{id, atk, mag, ...}], owned: { gearId: count }, gear: table. Returns { unitId: {slot: gearId|null} }.
 * Units are served in the given order, so put the main character first.
 */
export function optimize(units, owned, gear, { goal = 'balanced', locked = {} } = {}) {
  const left = { ...owned };
  for (const eq of Object.values(locked)) for (const id of Object.values(eq ?? {})) if (id && left[id] > 0) left[id]--;
  const res = {};
  for (const u of units) res[u.id] = locked[u.id] ? { ...locked[u.id] } : Object.fromEntries(SLOTS.map((s) => [s, null]));
  // Global greedy: best (unit, gear) score first, so a piece goes to whoever benefits most, not whoever is first in line.
  const pairs = [];
  for (const u of units) { if (locked[u.id]) continue; for (const [id, g] of Object.entries(gear)) if ((left[id] ?? 0) > 0) { const sc = scoreGear(g, u, goal); if (sc > 0) pairs.push({ u: u.id, id, slot: g.slot, sc }); } }
  pairs.sort((a, b) => b.sc - a.sc);
  for (const p of pairs) {
    if (left[p.id] <= 0) continue;
    const key = SLOTS.find((k) => slotType(k) === p.slot && !res[p.u][k]); if (!key) continue;
    if ((gear[p.id].grants ?? []).length && Object.values(res[p.u]).some((x) => x && (gear[x].grants ?? []).some((g) => (gear[p.id].grants ?? []).includes(g)))) continue; // no duplicate skill
    res[p.u][key] = p.id; left[p.id]--;
  }
  return res;
}
/** Apply bonuses to a stats object, returning a new one. */
export function withGear(stats, equipped, gear) { const b = gearBonus(equipped, gear), o = { ...stats }; for (const [k, v] of Object.entries(b)) o[k] = (o[k] ?? 0) + v; return o; }
/** Skill ids granted by equipped gear (e.g. shards), without those the unit already has. */
export function grantedSkills(equipped = {}, gear = {}, have = []) {
  const out = [];
  for (const id of Object.values(equipped)) for (const sk of (id && gear[id]?.grants) || []) if (!have.includes(sk) && !out.includes(sk)) out.push(sk);
  return out;
}
