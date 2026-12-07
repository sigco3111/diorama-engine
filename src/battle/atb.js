// Active-Time-Battle core. Pure logic (no rendering), deterministic with a seeded rng.
// unit:  { id, side:'ally'|'foe', name, stats:{hp,mp?,atk,def,mag?,mdef?,spd}, skills?:[id], elem?:{weak:[],resist:[]}, ai? }
// skill: { id, name, kind:'phys'|'magic'|'heal'|'status', power, mp, target:'one'|'all'|'self'|'ally'|'allies', elem?, status?:{id,turns} }
// events (via on('event')): {t:'ready'|'act'|'dmg'|'heal'|'miss'|'status'|'ko'|'limit'|'end', ...}

export function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const ATB_FULL = 100, LIMIT_FULL = 100;
export function createBattle({ units, skills = {}, items = {}, rng = Math.random, wait = true, speedK = 7, handlers = {} }) {
  const U = units.map((u) => ({
    ...u, hp: u.stats.hp, maxHp: u.stats.hp, mp: u.stats.mp ?? 0, maxMp: u.stats.mp ?? 0,
    atb: u.side === 'foe' ? rng() * 40 : rng() * 25, limit: 0, status: {}, defending: false, alive: true, ready: false,
  }));
  const byId = new Map(U.map((u) => [u.id, u])); const listeners = []; const queue = []; // ready allies, in order
  let over = null, busy = 0;
  const emit = (e) => listeners.forEach((f) => f(e));
  const side = (s) => U.filter((u) => u.side === s && u.alive);
  const foesOf = (u) => side(u.side === 'ally' ? 'foe' : 'ally');
  const alliesOf = (u) => side(u.side);
  const spdMul = (u) => (u.status.haste ? 1.5 : 1) * (u.status.slow ? 0.6 : 1);

  function checkEnd() {
    if (over) return true;
    if (!side('foe').length) over = 'victory'; else if (!side('ally').length) over = 'defeat';
    if (over) emit({ t: 'end', result: over }); return !!over;
  }
  function pickTargets(actor, target, chosen) {
    if (target === 'self') return [actor];
    if (target === 'allies') return alliesOf(actor);
    if (target === 'all') return foesOf(actor);
    if (target === 'ally') { const c = chosen && byId.get(chosen); return c?.alive ? [c] : [alliesOf(actor)[0]]; }
    const c = chosen && byId.get(chosen); const pool = foesOf(actor);
    return [c && c.alive && c.side !== actor.side ? c : pool[Math.floor(rng() * pool.length)]];
  }
  function damage(actor, tgt, power, phys, elem) {
    const a = phys ? actor.stats.atk : (actor.stats.mag ?? actor.stats.atk), d = phys ? tgt.stats.def : (tgt.stats.mdef ?? tgt.stats.def * 0.6);
    let base = Math.max(1, (a * power) - d * 0.8 * (phys ? 1 : 0.75));
    if (tgt.defending) base *= 0.5;
    if (elem && tgt.elem?.weak?.includes(elem)) base *= 1.5; if (elem && tgt.elem?.resist?.includes(elem)) base *= 0.5;
    const crit = phys && rng() < 0.06; if (crit) base *= 1.5;
    return { dmg: Math.max(1, Math.round(base * (0.9 + rng() * 0.2))), crit };
  }
  function hit(actor, tgt, dmgInfo, label) {
    tgt.hp = Math.max(0, tgt.hp - dmgInfo.dmg); emit({ t: 'dmg', src: actor.id, tgt: tgt.id, amount: dmgInfo.dmg, crit: dmgInfo.crit, label });
    if (tgt.side === 'ally') tgt.limit = Math.min(LIMIT_FULL, tgt.limit + Math.round(dmgInfo.dmg * 100 / tgt.maxHp * 0.8) + 2);
    if (tgt.hp <= 0) { tgt.alive = false; tgt.atb = 0; tgt.ready = false; tgt.status = {}; const qi = queue.indexOf(tgt.id); if (qi >= 0) queue.splice(qi, 1); emit({ t: 'ko', tgt: tgt.id }); }
  }
  function applyStatus(tgt, st) { if (!tgt.alive || !st) return; tgt.status[st.id] = st.turns; emit({ t: 'status', tgt: tgt.id, status: st.id, on: true }); }

  function perform(actor, action) {
    emit({ t: 'act', src: actor.id, action });
    actor.defending = false;
    if (action.type === 'attack') {
      const [tgt] = pickTargets(actor, 'one', action.target); if (tgt) hit(actor, tgt, damage(actor, tgt, 1.6, true), 'attack');
    } else if (action.type === 'defend') { actor.defending = true; }
    else if (action.type === 'skill' || action.type === 'limit') {
      const sk = action.type === 'limit' ? actor.limitSkill ?? { id: 'limit', name: 'Limit', kind: 'phys', power: 4.5, target: 'all', mp: 0 } : skills[action.skill];
      if (!sk) { emit({ t: 'miss', src: actor.id }); return; }
      if (action.type === 'limit') { actor.limit = 0; emit({ t: 'limit', src: actor.id }); } else actor.mp -= sk.mp ?? 0;
      for (const tgt of pickTargets(actor, sk.target, action.target)) {
        if (sk.kind === 'heal') { const amt = Math.round((actor.stats.mag ?? 4) * sk.power * (0.9 + rng() * 0.2)); tgt.hp = Math.min(tgt.maxHp, tgt.hp + amt); emit({ t: 'heal', src: actor.id, tgt: tgt.id, amount: amt }); }
        else if (sk.kind === 'status') applyStatus(tgt, sk.status);
        else { hit(actor, tgt, damage(actor, tgt, sk.power, sk.kind === 'phys', sk.elem), sk.name ?? sk.id); if (sk.status && tgt.alive && rng() < (sk.status.chance ?? 0.5)) applyStatus(tgt, sk.status); }
      }
    } else if (action.type === 'item') {
      const it = items[action.item]; if (!it || (it.count ?? 1) <= 0) { emit({ t: 'miss', src: actor.id }); return; } if (it.count !== undefined) it.count--;
      for (const tgt of pickTargets(actor, it.target ?? 'ally', action.target)) {
        if (it.hp) { const a = it.hp; tgt.hp = Math.min(tgt.maxHp, tgt.hp + a); emit({ t: 'heal', src: actor.id, tgt: tgt.id, amount: a }); }
        if (it.mp) tgt.mp = Math.min(tgt.maxMp, tgt.mp + it.mp);
        if (it.revive && !tgt.alive) { tgt.alive = true; tgt.hp = Math.max(1, Math.round(tgt.maxHp * it.revive)); emit({ t: 'heal', src: actor.id, tgt: tgt.id, amount: tgt.hp, revive: true }); }
      }
    } else if (handlers[action.type]) {
      handlers[action.type].perform({ actor, action, emit, hit, damage, pickTargets, foesOf, alliesOf, byId, units: U });
    } else if (action.type === 'flee') { if (rng() < 0.6) { over = 'fled'; emit({ t: 'end', result: 'fled' }); } else emit({ t: 'miss', src: actor.id, reason: 'flee' }); }
    // end of this unit's turn
    actor.atb = 0; actor.ready = false;
    for (const k of Object.keys(actor.status)) { if (k === 'poison') { const d = Math.max(1, Math.round(actor.maxHp * 0.06)); actor.hp = Math.max(0, actor.hp - d); emit({ t: 'dmg', tgt: actor.id, amount: d, label: 'poison' }); if (actor.hp <= 0) { actor.alive = false; emit({ t: 'ko', tgt: actor.id }); } }
      if (--actor.status[k] <= 0) { delete actor.status[k]; emit({ t: 'status', tgt: actor.id, status: k, on: false }); } }
    checkEnd();
  }

  function foeAI(u) {
    const sks = (u.skills ?? []).map((id) => skills[id]).filter((s) => s && (s.mp ?? 0) <= u.mp);
    const targetPool = foesOf(u); const weakest = targetPool.slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (sks.length && rng() < 0.4) { const sk = sks[Math.floor(rng() * sks.length)]; return { type: 'skill', skill: sk.id, target: (sk.target === 'one' ? (rng() < 0.5 ? weakest : targetPool[Math.floor(rng() * targetPool.length)]) : targetPool[0])?.id }; }
    return { type: 'attack', target: (rng() < 0.4 ? weakest : targetPool[Math.floor(rng() * targetPool.length)])?.id };
  }

  return {
    units: U, byId, get over() { return over; }, queue,
    on(f) { listeners.push(f); },
    /** the ally whose menu is open (first in queue) */
    get active() { return queue.length ? byId.get(queue[0]) : null; },
    /** true while time is frozen for a menu (wait mode) */
    get frozen() { return wait && !!queue.length; },
    tick(dt) {
      if (over || this.frozen) return;
      for (const u of U) {
        if (!u.alive || u.ready) continue;
        u.atb += u.stats.spd * speedK * spdMul(u) * dt;
        if (u.atb >= ATB_FULL) {
          u.atb = ATB_FULL; u.ready = true;
          if (u.side === 'foe') { perform(u, foeAI(u)); if (over) return; } else { queue.push(u.id); emit({ t: 'ready', id: u.id }); }
        }
      }
    },
    /** player command for the active ally (or a named ready ally) */
    command(action, id) {
      const u = id ? byId.get(id) : this.active;
      if (!u || !u.alive || !u.ready || u.side !== 'ally' || over) return false;
      if (action.type === 'limit' && u.limit < LIMIT_FULL) return false;
      if (action.type === 'skill' && (skills[action.skill]?.mp ?? 0) > u.mp) return false;
      if (handlers[action.type]?.canUse && !handlers[action.type].canUse(u, action)) return false;
      const qi = queue.indexOf(u.id); if (qi >= 0) queue.splice(qi, 1);
      perform(u, action); return true;
    },
    // reward helpers
    rewards() { return U.filter((u) => u.side === 'foe').reduce((a, u) => ({ exp: a.exp + (u.exp ?? 0), gil: a.gil + (u.gil ?? 0) }), { exp: 0, gil: 0 }); },
    ATB_FULL, LIMIT_FULL,
  };
}
