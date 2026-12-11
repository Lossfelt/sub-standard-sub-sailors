import test from 'node:test';
import assert from 'node:assert/strict';
import { makeBoard, generateBoard, pickSpawns } from '../shared/board.js';
import { accelerate, moveSub, hasLineOfSight, canTarget } from '../shared/grid.js';
import { createState, resolveRound } from '../shared/resolve.js';
import { bearingCells } from '../shared/sonar.js';
import { makeRng } from '../shared/rng.js';

// Styrbar "terning": returnerer verdiene i rekkefølge, deretter 0.99 (alt bommer).
function fixedRng(values = []) {
  const queue = [...values];
  const next = () => (queue.length ? queue.shift() : 0.99);
  return { next, chance: (p) => next() < p, int: () => 0, pick: (a) => a[0] };
}

function twoSubs(a, b, rocks = []) {
  const state = createState(makeBoard(12, rocks), [a, b], ['a', 'b']);
  return state;
}

test('akselerasjon er begrenset til 2 per akse', () => {
  let v = { vx: 0, vy: 0 };
  for (let i = 0; i < 4; i++) v = accelerate(v.vx, v.vy, 'E');
  assert.deepEqual(v, { vx: 2, vy: 0 });
  assert.deepEqual(accelerate(2, 0, 'N'), { vx: 2, vy: -1 });
});

test('diagonal akselerasjon endrer begge akser, og avvises hvis én akse er på maks', () => {
  assert.deepEqual(accelerate(0, 0, 'NE'), { vx: 1, vy: -1 });
  assert.deepEqual(accelerate(1, -1, 'SW'), { vx: 0, vy: 0 });
  assert.deepEqual(accelerate(2, 0, 'SE'), { vx: 2, vy: 0 });
});

test('brettkant og fjell stopper ubåten helt', () => {
  const board = makeBoard(10, [[5, 5]]);
  const edge = moveSub(board, 9, 3, 2, 1);
  assert.deepEqual([edge.x, edge.y, edge.vx, edge.vy, edge.bumped], [9, 3, 0, 0, true]);
  const rock = moveSub(board, 3, 5, 2, 0);
  assert.deepEqual([rock.x, rock.y, rock.vx, rock.bumped], [4, 5, 0, true]);
});

test('fjell gir sonarskygge', () => {
  const board = makeBoard(10, [[5, 5]]);
  assert.equal(hasLineOfSight(board, 2, 5, 8, 5), false);
  assert.equal(hasLineOfSight(board, 2, 4, 8, 4), true);
});

test('torpedo kan ikke siktes nærmere enn tre ruter eller på fjell', () => {
  const board = makeBoard(10, [[5, 5]]);
  assert.equal(canTarget(board, 2, 2, 4, 2), false);
  assert.equal(canTarget(board, 2, 2, 5, 2), true);
  assert.equal(canTarget(board, 2, 2, 5, 5), false);
});

test('torpedo treffer ubåt i målruten samme runde som den skytes ut', () => {
  const state = twoSubs({ x: 0, y: 0 }, { x: 3, y: 0 });
  const fire = { a: { action: { type: 'fire', x: 3, y: 0 } } };
  // Uarmert i de to første rutene, så ingen nærhetskast underveis. 0.9 gir indirekte treff.
  const ev = resolveRound(state, fire, fixedRng([0.9]));
  assert.equal(ev.hits.b, 'indirect');
  assert.equal(ev.hits.a, undefined);
  assert.deepEqual(state.subs[1].damage, { repairs: 0, left: 3, by: 'a' }); // husker hvem som skjøt
  assert.equal(state.torpedoes.length, 0);
});

test('direkte treff senker umiddelbart og avgjør spillet', () => {
  const state = twoSubs({ x: 0, y: 0 }, { x: 3, y: 0 });
  const ev = resolveRound(state, { a: { action: { type: 'fire', x: 3, y: 0 } } }, fixedRng([0.1]));
  assert.equal(ev.hits.b, 'direct');
  assert.equal(ev.over, true);
  assert.equal(ev.winner, 'a');
});

test('torpedo er uarmert de to første rutene og kan ikke treffe noen der', () => {
  const state = twoSubs({ x: 0, y: 0 }, { x: 1, y: 1 });
  // b ligger inntil både første og andre rute på banen. Terningen 0 ville gitt treff om den var armert.
  const ev = resolveRound(state, { a: { action: { type: 'fire', x: 5, y: 0 } } }, fixedRng([0, 0, 0]));
  assert.deepEqual(ev.hits, {});
  assert.equal(state.torpedoes.length, 1);

  const onPath = twoSubs({ x: 0, y: 0 }, { x: 2, y: 0 });
  const through = resolveRound(onPath, { a: { action: { type: 'fire', x: 6, y: 0 } } }, fixedRng([0.9]));
  // Går rett gjennom ruten til b uarmert, men armeres i tredje rute, som ligger inntil b.
  assert.equal(through.hits.b, undefined);
});

test('ubåter som ender i samme rute kan kollidere og blir da skadet', () => {
  const crash = twoSubs({ x: 0, y: 0 }, { x: 1, y: 0 });
  let ev = resolveRound(crash, { a: { accel: 'E' } }, fixedRng([0.1]));
  assert.deepEqual(ev.collisions, [{ x: 1, y: 0, ids: ['a', 'b'] }]);
  assert.deepEqual(crash.subs.map((s) => [s.vx, !!s.damage]), [[0, true], [0, true]]);

  const pass = twoSubs({ x: 0, y: 0 }, { x: 1, y: 0 });
  ev = resolveRound(pass, { a: { accel: 'E' } }, fixedRng([0.9]));
  assert.equal(ev.collisions.length, 0);
  assert.equal(pass.subs[0].damage, null);
});

test('torpedo går tom for drivstoff etter fem runder', () => {
  const state = twoSubs({ x: 0, y: 0 }, { x: 11, y: 11 });
  resolveRound(state, { a: { action: { type: 'fire', x: 6, y: 0 } } }, fixedRng());
  for (let i = 0; i < 3; i++) resolveRound(state, {}, fixedRng());
  assert.equal(state.torpedoes.length, 1);
  const ev = resolveRound(state, {}, fixedRng());
  assert.equal(ev.torpedoTracks[0].end, 'spent');
  assert.equal(state.torpedoes.length, 0);
});

test('torpedo eksploderer mot fjell', () => {
  const state = twoSubs({ x: 0, y: 0 }, { x: 11, y: 11 }, [[2, 0]]);
  const ev = resolveRound(state, { a: { action: { type: 'fire', x: 5, y: 0 } } }, fixedRng());
  assert.deepEqual(ev.explosions, [{ x: 1, y: 0, kind: 'rock', owner: 'a' }]);
});

test('to reparasjoner innen tre runder redder ubåten, ellers synker den', () => {
  const repaired = twoSubs({ x: 0, y: 0 }, { x: 11, y: 11 });
  repaired.subs[0].damage = { repairs: 0, left: 3 };
  const repair = { a: { action: { type: 'repair' } } };
  resolveRound(repaired, {}, fixedRng());
  resolveRound(repaired, repair, fixedRng());
  resolveRound(repaired, repair, fixedRng());
  assert.equal(repaired.subs[0].damage, null);

  const lost = twoSubs({ x: 0, y: 0 }, { x: 11, y: 11 });
  lost.subs[0].damage = { repairs: 0, left: 3 };
  resolveRound(lost, repair, fixedRng());
  resolveRound(lost, {}, fixedRng());
  const ev = resolveRound(lost, {}, fixedRng());
  assert.equal(ev.sunk[0].cause, 'flooding');
});

// Peilingene en lytter fikk denne runden, av en bestemt type.
const heard = (ev, id, kind = 'sub') => (ev.bearings[id] ?? []).filter((b) => b.kind === kind);
const covers = (state, b, x, y) => bearingCells(state.board, b).some(([cx, cy]) => cx === x && cy === y);

test('aktiv sonar finner alt i sektoren nøyaktig, og den som pinger blir peilet', () => {
  const state = twoSubs({ x: 0, y: 0 }, { x: 6, y: 6 });
  const ev = resolveRound(state, { a: { accel: 'E', action: { type: 'focus', x: 5, y: 5 } } }, fixedRng());
  assert.deepEqual(ev.focus.a.positions, [[6, 6]]);
  assert.deepEqual(heard(ev, 'a'), [], 'ingen passiv lytting mens man pinger');
  const [back] = heard(ev, 'b', 'ping');
  assert.equal(back.lit, true);
  assert.ok(covers(state, back, 1, 0), 'peilingen tilbake peker på der a er');
  assert.ok(bearingCells(state.board, back).length <= 12, 'og er skarp');

  const aside = twoSubs({ x: 0, y: 0 }, { x: 0, y: 8 });
  const miss = resolveRound(aside, { a: { action: { type: 'focus', x: 8, y: 0 } } }, fixedRng());
  assert.equal(miss.focus.a.found, false);
  assert.equal(heard(miss, 'b', 'ping')[0].lit, false, 'hørte pingen uten å bli funnet');
});

test('passiv sonar: sterkt signal gir smal kile og avstandsbånd, svakt bare en bred kile', () => {
  const state = twoSubs({ x: 0, y: 0 }, { x: 5, y: 0 });
  // b skyter: 50 - 5 = 45, sterkt.
  const fire = { b: { action: { type: 'fire', x: 5, y: 8 } } };
  const [loud] = heard(resolveRound(state, fire, fixedRng()), 'a', 'launch');
  assert.equal(loud.strength, 'strong');
  assert.equal(loud.label, 'A');
  assert.ok(loud.range && covers(state, loud, 5, 0));
  assert.ok(bearingCells(state.board, loud).length <= 8, 'et lite område alene');
  // b står stille: 10 + 5 (tomgang) - 5 = 10, svakt. Ingen avstand og ingen etikett.
  const [faint] = heard(resolveRound(state, {}, fixedRng()), 'a');
  assert.equal(faint.strength, 'weak');
  assert.equal(faint.range, null);
  assert.equal(faint.label, null);
  assert.ok(covers(state, faint, 5, 0) && covers(state, faint, 11, 0));

  const shadow = twoSubs({ x: 0, y: 0 }, { x: 5, y: 0 }, [[2, 0]]);
  assert.deepEqual(heard(resolveRound(shadow, fire, fixedRng()), 'a', 'launch'), [], 'fjell skygger');
});

test('den sanne posisjonen ligger alltid inni peilingen', () => {
  const rng = makeRng(7);
  for (let i = 0; i < 200; i++) {
    const a = { x: rng.int(14), y: rng.int(14) };
    const b = { x: rng.int(14), y: rng.int(14) };
    if (a.x === b.x && a.y === b.y) continue;
    const state = createState(makeBoard(14, []), [a, b], ['a', 'b']);
    state.subs[1].vx = rng.int(3) - 1;
    const ev = resolveRound(state, { b: { action: rng.chance(0.5) ? { type: 'fire', x: 0, y: 13 } : null } }, rng);
    for (const bearing of ev.bearings.a) {
      if (bearing.kind === 'torpedo') continue;
      const sub = state.subs[1];
      assert.ok(covers(state, bearing, sub.x, sub.y), JSON.stringify({ bearing, sub }));
    }
  }
});

test('samme ubåt beholder etiketten sin', () => {
  const state = createState(makeBoard(12, []), [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 4 }], ['a', 'b', 'c']);
  const fire = (id, x, y) => ({ [id]: { action: { type: 'fire', x, y } } });
  assert.equal(heard(resolveRound(state, fire('c', 8, 8), fixedRng()), 'a', 'launch')[0].label, 'A');
  assert.equal(heard(resolveRound(state, fire('b', 8, 8), fixedRng()), 'a', 'launch')[0].label, 'B');
  assert.equal(heard(resolveRound(state, fire('c', 8, 9), fixedRng()), 'a', 'launch')[0].label, 'A');
});

test('egen fart gjør en døvere', () => {
  // b står stille: 10 - 5 = 5, akkurat hørbart for en som står stille.
  const still = twoSubs({ x: 0, y: 0 }, { x: 5, y: 5 });
  assert.equal(heard(resolveRound(still, {}, fixedRng()), 'a').length, 1);
  // I fart 2 mot sør ender a i A3, 5 ruter unna: 10 - 5 - 12 er under terskelen.
  const fast = twoSubs({ x: 0, y: 0 }, { x: 5, y: 5 });
  Object.assign(fast.subs[0], { vy: 2 });
  assert.equal(heard(resolveRound(fast, {}, fixedRng()), 'a').length, 0);
});

test('torpedoer: utskytingen peiles, i fart høres de som peilinger, ved målet ser alle dem', () => {
  const state = twoSubs({ x: 0, y: 0 }, { x: 11, y: 0 });
  let ev = resolveRound(state, { b: { action: { type: 'fire', x: 0, y: 2 } } }, fixedRng());
  assert.equal(heard(ev, 'a', 'launch').length, 1);
  const [first] = heard(ev, 'a', 'torpedo');
  assert.equal(first.label, 'T1');
  assert.equal(heard(ev, 'b', 'torpedo').length, 0, 'egne torpedoer peiles ikke');
  ev = resolveRound(state, {}, fixedRng());
  const [second] = heard(ev, 'a', 'torpedo');
  assert.equal(second.label, 'T1');
  assert.ok(second.range[1] < first.range[1], 'den kommer nærmere');
  ev = resolveRound(state, {}, fixedRng());
  assert.equal(state.torpedoes[0].step >= state.torpedoes[0].path.length, true);
  assert.equal(heard(ev, 'a', 'torpedo').length, 0, 'ligger ved målet og pinger i stedet');
});

test('motoren bråker mer for hver runde den står på tomgang, og roer seg i fart', () => {
  const state = twoSubs({ x: 0, y: 0 }, { x: 8, y: 8 });
  const noise = (orders) => resolveRound(state, orders, fixedRng()).noise.a;
  assert.equal(noise({}), 10);
  assert.equal(noise({}), 15);
  assert.equal(noise({}), 20);
  assert.equal(noise({ a: { accel: 'E' } }), 20); // fart 1
  assert.equal(noise({ a: { accel: 'W' } }), 10); // stoppet igjen: frisk motor
  for (let i = 0; i < 10; i++) noise({});
  assert.equal(noise({}), 40, 'taket');
});

test('baffles: i fart hører man ikke det som ligger rett bak', () => {
  // a kjører mot vest, bort fra b. b ligger rett bak og høres ikke, selv om den skyter.
  const away = twoSubs({ x: 6, y: 0 }, { x: 10, y: 0 });
  const fire = { a: { accel: 'W' }, b: { action: { type: 'fire', x: 10, y: 8 } } };
  assert.deepEqual(heard(resolveRound(away, fire, fixedRng()), 'a', 'launch'), []);
  // Kjører a mot sør, ligger b på siden og høres.
  const side = twoSubs({ x: 6, y: 0 }, { x: 10, y: 0 });
  const south = { a: { accel: 'S' }, b: { action: { type: 'fire', x: 10, y: 8 } } };
  assert.equal(heard(resolveRound(side, south, fixedRng()), 'a', 'launch').length, 1);
  // Aktiv sonar bakover finner heller ingenting.
  const ping = twoSubs({ x: 6, y: 0 }, { x: 10, y: 0 });
  const ev = resolveRound(ping, { a: { accel: 'W', action: { type: 'focus', x: 10, y: 0 } } }, fixedRng());
  assert.equal(ev.focus.a.found, false);
  assert.ok(ev.focus.a.hidden.some(([x, y]) => x === 10 && y === 0));
});

test('groper demper lyd begge veier', () => {
  const fire = { b: { action: { type: 'fire', x: 5, y: 9 } } };
  const launch = (state) => heard(resolveRound(state, fire, fixedRng()), 'a', 'launch')[0]?.strength ?? null;
  // b skyter fra en grop: 50 - 5 - 30 = 15, middels i stedet for sterk.
  const hidden = createState(makeBoard(12, [], [[[5, 1]]]), [{ x: 0, y: 1 }, { x: 5, y: 1 }], ['a', 'b']);
  assert.equal(launch(hidden), 'medium');
  // a lytter fra en grop: like dårlig.
  const deaf = createState(makeBoard(12, [], [[[0, 1]]]), [{ x: 0, y: 1 }, { x: 5, y: 1 }], ['a', 'b']);
  assert.equal(launch(deaf), 'medium');
  // I samme grop går lyden fritt: 50 - 5 = 45.
  const row = [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1]];
  const along = createState(makeBoard(12, [], [row]), [{ x: 0, y: 1 }, { x: 5, y: 1 }], ['a', 'b']);
  assert.equal(launch(along), 'strong');
  // Aktiv sonar finner den som ligger i gropa som vanlig.
  const ping = createState(makeBoard(12, [], [[[5, 1]]]), [{ x: 0, y: 1 }, { x: 5, y: 1 }], ['a', 'b']);
  const ev = resolveRound(ping, { a: { action: { type: 'focus', x: 5, y: 1 } } }, fixedRng());
  assert.equal(ev.focus.a.found, true);
});

test('genererte brett er sammenhengende og har plass til alle', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const rng = makeRng(seed);
    const board = generateBoard(4, rng);
    assert.equal(board.size, 14);
    const spawns = pickSpawns(board, 4, rng);
    assert.equal(spawns.length, 4);
    for (const s of spawns) assert.equal(board.rocks.has(`${s.x},${s.y}`) || board.pits.has(`${s.x},${s.y}`), false);
    assert.ok(board.trenches.length <= 2);
    for (const cells of board.trenches) {
      assert.ok(cells.length >= 6);
      cells.forEach(([x, y], i) => {
        assert.equal(board.rocks.has(`${x},${y}`), false);
        if (i) assert.equal(Math.abs(x - cells[i - 1][0]) + Math.abs(y - cells[i - 1][1]), 1, 'rutene henger sammen side mot side');
      });
    }
  }
});

test('én torpedo rammer bare én ubåt selv om to står i samme rute', () => {
  const state = twoSubs({ x: 5, y: 5 }, { x: 5, y: 5 });
  state.torpedoes.push({ id: 1, owner: 'x', x: 5, y: 5, tx: 5, ty: 5, path: [[5, 3], [5, 4], [5, 5]], step: 3, age: 1 });
  const ev = resolveRound(state, {}, fixedRng([0.1])); // direkte treff på den første
  assert.deepEqual(Object.keys(ev.hits), ['a']);
  assert.equal(ev.explosions.length, 1);
  assert.equal(state.subs[1].alive, true);
  assert.equal(state.subs[1].damage, null);
});
