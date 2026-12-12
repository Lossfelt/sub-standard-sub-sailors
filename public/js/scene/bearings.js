// Peilinger tegnet som på et plottebord: en svak peiling er en stiplet strek fra egen ubåt i
// retningen lyden kom fra, en peiling med avstand er en hul ellipse rundt området der kontakten
// trolig er. Ellipsen er lang på tvers av peilingen (retningen er usikker) og kort langs den
// (avstandsbåndet). Brettets x er verdens x og brettets y er verdens z.
import * as THREE from 'three';

const HEIGHT = 0.035;
const DASH = 0.32;
const GAP = 0.22;
const LINE_WIDTH = 0.07;
const RING_WIDTH = 0.08;

// Firkant (to trekanter) mellom fire punkter i xz-planet.
function pushQuad(out, a, b, c, d) {
  for (const [x, z] of [a, b, c, a, c, d]) out.push(x, HEIGHT, z);
}

function geometryOf(positions) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geometry;
}

// Hvor langt strålen fra (x, y) i retning (dx, dy) går før den forlater brettet.
function reach(size, x, y, dx, dy) {
  const lo = -0.5;
  const hi = size - 0.5;
  let t = Infinity;
  if (dx > 0) t = Math.min(t, (hi - x) / dx);
  if (dx < 0) t = Math.min(t, (lo - x) / dx);
  if (dy > 0) t = Math.min(t, (hi - y) / dy);
  if (dy < 0) t = Math.min(t, (lo - y) / dy);
  return t;
}

// Stiplet strek fra kanten av egen rute og ut til brettkanten.
function dashedRay(size, ox, oy, angle) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const nx = -dy * (LINE_WIDTH / 2);
  const ny = dx * (LINE_WIDTH / 2);
  const end = reach(size, ox, oy, dx, dy);
  const positions = [];
  for (let t = 0.6; t < end; t += DASH + GAP) {
    const t2 = Math.min(end, t + DASH);
    const [ax, ay, bx, by] = [ox + dx * t, oy + dy * t, ox + dx * t2, oy + dy * t2];
    pushQuad(positions, [ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]);
  }
  return geometryOf(positions);
}

// Punkt på en ellipse med halvakser a (langs peilingen) og b (på tvers), dreid med vinkelen.
function ellipsePoint(cx, cy, a, b, angle, t) {
  const u = Math.cos(t) * a;
  const v = Math.sin(t) * b;
  return [cx + u * Math.cos(angle) - v * Math.sin(angle), cy + u * Math.sin(angle) + v * Math.cos(angle)];
}

// Hul ellipse med jevn tykkelse, og en svak fyll inni.
function ellipse(cx, cy, a, b, angle) {
  const ring = [];
  const fill = [];
  const n = 48;
  for (let i = 0; i < n; i++) {
    const [t1, t2] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
    const outer1 = ellipsePoint(cx, cy, a, b, angle, t1);
    const outer2 = ellipsePoint(cx, cy, a, b, angle, t2);
    const inner1 = ellipsePoint(cx, cy, a - RING_WIDTH, b - RING_WIDTH, angle, t1);
    const inner2 = ellipsePoint(cx, cy, a - RING_WIDTH, b - RING_WIDTH, angle, t2);
    pushQuad(ring, outer1, outer2, inner2, inner1);
    for (const [x, z] of [[cx, cy], inner1, inner2]) fill.push(x, HEIGHT - 0.005, z);
  }
  return { ring: geometryOf(ring), fill: geometryOf(fill) };
}

export class BearingMarks {
  constructor(stage) {
    this.stage = stage;
    this.group = new THREE.Group();
    stage.scene.add(this.group);
  }

  clear() {
    for (const mesh of [...this.group.children]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.removeFromParent();
    }
  }

  add(geometry, color, opacity) {
    const material = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 2;
    this.group.add(mesh);
  }

  // list: { b (peiling), color, opacity }. Tegnes i brettets koordinater, forskjøvet til verden.
  set(list) {
    this.clear();
    const offset = (this.stage.boardSize - 1) / 2;
    this.group.position.set(-offset, 0, -offset);
    for (const { b, color, opacity } of list) {
      const angle = (b.angle * Math.PI) / 180;
      if (!b.range) {
        this.add(dashedRay(this.stage.boardSize, b.x, b.y, angle), color, opacity);
        continue;
      }
      const mid = (b.range[0] + b.range[1]) / 2;
      const along = (b.range[1] - b.range[0]) / 2 + 0.5;
      const across = b.half >= 180 ? along : Math.max(0.6, mid * Math.tan((b.half * Math.PI) / 180) + 0.5);
      const cx = b.x + Math.cos(angle) * (b.half >= 180 ? 0 : mid);
      const cy = b.y + Math.sin(angle) * (b.half >= 180 ? 0 : mid);
      const { ring, fill } = ellipse(cx, cy, along, across, angle);
      this.add(ring, color, opacity);
      this.add(fill, color, opacity * 0.18);
    }
  }

  dispose() {
    this.clear();
    this.group.removeFromParent();
  }
}

// Midten av ellipsen, uten avrunding til rute, for etiketten.
export function bearingCentre(b) {
  const mid = b.range ? (b.range[0] + b.range[1]) / 2 : 0;
  const angle = (b.angle * Math.PI) / 180;
  return { x: b.x + Math.cos(angle) * mid, y: b.y + Math.sin(angle) * mid };
}
