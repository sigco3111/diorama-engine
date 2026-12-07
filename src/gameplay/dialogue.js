// Dialogue runner: node graph with optional choices. UI-agnostic; the game draws the box.
// node: { id, text:{ko,en}, expr?, next?, choices?:[{text:{ko,en}, next}] }  (no next and no choices = end)
export function checkDialogue(d) {
  const errs = [], ids = new Set(d.nodes.map((n) => n.id));
  if (!d.nodes.length) errs.push('no nodes');
  if (ids.size !== d.nodes.length) errs.push('duplicate node id');
  if (d.start && !ids.has(d.start)) errs.push(`start ${d.start} missing`);
  for (const n of d.nodes) {
    if (n.next && !ids.has(n.next)) errs.push(`${n.id}: next ${n.next} missing`);
    for (const c of n.choices ?? []) if (!ids.has(c.next)) errs.push(`${n.id}: choice -> ${c.next} missing`);
  }
  return errs;
}
export function createDialogue(d) {
  const byId = new Map(d.nodes.map((n) => [n.id, n])); let cur = byId.get(d.start ?? d.nodes[0].id);
  return {
    get node() { return cur; }, get done() { return !cur; },
    /** advance; choiceIndex required when the node has choices. Returns the new node or null at the end. */
    advance(choiceIndex) {
      if (!cur) return null;
      const next = cur.choices?.length ? cur.choices[choiceIndex]?.next : cur.next;
      if (cur.choices?.length && choiceIndex === undefined) return cur;
      cur = next ? byId.get(next) : null; return cur ?? null;
    },
  };
}
