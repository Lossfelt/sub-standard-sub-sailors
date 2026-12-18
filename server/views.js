// Bygger det hver enkelt spiller har lov til å vite. Serveren sender aldri hele
// spilltilstanden til en levende spiller, slik at skjult informasjon ikke kan leses i nettleseren.
import { CONFIG } from '../shared/config.js';

// Egne torpedoer kjenner man. Andres høres bare som peilinger, til de ligger ved målet og
// leter: da pinger de og vises for alle. Bare eieren (og tilskuere) vet målet og hvor lenge de varer.
const torpedoFor = (t, id, full) => {
  const mine = t.owner === id;
  // Kursen er retningen på det siste steget den tok, slik at modellen kan peke riktig vei.
  const [ax, ay] = t.path[t.step - 2] ?? [t.x, t.y];
  const seen = {
    id: t.id, x: t.x, y: t.y, hx: t.x - ax, hy: t.y - ay, mine, loitering: t.step >= t.path.length,
  };
  if (!mine && !full) return seen;
  return { ...seen, tx: t.tx, ty: t.ty, roundsLeft: CONFIG.torpedo.armedRounds - t.age };
};

export function buildView(match, id) {
  const { state } = match;
  const me = state.subs.find((s) => s.id === id);
  const spectating = !me.alive || match.over;
  return {
    round: state.round,
    timeLeft: match.deadline ? Math.max(0, match.deadline - Date.now()) : null,
    // Hvem som påførte skaden holdes hemmelig til spillet er over.
    me: {
      x: me.x, y: me.y, vx: me.vx, vy: me.vy, alive: me.alive, idle: me.idle ?? 0,
      damage: me.damage && { repairs: me.damage.repairs, left: me.damage.left },
    },
    torpedoes: state.torpedoes
      .filter((t) => t.owner === id || t.step >= t.path.length)
      .map((t) => torpedoFor(t, id, false)),
    alive: Object.fromEntries(state.subs.map((s) => [s.id, s.alive])),
    // Senkede spillere og sluttskjermen får se alt.
    reveal: spectating ? {
      subs: state.subs.map((s) => ({ id: s.id, x: s.x, y: s.y, alive: s.alive, damaged: !!s.damage })),
      torpedoes: state.torpedoes.map((t) => torpedoFor(t, id, true)),
    } : null,
  };
}

// Peilingene uten fasit: hvilken ubåt eller torpedo de gjelder, vet bare serveren.
const bearingsFor = (ev, id) => (ev.bearings[id] ?? []).map(({ target, ...b }) => b);

export function buildReport(match, ev, id, wasAlive) {
  return {
    round: ev.round,
    move: wasAlive ? ev.moves[id] : null,
    action: ev.actions[id]?.type ?? null,
    bearings: bearingsFor(ev, id),
    focus: ev.focus[id] ?? null,
    // Eksplosjoner og senkninger høres av alle, med posisjon.
    explosions: ev.explosions.map((e) => ({
      x: e.x, y: e.y, kind: e.kind, mine: e.owner === id, onMe: e.victim === id,
    })),
    sunk: ev.sunk.map(({ id, x, y, cause }) => ({ id, x, y, cause })), // hvem som sto bak, avsløres først til slutt
    hit: ev.hits[id] ?? null,
    // En kollisjon merkes bare av de to som støtte sammen.
    collision: ev.collisions.find((c) => c.ids.includes(id)) ?? null,
    repair: ev.repairs[id] ?? null,
    torpedoTracks: ev.torpedoTracks.filter((t) => t.owner === id),
    // Tilskuere ser alt som skjedde, slik at alle ubåter og torpedoer kan animeres.
    reveal: wasAlive ? null : { moves: ev.moves, tracks: ev.torpedoTracks },
  };
}
