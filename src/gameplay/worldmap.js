// World map: island-node travel and unlocking. Pure logic, no rendering, no DOM. Deterministic.
// world: data/world/*.json (schemas/world.schema.json) plus optional fields, all backward compatible:
//   world.start?: nodeId (default: first node)
//   node.locked?: boolean (default false; world.start is never locked)
//   node.unlock?: { flags?: string[], visited?: string[] }  all listed must hold -> node unlocks automatically
//   node.links[i]: "id" | { to: "id", flag?: string }   (seam link; passable only when flag is set)
// Links are treated as two-way. A seam link with a flag (declared on either side) stays closed until that flag is set.
export function checkWorldMap(w) {
  const errs = [], ids = new Set(w.nodes.map((n) => n.id));
  if (ids.size !== w.nodes.length) errs.push('duplicate node id');
  if (w.start && !ids.has(w.start)) errs.push(`start ${w.start} missing`);
  for (const n of w.nodes) {
    for (const l of n.links) { const to = typeof l === 'string' ? l : l?.to; if (!ids.has(to)) errs.push(`${n.id}: link -> ${to} missing`); }
    for (const v of n.unlock?.visited ?? []) if (!ids.has(v)) errs.push(`${n.id}: unlock.visited ${v} missing`);
  }
  return errs;
}
const linkTo = (l) => (typeof l === 'string' ? l : l.to);
export function createWorldMap(world, saved = {}) {
  const nodes = new Map(world.nodes.map((n) => [n.id, n]));
  const edges = new Map(world.nodes.map((n) => [n.id, new Map()])); // from -> Map(to, flag|null)
  for (const n of world.nodes) for (const l of n.links) {
    const to = linkTo(l), flag = typeof l === 'string' ? null : l.flag ?? null;
    if (!nodes.has(to)) continue;
    for (const [a, b] of [[n.id, to], [to, n.id]]) { const m = edges.get(a); if (!m.has(b) || flag !== null) m.set(b, flag); }
  }
  const start = world.start ?? world.nodes[0].id;
  const flags = new Set(saved.flags ?? []);
  const unlocked = new Set(saved.unlocked ?? world.nodes.filter((n) => !n.locked).map((n) => n.id));
  unlocked.add(start);
  const visited = new Set(saved.visited ?? [start]);
  let current = saved.current && nodes.has(saved.current) ? saved.current : start;
  const subs = []; const emit = (e) => subs.forEach((f) => f(e));
  const open = (a, b) => { const f = edges.get(a)?.get(b); return f !== undefined && (f === null || flags.has(f)); };
  function settle() { // unlock nodes whose conditions are now met, until stable
    let changed = true;
    while (changed) {
      changed = false;
      for (const n of world.nodes) {
        const u = n.unlock; if (unlocked.has(n.id) || !u) continue;
        if ((u.flags ?? []).every((f) => flags.has(f)) && (u.visited ?? []).every((v) => visited.has(v))) { unlocked.add(n.id); emit({ type: 'unlock', node: n.id }); changed = true; }
      }
    }
  }
  settle();
  const api = {
    get current() { return current; },
    isUnlocked: (id) => unlocked.has(id), hasVisited: (id) => visited.has(id), hasFlag: (f) => flags.has(f),
    on(f) { subs.push(f); return () => subs.splice(subs.indexOf(f), 1); },
    /** node ids reachable directly from `id` (default current): unlocked and through an open link */
    neighbors(id = current) { return [...(edges.get(id)?.keys() ?? [])].filter((t) => unlocked.has(t) && open(id, t)); },
    /** shortest path of node ids from..to through unlocked nodes and open links, or null */
    path(to, from = current) {
      if (!nodes.has(to) || !unlocked.has(to) || !unlocked.has(from)) return null;
      const prev = new Map([[from, null]]), q = [from];
      while (q.length) { const c = q.shift(); if (c === to) break; for (const t of api.neighbors(c)) if (!prev.has(t)) { prev.set(t, c); q.push(t); } }
      if (!prev.has(to)) return null; const p = []; for (let c = to; c !== null; c = prev.get(c)) p.unshift(c); return p;
    },
    /** reason is one of: unknown | locked | unreachable | same | null (null = can travel) */
    why(to) { if (!nodes.has(to)) return 'unknown'; if (to === current) return 'same'; if (!unlocked.has(to)) return 'locked'; return api.path(to) ? null : 'unreachable'; },
    canTravel: (to) => api.why(to) === null,
    travel(to) {
      const reason = api.why(to); if (reason) return { ok: false, reason };
      const path = api.path(to), from = current; current = to; const first = !visited.has(to); visited.add(to);
      emit({ type: 'travel', from, to, path, first }); settle(); return { ok: true, path, first };
    },
    unlock(id) { if (!nodes.has(id) || unlocked.has(id)) return false; unlocked.add(id); emit({ type: 'unlock', node: id }); settle(); return true; },
    setFlag(f) { if (flags.has(f)) return false; flags.add(f); emit({ type: 'flag', flag: f }); settle(); return true; },
    /** plain JSON for the game's save slot */
    serialize: () => ({ current, unlocked: [...unlocked], visited: [...visited], flags: [...flags] }),
  };
  return api;
}
