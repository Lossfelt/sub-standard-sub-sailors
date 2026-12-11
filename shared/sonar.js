// Peilinger: passiv sonar gir en retning, og ved sterk lyd et avstandsbånd, i stedet for en
// nøyaktig rute. Brukes av regelmotoren, boten og klienten (som tegner kilene).
// Vinkler er i grader på brettet: 0 er øst (x+), 90 er sør (y+).
import { CONFIG } from './config.js';
import {
  key, dist, inBounds, hasLineOfSight, inBaffles, pitDamping, speedOf,
} from './grid.js';

const S = CONFIG.sonar;
const DEG = 180 / Math.PI;
const round1 = (v) => Math.round(v * 10) / 10;

export const angleTo = (dx, dy) => Math.atan2(dy, dx) * DEG;

// Minste forskjell mellom to vinkler, 0 til 180.
export function angleDiff(a, b) {
  const d = Math.abs(((a - b) % 360 + 540) % 360 - 180);
  return d;
}

// Hvor godt listener hører en lyd med denne styrken fra (tx, ty).
export function signalMargin(board, noise, listener, tx, ty) {
  return noise - dist(listener.x, listener.y, tx, ty)
    - pitDamping(board, tx, ty, listener.x, listener.y)
    - S.deafness[speedOf(listener.vx, listener.vy)];
}

export const gradeFor = (margin) => S.grades.find((g) => margin >= g.min) ?? null;

// Om lyden fra (tx, ty) i det hele tatt når fram: fjell og egen propell skygger.
export function canHear(board, listener, tx, ty) {
  return hasLineOfSight(board, listener.x, listener.y, tx, ty)
    && !inBaffles(listener.vx, listener.vy, tx - listener.x, ty - listener.y);
}

// En peiling fra listener mot (tx, ty) med nøyaktigheten til grade. Feilen er tilfeldig, men så
// liten at den sanne posisjonen alltid ligger inni kilen og båndet.
export function makeBearing(listener, tx, ty, grade, rng, extra = {}) {
  const dx = tx - listener.x;
  const dy = ty - listener.y;
  const d = Math.hypot(dx, dy);
  const wobble = () => (rng.next() * 2 - 1) * S.error;
  const bearing = {
    x: listener.x, y: listener.y, strength: grade.name, half: grade.half,
    angle: d ? round1(angleTo(dx, dy) + wobble() * grade.half) : 0, range: null, ...extra,
  };
  if (!d) bearing.half = 180; // rett oppå oss: lyden kommer fra alle kanter
  if (grade.band != null) {
    const mid = d + wobble() * grade.band;
    bearing.range = [round1(Math.max(0, mid - grade.band)), round1(mid + grade.band)];
  }
  return bearing;
}

// Rutene en peiling dekker. Nære ruter tas med litt rausere, ellers blir kilen hullete.
export function bearingCells(board, b) {
  const cells = [];
  for (let y = 0; y < board.size; y++) {
    for (let x = 0; x < board.size; x++) {
      const dx = x - b.x;
      const dy = y - b.y;
      if ((!dx && !dy && b.half < 180) || board.rocks.has(key(x, y))) continue;
      const d = Math.hypot(dx, dy);
      if (b.range && (d < b.range[0] - 0.35 || d > b.range[1] + 0.35)) continue;
      const slack = d ? Math.atan(0.5 / d) * DEG : 180;
      if (angleDiff(angleTo(dx, dy), b.angle) <= b.half + slack * 0.6) cells.push([x, y]);
    }
  }
  return cells;
}

// Et omtrentlig midtpunkt for peilingen, for etiketter, bots og minikart.
export function bearingPoint(board, b, fallback = 6) {
  const d = b.range ? (b.range[0] + b.range[1]) / 2 : fallback;
  const rad = b.angle / DEG;
  const clamp = (v) => Math.min(board.size - 1, Math.max(0, Math.round(v)));
  return { x: clamp(b.x + Math.cos(rad) * d), y: clamp(b.y + Math.sin(rad) * d) };
}

// Sektoren en ping fra (ox, oy) mot (tx, ty) dekker, delt i det som ekkoet når (cells) og det
// som ligger i skygge bak fjell eller i egne baffles (hidden).
export function pingSector(board, sub, tx, ty) {
  const { range, half } = S.ping;
  const angle = angleTo(tx - sub.x, ty - sub.y);
  const cells = [];
  const hidden = [];
  for (let y = sub.y - range; y <= sub.y + range; y++) {
    for (let x = sub.x - range; x <= sub.x + range; x++) {
      const dx = x - sub.x;
      const dy = y - sub.y;
      if (!inBounds(board.size, x, y) || (!dx && !dy) || Math.hypot(dx, dy) > range + 0.5) continue;
      const slack = Math.atan(0.5 / Math.hypot(dx, dy)) * DEG;
      if (angleDiff(angleTo(dx, dy), angle) > half + slack * 0.6) continue;
      const open = !board.rocks.has(key(x, y)) && canHear(board, sub, x, y);
      (open ? cells : hidden).push([x, y]);
    }
  }
  return { angle: round1(angle), cells, hidden };
}

// Retningen som kompassord, for loggen.
export function compassOf(angle) {
  const names = ['Ø', 'SØ', 'S', 'SV', 'V', 'NV', 'N', 'NØ'];
  return names[Math.round((((angle % 360) + 360) % 360) / 45) % 8];
}
