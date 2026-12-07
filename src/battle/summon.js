// Summons: a party member calls a summoned being that hits a whole side once.
// Pure logic, plugs into atb.js through the `handlers` option:
//   const sm = createSummons({ summons });  createBattle({ ..., handlers: sm.handlers });  sm.attach(battle);
//   battle.command({ type:'summon', summon:'ifrit' }, casterId)
// summon def: { id, name, power, mp?, kind?:'magic'|'phys', elem?, target?:'all'|'allies', uses?, cooldown? }
//   mp        cost deducted from the caster
//   uses      max casts per battle (whole party, per summon id); omit = unlimited
//   cooldown  party actions (any 'act' event) that must pass before the same summon can be called again
// unit: { summons?: [id] }.  A unit with status silence cannot summon.
// events: {t:'summon', src, summon, name, mp, usesLeft} followed by the usual dmg / ko events.

export function createSummons({ summons = {} } = {}) {
  let battle = null, clock = 0;
  const used = {}, readyAt = {};

  function why(u, summonId) {
    const s = summons[summonId];
    if (!s) return 'unknown';
    if (!u || !u.alive) return 'dead';
    if (!(u.summons ?? []).includes(summonId)) return 'not-learned';
    if (u.status?.silence) return 'silenced';
    if ((s.mp ?? 0) > u.mp) return 'mp';
    if (s.uses !== undefined && (used[summonId] ?? 0) >= s.uses) return 'uses';
    if ((readyAt[summonId] ?? 0) > clock) return 'cooldown';
    return null;
  }
  const handlers = {
    summon: {
      canUse: (u, action) => why(u, action.summon) === null,
      perform({ actor, action, emit, hit, damage, pickTargets }) {
        const s = summons[action.summon];
        actor.mp -= s.mp ?? 0;
        used[s.id] = (used[s.id] ?? 0) + 1;
        if (s.cooldown) readyAt[s.id] = clock + s.cooldown; // this cast's own 'act' event is already counted
        emit({ t: 'summon', src: actor.id, summon: s.id, name: s.name ?? s.id, mp: s.mp ?? 0, usesLeft: s.uses === undefined ? null : s.uses - used[s.id] });
        for (const tgt of pickTargets(actor, s.target ?? 'all')) {
          hit(actor, tgt, damage(actor, tgt, s.power, s.kind === 'phys', s.elem), s.name ?? s.id);
        }
      },
    },
  };
  return {
    handlers,
    attach(b) { battle = b; b.on((e) => { if (e.t === 'act') clock++; }); },
    /** null if the unit can call it now, else a reason: unknown|dead|not-learned|silenced|mp|uses|cooldown */
    why,
    canSummon: (u, id) => why(u, id) === null,
    usesLeft: (id) => (summons[id]?.uses === undefined ? Infinity : summons[id].uses - (used[id] ?? 0)),
    cooldownLeft: (id) => Math.max(0, (readyAt[id] ?? 0) - clock),
    get battle() { return battle; },
  };
}
