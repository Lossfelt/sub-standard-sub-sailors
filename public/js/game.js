// Spillkontrolleren på klienten: holder styr på hva spilleren vet, bygger ordren
// for runden og sender den til serveren.
import { CONFIG, DIRS } from '/shared/config.js';
import { makeBoard } from '/shared/board.js';
import {
  accelerate, moveSub, canTarget, dist, linePath, inBounds, key, inBaffles, noiseOf, inPit, speedOf,
} from '/shared/grid.js';
import { bearingCells, bearingPoint, pingSector } from '/shared/sonar.js';
import { attachInput } from './scene/input.js';
import { World } from './world.js';
import { play } from './audio.js';
import { cellName, COMPASS, describeSpeed } from './texts.js';
import { playRound, showGameOver } from './playback.js';

// Farge og lysstyrke per peiling. Lysene legges sammen der kilene krysser hverandre.
const BEARING_COLOR = { sub: '#ffb347', launch: '#ffb347', torpedo: '#ff5340', ping: '#58d6ff' };
const BEARING_LIGHT = { strong: 0.5, medium: 0.34, weak: 0.18, ping: 0.55 };
const LAUNCH_TEXT = 'Skudd';

const HINTS = {
  listen: 'Lytter passivt etter alle ubåter.',
  repair: 'Reparerer skroget. Det bråker litt.',
};

export class Game {
  constructor(stage, hud, net) {
    this.stage = stage;
    this.hud = hud;
    this.net = net;
    this.world = null;
    attachInput(stage, { onCell: (c) => this.onCell(c), onHover: (c) => this.onHover(c) });
    stage.onFrame((dt, time) => this.world?.frame(dt, time));
  }

  start(msg) {
    this.stop();
    this.you = msg.you;
    this.players = msg.players;
    this.board = makeBoard(msg.board.size, msg.board.rocks, msg.board.trenches ?? []);
    this.world = new World(this.stage, this.board, msg.seed, msg.players, msg.you);
    this.view = msg.view;
    this.submitted = msg.submitted;
    this.contacts = []; // { x, y, round }
    this.bearings = []; // peilingene fra rapportene, med runden de ble tatt
    this.booms = []; // { x, y, round }
    this.over = false;
    this.queue = Promise.resolve();
    this.backlog = 0;
    this.cursor = null;
    this.memoryKey = `ssss-memory-${msg.seed}`;
    this.playedRound = 0; // siste runde som er ferdig avspilt i denne nettleseren
    this.hud.hideBanner();
    if (!this.loadMemory()) {
      this.hud.clearLog();
      this.hud.log(`Brettet er ${this.board.size} × ${this.board.size} ruter. Dra i brettet for å flytte utsnittet, rull for å zoome.`);
      const pits = this.board.trenches.length;
      if (pits) this.hud.log(`Brettet har ${pits === 1 ? 'en lang grop' : 'to lange groper'}. I en grop høres du dårligere, men du hører også dårligere selv. Langs samme grop går lyden fritt.`);
      this.hud.log('God jakt, kaptein.');
    }
    this.applyView();
    // Kom siste runde aldri ferdig avspilt her (f.eks. fordi telefonen sovnet), spilles den av
    // i hurtigfart nå, slik at kontakter og logg fra den ikke går tapt.
    const missed = msg.lastReport && msg.lastReport.round > this.playedRound ? msg.lastReport : null;
    const sunkNow = new Set((missed?.sunk ?? []).map((w) => w.id));
    for (const w of msg.wrecks ?? []) if (!sunkNow.has(w.id)) this.world.addWreck(w.id, w.x, w.y);
    if (missed) {
      this.beginRound();
      this.onRound({ report: missed, view: msg.view, over: msg.over }, true);
      return;
    }
    this.beginRound();
    if (msg.over) showGameOver(this, msg.over);
  }

  // Det spilleren har hørt og sett finnes bare i nettleseren. Det lagres per spill, slik at
  // logg og kontakter overlever gjenoppkobling og sideoppfrisking.
  saveMemory() {
    try {
      this.playedRound = this.view.round;
      const memory = {
        round: this.playedRound, contacts: this.contacts, bearings: this.bearings, booms: this.booms, log: this.hud.entries,
      };
      sessionStorage.setItem(this.memoryKey, JSON.stringify(memory));
    } catch { /* uten lagring mister man bare historikken ved gjenoppkobling */ }
  }

  loadMemory() {
    try {
      const memory = JSON.parse(sessionStorage.getItem(this.memoryKey));
      if (!memory) return false;
      this.playedRound = memory.round;
      this.contacts = memory.contacts;
      this.bearings = memory.bearings ?? [];
      this.booms = memory.booms;
      this.hud.restoreLog(memory.log);
      return true;
    } catch {
      return false;
    }
  }

  stop() {
    this.world?.dispose();
    this.world = null;
  }

  playerName(id) {
    return this.players.find((p) => p.id === id)?.name ?? 'Ukjent';
  }

  // Oppdaterer scenen og HUD-en til å stemme med siste visning fra serveren.
  applyView() {
    const { view, world, hud } = this;
    const { me } = view;
    world.placeSub(me);
    world.syncTorpedoes(view.reveal?.torpedoes ?? view.torpedoes);
    world.syncOthers(view.reveal);
    world.markers.set('own', me.alive ? [[me.x, me.y]] : []);
    const memory = CONFIG.contactMemory;
    this.contacts = this.contacts.filter((c) => view.round - c.round <= memory);
    world.markers.setContacts(this.contacts.map((c) => {
      const age = view.round - c.round;
      return { x: c.x, y: c.y, age, fade: age / (memory + 1) };
    }));
    this.showBearings();
    this.booms = this.booms.filter((b) => view.round - b.round < 2);
    world.markers.set('boom', this.booms.map((b) => [b.x, b.y]));
    hud.setRound(view.round + 1);
    hud.setHull(me);
    hud.setClock(view.timeLeft);
    this.refreshPlayers();
  }

  // Peilinger på ubåter blekner over noen runder. Torpedoer flytter seg så fort at bare
  // ferske peilinger på dem er til nytte.
  showBearings() {
    const { round } = this.view;
    const memory = CONFIG.sonar.memory;
    this.bearings = this.bearings.filter((b) => round - b.round < (b.kind === 'torpedo' ? 1 : memory));
    const cells = [];
    const labels = [];
    const named = new Set(); // bare den nyeste etiketten per kontakt, ellers flyter de over hverandre
    for (const b of [...this.bearings].reverse()) {
      const age = round - b.round;
      const fade = 1 - age / memory;
      const light = BEARING_LIGHT[b.strength] * fade;
      for (const [x, y] of bearingCells(this.board, b)) cells.push([x, y, BEARING_COLOR[b.kind], light]);
      const text = b.kind === 'ping' ? 'Ping' : b.label ?? (b.kind === 'launch' ? LAUNCH_TEXT : null);
      if (text && b.range && !(b.label && named.has(b.label))) {
        if (b.label) named.add(b.label);
        labels.push({
          ...bearingPoint(this.board, b), kind: b.kind, text: age ? `${text} -${age}` : text, opacity: Math.max(0.35, fade),
        });
      }
    }
    this.world.markers.setBearings(cells, labels);
  }

  refreshPlayers() {
    this.hud.setPlayers(this.players, this.view.alive, this.submitted, this.you);
  }

  beginRound() {
    const { me } = this.view;
    this.order = { accel: null, action: { type: me.damage ? 'repair' : 'listen' } };
    this.sent = this.submitted.includes(this.you);
    this.hud.showOrders(me.alive && !this.over);
    this.stage.bottomInset = this.hud.bottomInset();
    this.refreshOrders();
  }

  slotFor(dir) {
    return this.stage.screenSlot(DIRS[dir].dx, DIRS[dir].dy);
  }

  needsCell() {
    const { type, x } = this.order.action;
    return (type === 'focus' || type === 'fire') && x == null;
  }

  // Tegner alt som avhenger av ordren under arbeid: knapper, forhåndsvisning og markeringer.
  refreshOrders() {
    const { me } = this.view;
    if (!this.world) return;
    const { order, hud, world } = this;
    if (!me.alive || this.over) {
      world.showGhost(me, null);
      world.markers.clearSelection();
      world.markers.set('baffle', []);
      return;
    }
    const v = accelerate(me.vx, me.vy, order.accel);
    const moved = moveSub(this.board, me.x, me.y, v.vx, v.vy);
    world.markers.set('baffle', this.baffleCells(moved));
    const slots = {};
    for (const dir of Object.keys(DIRS)) {
      const a = accelerate(me.vx, me.vy, dir);
      slots[this.slotFor(dir)] = { dir, letter: COMPASS[dir], disabled: a.vx === me.vx && a.vy === me.vy };
    }
    this.slots = slots;
    hud.setPads(slots, order.accel ? this.slotFor(order.accel) : 'hold');
    hud.setAction(order.action.type, !!me.damage);
    // Motoren hoster når den har gått på tomgang en stund, og en grop demper det som høres.
    const coughing = v.vx === 0 && v.vy === 0 && me.idle > 0;
    const damping = inPit(this.board, moved.x, moved.y) ? CONFIG.pits.damping : 0;
    const noise = Math.max(0, noiseOf(v.vx, v.vy, order.action.type, me.idle) - damping);
    const deaf = CONFIG.sonar.deafness[speedOf(moved.vx, moved.vy)];
    const speed = describeSpeed(v.vx, v.vy) + (moved.bumped ? ' (krasj!)' : '') + (deaf ? `, hører -${deaf}` : '');
    hud.setReadout(speed, noise, coughing, damping > 0);
    world.showGhost(me, this.sent ? null : moved);
    this.refreshSelection();
    hud.setLocked(this.sent);
    hud.setSend(!this.sent && !this.needsCell(), this.sent ? 'Venter på de andre ...' : 'Send ordre');
  }

  refreshSelection() {
    const { me, torpedoes } = this.view;
    const { markers } = this.world;
    const { type, x, y } = this.order.action;
    const placed = x != null;
    markers.clearSelection();
    const targets = torpedoes.filter((t) => t.mine).map((t) => [t.tx, t.ty]);
    let hint = HINTS[type];
    if (type === 'focus') {
      if (placed) {
        // Sektoren regnes fra der vi står når runden avgjøres, altså etter flyttet.
        const v = accelerate(me.vx, me.vy, this.order.accel);
        const end = moveSub(this.board, me.x, me.y, v.vx, v.vy);
        const sector = pingSector(this.board, end, x, y);
        markers.set('area', sector.cells);
        markers.set('blocked', sector.hidden);
      }
      hint = placed
        ? `Pinger mot ${cellName(x, y)}. Alt i sektoren blir funnet, men alle innen ${CONFIG.sonar.ping.heard} ruter hører hvor du er.`
        : 'Trykk på en rute i retningen du vil pinge.';
    }
    if (type === 'fire') {
      markers.set('blocked', this.tooClose(me));
      if (placed) {
        targets.push([x, y]);
        const path = linePath(me.x, me.y, x, y);
        const rock = path.findIndex(([px, py]) => this.board.rocks.has(key(px, py)));
        markers.set('path', rock < 0 ? path : path.slice(0, rock));
        hint = rock < 0 ? `Torpedo mot ${cellName(x, y)}.` : 'Advarsel: et fjell står i veien for torpedoen.';
      } else {
        hint = `Trykk på målruten, minst ${CONFIG.torpedo.minRange} ruter unna.`;
      }
    }
    markers.set('target', targets);
    this.hud.setHint(hint);
  }

  // Rutene bak ubåten der vi ikke vil høre noe, ut fra hvor vi ender og farten vi har da.
  baffleCells({ x, y, vx, vy }) {
    const cells = [];
    for (let cy = 0; cy < this.board.size; cy++) {
      for (let cx = 0; cx < this.board.size; cx++) {
        if (inBaffles(vx, vy, cx - x, cy - y)) cells.push([cx, cy]);
      }
    }
    return cells;
  }

  tooClose(me) {
    const cells = [];
    const reach = CONFIG.torpedo.minRange - 1;
    for (let y = me.y - reach; y <= me.y + reach; y++) {
      for (let x = me.x - reach; x <= me.x + reach; x++) {
        if (inBounds(this.board.size, x, y) && dist(me.x, me.y, x, y) > 0) cells.push([x, y]);
      }
    }
    return cells;
  }

  canEdit() {
    return this.world && !this.sent && !this.over && this.view.me.alive;
  }

  onPad(slot) {
    if (!this.canEdit()) return;
    const dir = slot === 'hold' ? null : this.slots[slot].dir;
    this.order.accel = this.order.accel === dir ? null : dir;
    play('click', 0.4);
    this.refreshOrders();
  }

  onAction(type) {
    if (!this.canEdit() || (type === 'repair' && !this.view.me.damage)) return;
    this.order.action = { type };
    play('click', 0.4);
    this.refreshOrders();
  }

  onCell({ x, y }) {
    if (!this.canEdit()) return;
    const { me } = this.view;
    const { type } = this.order.action;
    if (type === 'focus') {
      if (x === me.x && y === me.y) return;
      this.order.action = { type, x, y };
    } else if (type === 'fire') {
      if (!canTarget(this.board, me.x, me.y, x, y)) {
        this.hud.setHint('Dit kan du ikke skyte: for nært, eller et fjell.');
        return;
      }
      this.order.action = { type, x, y };
    } else return;
    play('click', 0.4);
    this.refreshOrders();
  }

  onHover(cell) {
    if (cell) this.cursor = cell;
    this.world?.setHover(cell, cell ? cellName(cell.x, cell.y) : '');
  }

  // Tastaturstyring: flytter rutemarkøren ett steg i en skjermdiagonal (NE, SE, SW, NW).
  moveCursor(slot) {
    if (!this.world) return;
    const dir = Object.keys(DIRS).find((d) => this.slotFor(d) === slot);
    const from = this.cursor ?? this.view.me;
    const clamp = (v) => Math.min(this.board.size - 1, Math.max(0, v));
    this.onHover({ x: clamp(from.x + DIRS[dir].dx), y: clamp(from.y + DIRS[dir].dy) });
  }

  selectCursor() {
    if (this.cursor) this.onCell(this.cursor);
  }

  // Sentrerer og følger egen ubåt. Tilskuere uten ubåt får bare zoomet ut igjen.
  findMe() {
    if (!this.world) return;
    if (this.view.me.alive) this.stage.followPoint(this.world.sub.position);
  }

  rotate(step) {
    this.stage.rotate(step);
    if (this.world) this.refreshOrders();
  }

  send() {
    if (!this.canEdit() || this.needsCell()) return;
    this.net.send({ t: 'orders', accel: this.order.accel, action: this.order.action });
    this.sent = true;
    play('order', 0.5);
    this.refreshOrders();
  }

  onSubmitted(ids) {
    if (!this.world) return;
    this.submitted = ids;
    this.refreshPlayers();
  }

  // Rundene spilles av én om gangen, også når serveren sender dem tett (tilskuermodus).
  onRound(msg, fast = false) {
    if (!this.world) return;
    const { world } = this;
    this.backlog += 1;
    this.queue = this.queue
      .then(() => {
        if (this.world !== world) return null;
        // Ligger avspillingen etter serveren, tas det igjen gradvis, ikke med et hopp som
        // ser ut som teleportering.
        world.effects.speed = fast ? 40 : Math.min(4, 1 + 0.5 * (this.backlog - 1));
        return playRound(this, msg);
      })
      .catch((err) => {
        // Feiler avspillingen, hoppes det rett til serverens fasit, så spillet ikke låser seg.
        console.error('Feil under avspilling av runden:', err);
        if (this.world !== world) return;
        this.view = msg.view;
        this.submitted = [];
        this.applyView();
        if (msg.over) showGameOver(this, msg.over);
        this.beginRound();
      })
      .finally(() => { this.backlog -= 1; });
  }
}
