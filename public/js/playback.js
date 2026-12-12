// Spiller av rapporten fra en avgjort runde: animasjoner, lyd og loggbok, i en rekkefølge
// som gjør det mulig å følge med på hva som skjedde.
import { play } from './audio.js';
import { cellName, SUNK_CAUSE } from './texts.js';
import { angleDiff, compassOf } from '/shared/sonar.js';
import { bearingCentre } from './scene/bearings.js';

async function playMovement(game, report) {
  const { world, hud } = game;
  const { reveal } = report;
  const tracks = reveal ? reveal.tracks : report.torpedoTracks;
  const tasks = tracks.map((track) => world.moveTorpedo(track, track.owner === game.you));
  // Tilskuere ser alle ubåter kjøre. Levende spillere hører andres torpedoer bare som peilinger.
  for (const [id, move] of Object.entries(reveal?.moves ?? {})) tasks.push(world.moveOther(id, move));
  if (report.action === 'fire') play('launch', 0.7);
  if (report.move?.path.length) {
    play('engine', 0.3);
    tasks.push(world.moveSub(report.move));
  }
  await Promise.all(tasks);
  if (report.move?.bumped) {
    play('bump', 0.8);
    hud.log('Vi kjørte rett i noe hardt. Full stopp.', 'bad');
  }
  for (const track of report.torpedoTracks) {
    if (track.end === 'spent') hud.log('En av torpedoene våre gikk tom for drivstoff og sank.');
  }
}

function ownHit(game, report) {
  const { world, hud } = game;
  world.stage.shake = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 0.9;
  play('hull_hit', 0.9);
  const messages = {
    direct: 'Direkte treff. Vann overalt. Det var det.',
    indirect: 'Vi er truffet! Skroget lekker. Reparer to ganger innen tre runder, ellers synker vi.',
    collision: `KRASJ! Vi kolliderte med en annen ubåt i ${cellName(report.collision?.x, report.collision?.y)}. Skroget lekker, reparer to ganger innen tre runder.`,
  };
  hud.log(messages[report.hit], 'bad');
  if (report.collision) game.contacts.push({ x: report.collision.x, y: report.collision.y, round: report.round });
}

async function playSinking(game, s) {
  play('sinking', 0.8);
  const sinking = game.world.sink(s.id, s.x, s.y);
  const mine = s.id === game.you;
  game.hud.log(mine
    ? `Vi ${SUNK_CAUSE[s.cause]}. Takk for innsatsen, mannskap.`
    : `${game.playerName(s.id)} ${SUNK_CAUSE[s.cause]} ved ${cellName(s.x, s.y)}.`, mine ? 'bad' : 'good');
  await sinking;
}

// Hver eksplosjon spilles av for seg, med treffet og en eventuell synking rett etter, slik at
// rekkefølgen på skjermen og i loggen er den samme som i runden.
async function playExplosions(game, report, sunkLeft) {
  const { world, hud } = game;
  let hitShown = false;
  for (const e of report.explosions) {
    play('explosion', e.onMe ? 1 : 0.7);
    game.booms.push({ x: e.x, y: e.y, round: report.round });
    const where = cellName(e.x, e.y);
    if (e.kind === 'rock') {
      hud.log(e.mine ? `Torpedoen vår sprengte et fjell ved ${where}.` : `En torpedo eksploderte mot fjell ved ${where}.`);
    } else if (!e.onMe) {
      hud.log(e.mine ? `TREFF! Torpedoen vår traff en ubåt ved ${where}.` : `En ubåt ble truffet ved ${where}.`, e.mine ? 'good' : 'sonar');
    }
    await world.effects.explosion(e.x, e.y);
    if (e.kind !== 'hit') continue;
    if (e.onMe && report.hit && report.hit !== 'collision') {
      ownHit(game, report);
      hitShown = true;
    }
    const victim = sunkLeft.findIndex((s) => s.x === e.x && s.y === e.y && (s.cause === 'direct' || s.cause === 'second'));
    if (victim >= 0) await playSinking(game, sunkLeft.splice(victim, 1)[0]);
  }
  if (report.hit && !hitShown) ownHit(game, report);
}

async function playSinkings(game, report, sunkLeft) {
  const { hud } = game;
  for (const s of sunkLeft) await playSinking(game, s);
  if (report.repair?.done) {
    play('repair', 0.7);
    hud.log('Skroget er tett igjen. Godt jobbet.', 'good');
  } else if (report.repair) {
    if (report.action === 'repair') play('repair', 0.7);
    hud.log(`Reparasjon ${report.repair.repairs} av 2 utført. ${report.repair.left} runder igjen.`, 'bad');
  }
}

function playPing(game, report) {
  const { world, hud } = game;
  const { markers, effects } = world;
  const { focus } = report;
  const [px, py] = report.move?.path.at(-1) ?? [game.view.me.x, game.view.me.y];
  const where = compassOf(focus.angle);
  markers.set('shadow', focus.hidden);
  markers.set('focusMiss', focus.cells);
  play('ping', 0.8);
  effects.ping(px, py, '#58d6ff', 6);
  if (!focus.found) hud.log(`Aktiv sonar mot ${where}: tomt.`, 'sonar');
  for (const [x, y] of focus.positions) {
    game.contacts.push({ x, y, round: report.round });
    effects.ping(x, y, '#ffb347');
    hud.log(`Aktiv sonar: ubåt nøyaktig i ${cellName(x, y)}!`, 'sonar');
  }
  if (focus.hidden.length) hud.log('Deler av sektoren ligger i sonarskygge, bak fjell eller rett bak oss.');
}

// "i retning NØ, ca. 6 ruter unna"
function describeBearing(b) {
  const where = `i retning ${compassOf(b.angle)}`;
  if (!b.range) return where;
  const d = Math.max(1, Math.round((b.range[0] + b.range[1]) / 2));
  return `${where}, ca. ${d} ${d === 1 ? 'rute' : 'ruter'} unna`;
}

// Står peilingen på en torpedo stille mens den kommer nærmere, er den på vei rett mot oss.
function closingIn(game, b, round) {
  const before = game.bearings.find((p) => p.kind === 'torpedo' && p.label === b.label && p.round === round - 1);
  if (!before?.range || !b.range) return false;
  return angleDiff(before.angle, b.angle) <= 12 && b.range[1] < before.range[1];
}

function logBearing(game, b, round) {
  const { hud } = game;
  const where = describeBearing(b);
  if (b.kind === 'ping') {
    if (b.lit) hud.log(`Vi er pinget ${where}. De vet hvor vi er!`, 'bad');
    else hud.log(`Noen pinget ${where}.`, 'sonar');
  } else if (b.kind === 'launch') {
    hud.log(`Utskyting hørt ${where}${b.label ? ` (kontakt ${b.label})` : ''}!`, 'sonar');
  } else if (b.kind === 'torpedo') {
    hud.log(`Torpedo ${b.label} ${where}.`, 'sonar');
    if (closingIn(game, b, round)) hud.log(`Peilingen på ${b.label} står stille og lyden øker. Den kommer mot oss!`, 'bad');
  } else if (b.strength !== 'weak') {
    hud.log(`Sonar: ${b.label ? `kontakt ${b.label}` : 'kontakt'} ${where}.`, 'sonar');
  }
}

async function playSonar(game, report) {
  const { world, hud } = game;
  const { markers, effects } = world;
  for (const name of ['shadow', 'focusHit', 'focusMiss']) markers.set(name, []);
  if (report.focus) playPing(game, report);
  const bearings = report.bearings ?? [];
  for (const b of bearings) logBearing(game, b, report.round);
  // Svake peilinger samles på én linje, ellers drukner loggen.
  const faint = bearings.filter((b) => b.kind === 'sub' && b.strength === 'weak');
  if (faint.length) hud.log(`Sonar: svak lyd i retning ${[...new Set(faint.map((b) => compassOf(b.angle)))].join(', ')}.`, 'sonar');
  for (const b of bearings) {
    game.bearings.push({ ...b, round: report.round });
    if (b.range) {
      const p = bearingCentre(b);
      effects.ping(p.x, p.y, b.kind === 'torpedo' ? '#ff6a5a' : b.kind === 'ping' ? '#58d6ff' : '#ffb347');
    }
  }
  if (bearings.some((b) => b.kind === 'launch')) play('launch_far', 0.5);
  if (bearings.some((b) => b.kind !== 'torpedo' && b.strength !== 'weak')) play('contact', 0.7);
  await effects.wait(0.35);
}

// Én linje per senkning, for eksempel "R 31: Admiral Lekk ble torpedert av Levin".
function summaryLines(game, over) {
  const subject = (id) => (id === game.you ? 'Du' : game.playerName(id));
  const object = (id) => (id === game.you ? 'deg' : game.playerName(id));
  const phrase = ({ cause, by }) => {
    if (by == null) return cause === 'flooding' ? 'rakk ikke å reparere og sank' : SUNK_CAUSE[cause];
    return {
      direct: `ble torpedert av ${object(by)}`,
      second: `ble torpedert for andre gang, av ${object(by)}`,
      flooding: `rakk ikke å reparere etter treff fra ${object(by)}`,
      collision: `kolliderte med ${object(by)} med skadet skrog og sank`,
    }[cause];
  };
  const lines = (over.history ?? []).map((s) => `R ${s.round}: ${subject(s.id)} ${phrase(s)}.`);
  const repairs = Object.entries(over.repairs ?? {})
    .filter(([, count]) => count > 0)
    .map(([id, count]) => `${id === game.you ? 'du' : game.playerName(id)} ${count}`);
  if (repairs.length) lines.push({ text: `Reparasjoner: ${repairs.join(', ')}.`, dim: true });
  return lines;
}

export function showGameOver(game, over) {
  const { hud } = game;
  game.over = true;
  hud.showOrders(false);
  game.stage.bottomInset = 0;
  const lines = summaryLines(game, over);
  if (over.winner === game.you) {
    play('victory', 0.7);
    hud.showBanner('Seier!', 'Du er den siste ubåten som flyter. Sånn noenlunde.', true, lines, 'victory');
  } else if (over.winner) {
    play('defeat', 0.7);
    hud.showBanner('Senket', `${game.playerName(over.winner)} vant. Havbunnen er i det minste rolig.`, true, lines, 'defeat');
  } else {
    play('defeat', 0.7);
    hud.showBanner('Uavgjort', 'Alle sank. Ingen vant. Typisk.', true, lines, 'draw');
  }
}

export async function playRound(game, msg) {
  const { report, view } = msg;
  const wasAlive = game.view.me.alive;
  game.reportRound = report.round;
  game.submitted = [];
  game.refreshPlayers();
  game.hud.logRound(report.round);
  game.hud.setLocked(true);
  game.world.showGhost(game.view.me, null);
  game.world.markers.clearSelection();
  await playMovement(game, report);
  const sunkLeft = [...report.sunk]; // senkninger som ikke er spilt av ennå
  await playExplosions(game, report, sunkLeft);
  await playSinkings(game, report, sunkLeft);
  if (wasAlive && view.me.alive) await playSonar(game, report);
  game.view = view;
  game.applyView();
  if (wasAlive && !view.me.alive && !msg.over) {
    const isHost = game.players.find((p) => p.id === game.you)?.host ?? false;
    game.hud.showBanner('Senket', 'Du følger resten av spillet som tilskuer og ser hele kartet.', isHost, [], 'defeat');
  }
  if (msg.over) showGameOver(game, msg.over);
  game.beginRound();
  game.saveMemory();
}
