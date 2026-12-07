// Battle delegation ("auto battle"): a pure policy engine for the ATB core in atb.js.
// decideAction(battle, unit, policy, ctx) -> action | null   (null = leave this unit to the player)
// runAuto(createBattleArgs, policy) -> stats           (headless simulation, for tuning and tests)
// Game-agnostic: it only reads units, skills and items in the shapes atb.js already uses.

export const DEFAULT_POLICY = Object.freeze({
  mp: 'normal',          // 'conserve' | 'normal' | 'free'     how freely MP is spent on skills
  items: 'emergency',    // 'never' | 'emergency' | 'free'     when consumables may be used
  healBelow: 0.4,        // heal an ally under this HP fraction
  target: 'weakest',     // 'weakest' | 'weakness' | 'strongest' | 'random'
  limit: 'ready',        // 'ready' | 'smart' | 'emergency' | 'never'
  flee: 'never',         // 'never' | 'losing'
  fleeBelow: 0.25,       // 'losing': flee when party average HP fraction is under this and foes are not nearly beaten
  buffs: true,           // use status skills (slow etc.) once per target
  overrides: {},         // { [unitId]: Partial<policy> | { manual: true } }
});

export const PRESETS = Object.freeze({
  balanced: {},
  frugal: { mp: 'conserve', items: 'never', limit: 'smart', healBelow: 0.3 },
  allout: { mp: 'free', items: 'free', limit: 'ready', healBelow: 0.5, target: 'weakness' },
  safe: { mp: 'normal', items: 'free', healBelow: 0.6, flee: 'losing', limit: 'emergency' },
});

export function mergePolicy(...ps) {
  const out = { ...DEFAULT_POLICY, overrides: {} };
  for (const p of ps) { if (!p) continue; const { overrides, ...rest } = p; Object.assign(out, rest); if (overrides) for (const [k, v] of Object.entries(overrides)) out.overrides[k] = { ...(out.overrides[k] ?? {}), ...v }; }
  return out;
}

const frac = (u) => u.hp / u.maxHp;
const living = (b, side) => b.units.filter((u) => u.side === side && u.alive);
const MP_RESERVE = { conserve: 0.5, normal: 0.2, free: 0 };

function pickFoe(b, unit, pol, sk) {
  const foes = living(b, unit.side === 'ally' ? 'foe' : 'ally'); if (!foes.length) return null;
  if (pol.target === 'strongest') return foes.slice().sort((a, c) => c.hp - a.hp)[0];
  if (pol.target === 'random') return foes[Math.floor(Math.random() * foes.length)];
  if (pol.target === 'weakness' && sk?.elem) { const w = foes.filter((f) => f.elem?.weak?.includes(sk.elem)); if (w.length) return w.sort((a, c) => a.hp - c.hp)[0]; }
  return foes.slice().sort((a, c) => a.hp - c.hp)[0];
}

/** expected damage score of a skill (higher is better), per target count */
function score(sk, nFoes, unit) {
  const stat = sk.kind === 'phys' ? unit.stats.atk : (unit.stats.mag ?? unit.stats.atk);
  return stat * sk.power * (sk.target === 'all' ? Math.max(1, nFoes) : 1);
}

export function decideAction(b, unit, policy, { skills = {}, items = {} } = {}) {
  const pol = mergePolicy(policy, policy?.overrides?.[unit.id]);
  if (policy?.overrides?.[unit.id]?.manual) return null;
  const allies = living(b, unit.side), foes = living(b, unit.side === 'ally' ? 'foe' : 'ally');
  if (!foes.length) return { type: 'defend' };
  const avg = allies.reduce((s, u) => s + frac(u), 0) / Math.max(1, allies.length);
  const foeHp = foes.reduce((s, u) => s + u.hp, 0), foeMax = foes.reduce((s, u) => s + u.maxHp, 0);
  const itemOk = pol.items !== 'never';

  // 0. flee when losing
  if (pol.flee === 'losing' && avg < pol.fleeBelow && foeHp / foeMax > 0.3) return { type: 'flee' };

  // 1. revive a fallen ally with an item (any mode except never)
  if (itemOk) { const dead = b.units.find((u) => u.side === unit.side && !u.alive); const rv = Object.entries(items).find(([, it]) => it.revive && (it.count ?? 1) > 0); if (dead && rv && (pol.items === 'free' || allies.length <= 1 || avg < 0.6)) return { type: 'item', item: rv[0], target: dead.id }; }

  // 2. heal the most hurt ally
  const hurt = allies.slice().sort((a, c) => frac(a) - frac(c))[0];
  if (hurt && frac(hurt) < pol.healBelow) {
    const heals = (unit.skills ?? []).map((id) => skills[id]).filter((s) => s?.kind === 'heal' && (s.mp ?? 0) <= unit.mp);
    if (heals.length) return { type: 'skill', skill: heals.sort((a, c) => c.power - a.power)[0].id, target: hurt.id };
    const hi = Object.entries(items).filter(([, it]) => it.hp && (it.count ?? 1) > 0).sort((a, c) => c[1].hp - a[1].hp);
    if (itemOk && hi.length && (pol.items === 'free' || frac(hurt) < pol.healBelow * 0.6)) return { type: 'item', item: hi[hi.length - 1][0], target: hurt.id };
  }
  // 2b. restore MP with items (free mode only)
  if (pol.items === 'free') { const low = allies.find((u) => u.maxMp > 0 && u.mp / u.maxMp < 0.2); const mi = Object.entries(items).find(([, it]) => it.mp && (it.count ?? 1) > 0); if (low && mi) return { type: 'item', item: mi[0], target: low.id }; }

  // 3. limit break
  if (unit.limit >= 100 && pol.limit !== 'never') {
    const danger = avg < 0.4, many = foes.length >= 3 || foeHp > unit.stats.atk * 8;
    if (pol.limit === 'ready' || (pol.limit === 'emergency' && danger) || (pol.limit === 'smart' && (danger || many))) return { type: 'limit' };
  }

  // 4. damage skills: affordable after keeping the MP reserve; conserve mode saves MP when the fight is nearly over
  const reserve = (MP_RESERVE[pol.mp] ?? 0.2) * unit.maxMp;
  const cands = (unit.skills ?? []).map((id) => skills[id]).filter((s) => s && (s.kind === 'phys' || s.kind === 'magic') && (s.mp ?? 0) <= unit.mp - ((s.mp ?? 0) > 0 ? reserve : 0));
  const worth = pol.mp !== 'conserve' || foes.length >= 2 || foeHp / foeMax > 0.5;
  const rank = (s) => (pol.mp === 'free' ? score(s, foes.length, unit) : pol.mp === 'normal' ? score(s, foes.length, unit) / (1 + (s.mp ?? 0) * 0.08) : score(s, foes.length, unit) / Math.max(1, s.mp ?? 1));
  const best = worth ? cands.sort((a, c) => rank(c) - rank(a))[0] : null;
  if (best && ((best.mp ?? 0) > 0 || pol.mp !== 'conserve')) return { type: 'skill', skill: best.id, target: best.target === 'one' ? pickFoe(b, unit, pol, best)?.id : undefined };
  if (pol.buffs) { const st = (unit.skills ?? []).map((id) => skills[id]).find((s) => s?.kind === 'status' && s.status && (s.mp ?? 0) <= unit.mp - reserve); if (st && pol.mp !== 'conserve') { const t = foes.find((f) => !f.status?.[st.status.id] && f.hp > f.maxHp * 0.5); if (t) return { type: 'skill', skill: st.id, target: t.id }; } }

  // 5. plain attack
  return { type: 'attack', target: pickFoe(b, unit, pol, null)?.id };
}

/** Run every ready ally through the policy. Returns the number of commands issued. */
export function autoStep(b, policy, ctx) {
  let n = 0;
  for (let guard = 0; guard < 8; guard++) { const u = b.active; if (!u) break; const a = decideAction(b, u, policy, ctx); if (!a) break; if (!b.command(a, u.id)) { if (!b.command({ type: 'attack', target: pickFoe(b, u, mergePolicy(policy), null)?.id }, u.id)) break; } n++; }
  return n;
}
