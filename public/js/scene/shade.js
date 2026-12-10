// Toning lagt inn som farge per hjørne: mørkt nederst der lite lys når ned, lyst øverst, og litt
// tilfeldig mørkere i sprekker. Gir dybde uten flere piksler. Fargen ganges med instansfargen.
import * as THREE from 'three';
import { fx } from './fx.js';

// Om materialene til de tonede formene skal bruke fargen per hjørne. Må stemme med shadeByHeight,
// ellers tegnes formene svarte.
export const shaded = fx.shading;

export function shadeByHeight(geometry, { low = 0.5, high = 1, curve = 1, noise = 0 } = {}) {
  if (!fx.shading) return geometry;
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - min.y) / Math.max(1e-6, max.y - min.y);
    // Støyen regnes fra posisjonen, slik at doble punkter i sømmer får samme tone.
    const hash = Math.sin(pos.getX(i) * 127.1 + pos.getY(i) * 311.7 + pos.getZ(i) * 74.7) * 43758.5;
    const jitter = (hash - Math.floor(hash)) * noise;
    const v = (low + (high - low) * t ** curve) * (1 - jitter);
    colors.set([v, v, v], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}
