// Pikselteksturer for ubåtene: platefuger, nagler, sveisede lapper og rustrenner. Tegnes i lyse
// gråtoner, slik at spillerfargen i materialet gir fargen. Lappene trekkes fra fargen, så hver
// ubåt får sitt eget lappeteppe, men den samme ubåten ser lik ut hos alle.
import { makeRng } from '/shared/rng.js';
import { pixelTexture } from './textures.js';

const W = 64; // rundt skroget (u). Kapselen ligger på siden: toppen er midt i, bunnen i kantene.
const H = 48; // langs skroget (v), fra hekk til baug
const TOP = W / 2;

const BASE = ['#ececec', '#e2e2e2', '#f4f4f4'];
const SEAM = '#9c9c9c';
const RIVET = '#c4c4c4';
const RIVET_LIT = '#ffffff';
const BELLY = ['#8c8c8c', '#848484', '#939393']; // mørk bunnfarge under vannlinjen
const RUST = ['#b4683e', '#9c5434', '#c98250', '#7e4428'];
const PATCH = ['#d6d6d6', '#fbfbfb', '#c9c9c9'];

const px = (ctx, x, y, fill) => {
  ctx.fillStyle = fill;
  ctx.fillRect(((x % W) + W) % W, y, 1, 1); // går rundt skroget uten søm
};

function seedOf(text) {
  let h = 2166136261;
  for (const ch of String(text)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

// Ubåter lages på nytt ofte (kontakter, vrak), så hver tekstur tegnes bare én gang per farge.
const cache = new Map();
// Tømmes ved hvert nytt spill, så en tekstur som skulle ha gått tapt, aldri overlever til neste spill.
export function clearSubTextures() {
  for (const texture of cache.values()) texture.dispose();
  cache.clear();
}

function cached(name, key, wreck, draw) {
  const id = `${name}:${key}:${wreck}`;
  if (!cache.has(id)) cache.set(id, draw());
  return cache.get(id);
}

// Avstand rundt skroget fra toppen, 0 på toppen og 1 helt nede på bunnen.
const fromTop = (x) => Math.abs((((x - TOP) % W) + W + W / 2) % W - W / 2) / (W / 2);

export function hullTexture(key, wreck = false) {
  return cached('hull', key, wreck, () => drawHull(key, wreck));
}

export function towerTexture(key, wreck = false) {
  return cached('tower', key, wreck, () => drawTower(key, wreck));
}

function drawHull(key, wreck) {
  const rng = makeRng(seedOf(key) ^ (wreck ? 0x77 : 0));
  return pixelTexture(W, H, (ctx) => {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const down = fromTop(x);
        const belly = down > 0.72;
        const tones = belly ? BELLY : BASE;
        px(ctx, x, y, tones[(x * 7 + y * 13 + ((x * y) % 5)) % 3 === 0 ? rng.int(3) : 0]);
      }
    }
    // Vannlinje: en tynn mørk stripe mellom skrogfargen og bunnfargen.
    for (let y = 0; y < H; y++) {
      px(ctx, TOP + 23, y, SEAM);
      px(ctx, TOP - 23, y, SEAM);
    }
    // Ringfuger rundt skroget og langsgående fuger, med nagler langs hver fuge.
    for (let y = 6; y < H - 3; y += 9) {
      for (let x = 0; x < W; x++) {
        px(ctx, x, y, SEAM);
        if (x % 3 === 0) px(ctx, x, y - 1, RIVET);
        if (x % 3 === 0 && fromTop(x) < 0.4) px(ctx, x, y + 1, RIVET_LIT);
      }
    }
    for (const x of [TOP - 12, TOP + 12, TOP + 28]) {
      for (let y = 0; y < H; y++) {
        px(ctx, x, y, SEAM);
        if (y % 3 === 1) px(ctx, x + 1, y, RIVET);
      }
    }
    // Sveisede lapper over gamle hull: litt annen tone, mørk sveisesøm og en nagle i hvert hjørne.
    const patches = (wreck ? 7 : 3) + rng.int(3);
    for (let i = 0; i < patches; i++) {
      const w = 5 + rng.int(7);
      const h = 4 + rng.int(6);
      const x0 = TOP - 20 + rng.int(40 - w);
      const y0 = 2 + rng.int(H - h - 4);
      const tone = rng.pick(PATCH);
      for (let y = y0; y < y0 + h; y++) {
        for (let x = x0; x < x0 + w; x++) {
          const border = y === y0 || x === x0 || y === y0 + h - 1 || x === x0 + w - 1;
          px(ctx, x, y, border ? SEAM : tone);
        }
      }
      for (const [cx, cy] of [[x0 + 1, y0 + 1], [x0 + w - 2, y0 + 1], [x0 + 1, y0 + h - 2], [x0 + w - 2, y0 + h - 2]]) {
        px(ctx, cx, cy, RIVET_LIT);
      }
    }
    // Rust: flekker ved nagler og fuger, og renner som går nedover sidene fra toppen.
    const streaks = (wreck ? 22 : 9) + rng.int(5);
    for (let i = 0; i < streaks; i++) {
      const side = rng.chance(0.5) ? 1 : -1;
      let x = TOP + side * (2 + rng.int(16));
      const y = rng.int(H);
      const length = 3 + rng.int(wreck ? 12 : 7);
      px(ctx, x, y, RUST[3]);
      for (let k = 0; k < length; k++) {
        x += side;
        if (rng.chance(0.75)) px(ctx, x, y, rng.pick(RUST));
        if (rng.chance(0.2)) px(ctx, x, y + (rng.chance(0.5) ? 1 : -1), RUST[0]);
      }
    }
    for (let i = 0; i < (wreck ? 40 : 14); i++) px(ctx, rng.int(W), rng.int(H), rng.pick(RUST));
  }, true);
}

// Tårnet: platekanter, naglerader og en luke. Brukes på alle sidene av boksen.
function drawTower(key, wreck) {
  const rng = makeRng(seedOf(key) ^ 0x51);
  return pixelTexture(16, 16, (ctx) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const edge = x === 0 || y === 0 || x === 15 || y === 15;
        px(ctx, x, y, edge ? SEAM : BASE[(x + y * 3) % 7 === 0 ? 1 : 0]);
        if (!edge && (x === 1 || y === 1 || x === 14 || y === 14) && (x + y) % 3 === 0) px(ctx, x, y, RIVET);
      }
    }
    for (let y = 4; y < 11; y++) for (let x = 5; x < 11; x++) px(ctx, x, y, y === 4 || x === 5 ? SEAM : '#d8d8d8');
    px(ctx, 9, 7, RIVET_LIT);
    for (let i = 0; i < (wreck ? 18 : 5); i++) {
      const x = rng.int(16);
      let y = rng.int(8);
      for (let k = 0; k < 2 + rng.int(4); k++) px(ctx, x, y++, rng.pick(RUST));
    }
  }, true);
}

// Piratflagg: hodeskalle og knokler på svart. Vrakets flagg er falmet og fillete.
const SKULL = [
  '............',
  '....XXXX....',
  '...XXXXXX...',
  '...X..X..X..',
  '...XXXXXX...',
  '....X.X.X...',
  '.X........X.',
  '..XX....XX..',
  '....XXXX....',
  '..XX....XX..',
];
export function flagTexture(wreck = false) {
  return cached('flag', '', wreck, () => pixelTexture(12, 10, (ctx) => {
    ctx.fillStyle = wreck ? '#3a3a3a' : '#141414';
    ctx.fillRect(0, 0, 12, 10);
    SKULL.forEach((row, y) => [...row].forEach((c, x) => {
      if (c === 'X') px(ctx, x, y, wreck ? '#8a8a80' : '#f2f2ea');
      else if (wreck && x > 8 && (x + y) % 3 === 0) ctx.clearRect(x, y, 1, 1);
    }));
  }));
}
