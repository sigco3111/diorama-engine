// Cutscene runner: a linear script of steps (dialogue, camera, wait, actor, set, unlock, emit, parallel).
// Pure logic; the host drives time with tick(dt), answers dialogue with advance(choice), and applies
// cutscene.camera / host events to the stage. Deterministic.
//
// script: { id, skippable?: true, steps: Step[] }
// Step (all have optional `id`):
//   { type:'dialogue', ref:'gunner' }                  ref resolved via opts.dialogues[ref] (data/dialogue/*.json)
//   { type:'dialogue', dialogue:{...dialogue schema} } inline
//   { type:'camera', to:{ pos?:[x,y,z], target?:[x,y,z], zoom?:n }, duration?:sec (0 = cut), ease?:'linear'|'in'|'out'|'inout', async?:bool }
//   { type:'wait', duration:sec }
//   { type:'actor', actor:id, action:'move'|'anim'|'show'|'hide'|'face', args?:{}, duration?:sec, async?:bool }
//   { type:'set', flag:'name' } | { type:'unlock', node:'islandId' } | { type:'emit', name:'x', data?:{} }
//   { type:'parallel', steps:[...] }                   blocks until all children finish
// Host events (cutscene.on): step-start, step-end, dialogue (node shown), choice, camera, actor, set, unlock, emit, end{skipped}
// `set`/`unlock` events carry the effect; the host forwards them to the world map (setFlag/unlock) and save state.
import { createDialogue, checkDialogue } from './dialogue.js';
const EASE = { linear: (t) => t, in: (t) => t * t, out: (t) => 1 - (1 - t) * (1 - t), inout: (t) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t)) };
const mix = (a, b, k) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * k) : a + (b - a) * k);
const TYPES = new Set(['dialogue', 'camera', 'wait', 'actor', 'set', 'unlock', 'emit', 'parallel']);
export function checkCutscene(s, { dialogues = {}, nodes } = {}) {
  const errs = [];
  const walk = (steps, p) => { if (!Array.isArray(steps) || !steps.length) { errs.push(`${p}: no steps`); return; }
    steps.forEach((st, i) => { const at = `${p}[${i}]`;
      if (!TYPES.has(st.type)) return void errs.push(`${at}: unknown type ${st.type}`);
      if (st.type === 'dialogue') { const d = st.dialogue ?? dialogues[st.ref]; if (!d) errs.push(`${at}: dialogue ${st.ref ?? '(inline)'} missing`); else errs.push(...checkDialogue(d).map((e) => `${at}: ${e}`)); }
      if (st.type === 'camera' && !st.to) errs.push(`${at}: camera needs to`);
      if ((st.type === 'wait' || (st.type === 'camera' && st.duration !== undefined)) && !(st.duration >= 0)) errs.push(`${at}: bad duration`);
      if (st.type === 'set' && !st.flag) errs.push(`${at}: set needs flag`);
      if (st.type === 'unlock' && (!st.node || (nodes && !nodes.has(st.node)))) errs.push(`${at}: unlock node ${st.node} missing`);
      if (st.type === 'emit' && !st.name) errs.push(`${at}: emit needs name`);
      if (st.type === 'actor' && (!st.actor || !st.action)) errs.push(`${at}: actor needs actor and action`);
      if (st.type === 'parallel') walk(st.steps, `${at}.steps`); }); };
  if (!s.id) errs.push('no id'); walk(s.steps, 'steps'); return errs;
}
export function createCutscene(script, opts = {}) {
  const errs = checkCutscene(script, opts); if (errs.length) throw new Error(`invalid cutscene: ${errs.join('; ')}`);
  const subs = []; const emit = (e) => subs.forEach((f) => f(e));
  let camera = { ...(opts.camera ?? {}) }; // { pos, target, zoom } initial, host supplies
  const flags = [];
  // Each runner executes a step list; returns {update(dt)->done}.
  function makeStep(st) {
    emit({ type: 'step-start', step: st });
    const t = { st, el: 0, d: null, tw: null };
    switch (st.type) {
      case 'dialogue': t.d = createDialogue(st.dialogue ?? opts.dialogues[st.ref]); emit({ type: 'dialogue', step: st, node: t.d.node }); break;
      case 'camera': { const dur = st.duration ?? 0; const from = { ...camera }; const to = st.to;
        if (dur === 0) { camera = { ...camera, ...to }; emit({ type: 'camera', camera: { ...camera } }); t.instant = true; } else t.tw = { from, to, dur, ease: EASE[st.ease] ?? EASE.inout }; break; }
      case 'actor': emit({ type: 'actor', ...st }); if (!(st.duration > 0)) t.instant = true; break;
      case 'set': flags.push(st.flag); emit({ type: 'set', flag: st.flag }); t.instant = true; break;
      case 'unlock': emit({ type: 'unlock', node: st.node }); t.instant = true; break;
      case 'emit': emit({ type: 'emit', name: st.name, data: st.data }); t.instant = true; break;
      case 'wait': if (!(st.duration > 0)) t.instant = true; break;
      case 'parallel': t.kids = st.steps.map(makeStep); break;
    }
    return t;
  }
  const finished = (t) => { emit({ type: 'step-end', step: t.st }); };
  function update(t, dt) { // returns true when done
    if (t.instant) return true;
    switch (t.st.type) {
      case 'dialogue': return t.d.done;
      case 'camera': { t.el = Math.min(t.tw.dur, t.el + dt); const k = t.tw.ease(t.el / t.tw.dur);
        for (const key of Object.keys(t.tw.to)) camera[key] = t.tw.from[key] === undefined ? t.tw.to[key] : mix(t.tw.from[key], t.tw.to[key], k);
        emit({ type: 'camera', camera: { ...camera } }); return t.el >= t.tw.dur; }
      case 'actor': case 'wait': t.el += dt; return t.el >= t.st.duration;
      case 'parallel': { let all = true; t.kids = t.kids.filter((c) => { if (update(c, dt)) { finished(c); return false; } return !(all = false); }); return t.kids.length === 0; }
    }
  }
  let idx = 0, ended = false; const bg = []; // async steps running in the background
  let cur = null;
  const begin = () => { while (idx < script.steps.length) { const st = script.steps[idx++]; const t = makeStep(st);
    if (st.async && (st.type === 'camera' || st.type === 'actor') && !t.instant) { bg.push(t); continue; }
    if (t.instant) { finished(t); continue; } cur = t; return; }
    cur = null; if (!bg.length) finish(false); };
  function finish(skipped) { if (ended) return; ended = true; emit({ type: 'end', skipped, flags: [...flags] }); }
  function pump(dt) {
    for (let i = bg.length - 1; i >= 0; i--) if (update(bg[i], dt)) { finished(bg[i]); bg.splice(i, 1); }
    let budget = 1000;
    while (cur && !ended && budget--) { if (update(cur, dt)) { finished(cur); dt = 0; begin(); } else break; }
    if (!cur && !ended && !bg.length) finish(false);
  }
  begin();
  const api = {
    on(f) { subs.push(f); return () => subs.splice(subs.indexOf(f), 1); },
    get done() { return ended; }, get camera() { return { ...camera }; },
    /** current dialogue node, or null when not waiting on dialogue */
    get node() { return cur?.st.type === 'dialogue' ? cur.d.node : null; },
    get step() { return cur?.st ?? null; },
    /** advance time; resolves timed steps. No-op when waiting on dialogue or finished. */
    tick(dt) { if (!ended) pump(dt); },
    /** player confirms dialogue (choiceIndex when the node has choices). Returns true if it advanced. */
    advance(choiceIndex) {
      if (ended || cur?.st.type !== 'dialogue') return false;
      const before = cur.d.node; if (before?.choices?.length && choiceIndex === undefined) return false;
      if (before?.choices?.length) emit({ type: 'choice', node: before.id, index: choiceIndex });
      const n = cur.d.advance(choiceIndex); if (n) emit({ type: 'dialogue', step: cur.st, node: n });
      pump(0); return true;
    },
    /** skip to the end: applies remaining set/unlock/emit effects in order, snaps camera to the last camera target */
    skip() {
      if (ended || script.skippable === false) return false;
      const rest = script.steps.slice(idx); // effects of the current step already fired at its start
      if (cur?.st.type === 'parallel') cur.st.steps.filter((x) => x.type === 'camera').forEach((x) => { camera = { ...camera, ...x.to }; });
      if (cur?.tw) camera = { ...camera, ...cur.tw.to };
      const run = (st) => { if (st.type === 'set') { flags.push(st.flag); emit({ type: 'set', flag: st.flag }); } else if (st.type === 'unlock') emit({ type: 'unlock', node: st.node });
        else if (st.type === 'emit') emit({ type: 'emit', name: st.name, data: st.data }); else if (st.type === 'camera') { camera = { ...camera, ...st.to }; emit({ type: 'camera', camera: { ...camera } }); }
        else if (st.type === 'parallel') st.steps.forEach(run); };
      rest.forEach(run); cur = null; idx = script.steps.length; bg.length = 0; finish(true); return true;
    },
  };
  pump(0);
  return api;
}
