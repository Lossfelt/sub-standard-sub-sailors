// Enkle lavpoly-modeller bygget av grunnformer. Pikseleringen i rendereren gjør resten.
import * as THREE from 'three';
import { fx } from './fx.js';
import { hullTexture, towerTexture, flagTexture } from './subtex.js';

function part(geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = !material.transparent;
  return mesh;
}

// Ubåten peker mot +X. variant: 'normal', 'ghost' (gjennomsiktig forhåndsvisning) eller 'wreck'.
export function makeSub(colorHex, variant = 'normal') {
  const ghost = variant === 'ghost';
  const wreck = variant === 'wreck';
  const base = new THREE.Color(colorHex);
  if (wreck) base.lerp(new THREE.Color('#1c2f33'), 0.6);
  const extra = ghost ? { transparent: true, opacity: 0.42, depthWrite: false } : {};
  // Platefuger, nagler, lapper og rust syns først når man zoomer inn. Forhåndsvisningen er blank.
  const textured = fx.texture && !ghost;
  const hullMat = new THREE.MeshLambertMaterial({
    color: base, flatShading: true, ...extra, ...(textured ? { map: hullTexture(colorHex, wreck) } : {}),
  });
  const towerMat = textured
    ? new THREE.MeshLambertMaterial({ color: base, flatShading: true, map: towerTexture(colorHex, wreck) })
    : hullMat;
  const darkMat = new THREE.MeshLambertMaterial({
    color: base.clone().multiplyScalar(0.55), flatShading: true, ...extra,
  });
  const glassMat = new THREE.MeshBasicMaterial({ color: wreck ? '#20353a' : '#9ff1ff', ...extra });

  const group = new THREE.Group();
  group.rotation.order = 'YXZ'; // kurs først, så krenging (x) og stamping (z) i ubåtens egne akser
  const mats = { hullMat, towerMat, darkMat, glassMat, extra, ghost, wreck };
  const propeller = fx.shape ? buildDetailed(group, mats) : buildClassic(group, mats);
  group.scale.setScalar(1.7);
  group.userData.propeller = propeller;
  if (wreck) {
    group.rotation.set(0.5, Math.random() * 6, 0.2);
    group.userData.propeller = null;
  }
  return group;
}

// Den opprinnelige ubåten: kapsel, boks som tårn og kule som baugvindu.
function buildClassic(group, { hullMat, towerMat, darkMat, glassMat }) {
  const propeller = part(new THREE.BoxGeometry(0.03, 0.22, 0.05), darkMat, -0.43, 0, 0);
  const hull = part(new THREE.CapsuleGeometry(0.16, 0.34, 2, 8), hullMat);
  hull.rotation.z = Math.PI / 2;
  group.add(
    hull,
    part(new THREE.BoxGeometry(0.1, 0.3, 0.03), darkMat, -0.34, 0, 0),
    part(new THREE.BoxGeometry(0.1, 0.03, 0.3), darkMat, -0.34, 0, 0),
    propeller,
    part(new THREE.BoxGeometry(0.17, 0.13, 0.13), towerMat, 0.03, 0.19, 0),
    part(new THREE.BoxGeometry(0.035, 0.14, 0.035), darkMat, 0.07, 0.31, 0),
    part(new THREE.SphereGeometry(0.08, 6, 4), glassMat, 0.29, 0.03, 0),
    part(new THREE.SphereGeometry(0.035, 5, 3), glassMat, 0.08, 0.04, 0.155), // koøyer
    part(new THREE.SphereGeometry(0.035, 5, 3), glassMat, 0.08, 0.04, -0.155),
    part(new THREE.BoxGeometry(0.42, 0.03, 0.2), darkMat, -0.02, -0.15, 0), // kjøl
  );
  return propeller;
}

// Dråpeformet skrog dreid fra en profil: (radius, posisjon langs skroget fra hekk til baug).
// Dreies slik at toppen av skroget havner midt i teksturen, som skrogteksturen forventer.
function hullGeometry() {
  const profile = [
    [0.0, -0.44], [0.035, -0.43], [0.075, -0.38], [0.12, -0.29], [0.152, -0.17], [0.165, -0.03],
    [0.165, 0.1], [0.155, 0.2], [0.13, 0.28], [0.095, 0.33], [0.05, 0.36], [0.0, 0.37],
  ];
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 12)
    .rotateZ(-Math.PI / 2)
    .rotateX(Math.PI / 2);
}

// Tårnet: lavt og langstrakt, med skrå forkant og smalere topp.
function sailGeometry() {
  const geometry = new THREE.BoxGeometry(0.22, 0.15, 0.1, 2, 1, 1);
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > 0) {
      pos.setX(i, pos.getX(i) * 0.78 - 0.02);
      pos.setZ(i, pos.getZ(i) * 0.8);
    }
  }
  geometry.computeVertexNormals();
  return geometry;
}

// Et ror som smalner av utover. Ligger i XY-planet, festes ved x = 0 og peker opp.
function finGeometry(length, chord) {
  const shape = new THREE.Shape();
  shape.moveTo(-chord / 2, 0);
  shape.lineTo(chord / 2, 0);
  shape.lineTo(chord * 0.05, length);
  shape.lineTo(-chord / 2, length);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth: 0.018, bevelEnabled: false }).translate(0, 0, -0.009);
}

// Detaljert ubåt: dråpeskrog, tårn med dykkeror, kryssror og propell i ring, koøyer, bøyd
// periskop, lanterne, en påsveiset tank og et lite piratflagg.
function buildDetailed(group, { hullMat, towerMat, darkMat, glassMat, extra, ghost, wreck }) {
  const lampMat = new THREE.MeshBasicMaterial({ color: wreck ? '#2a2a22' : '#ffd27a', ...extra });
  group.add(part(hullGeometry(), hullMat));
  // Baugvindu og tre koøyer på hver side.
  group.add(part(new THREE.SphereGeometry(0.06, 8, 6), glassMat, 0.33, 0.015, 0));
  for (const x of [-0.12, 0.0, 0.12]) {
    for (const side of [1, -1]) group.add(part(new THREE.SphereGeometry(0.026, 6, 4), glassMat, x, 0.04, side * 0.152));
  }
  // Tårn med dykkeror, periskop som bøyer forover, antenne og lanterne foran.
  group.add(part(sailGeometry(), towerMat, 0.05, 0.215, 0));
  group.add(part(new THREE.BoxGeometry(0.06, 0.012, 0.26), darkMat, 0.07, 0.23, 0));
  group.add(part(new THREE.CylinderGeometry(0.012, 0.012, 0.15, 5), darkMat, 0.06, 0.36, 0));
  group.add(part(new THREE.BoxGeometry(0.05, 0.022, 0.022), darkMat, 0.08, 0.43, 0));
  const antenna = part(new THREE.CylinderGeometry(0.006, 0.008, 0.2, 4), darkMat, 0.0, 0.37, 0.025);
  antenna.rotation.z = 0.35; // skjev etter en kollisjon
  group.add(antenna);
  group.add(part(new THREE.BoxGeometry(0.03, 0.03, 0.03), darkMat, 0.135, 0.27, 0));
  group.add(part(new THREE.SphereGeometry(0.018, 5, 4), lampMat, 0.15, 0.27, 0));
  // Piratflagg bak på tårnet.
  group.add(part(new THREE.CylinderGeometry(0.006, 0.006, 0.17, 4), darkMat, -0.03, 0.37, 0));
  if (!ghost) {
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(0.11, 0.07).translate(-0.055, 0, 0), // festet i stanga, så det kan blafre
      new THREE.MeshLambertMaterial({ map: flagTexture(wreck), side: THREE.DoubleSide, alphaTest: 0.5 }),
    );
    flag.position.set(-0.035, 0.415, 0);
    group.add(flag);
    group.userData.flag = flag;
  }
  // Påsveiset trykktank bak tårnet, holdt på plass med to bånd.
  const tank = part(new THREE.CylinderGeometry(0.035, 0.035, 0.15, 7), darkMat, -0.17, 0.165, 0);
  tank.rotation.z = Math.PI / 2;
  group.add(tank);
  for (const x of [-0.22, -0.12]) {
    const band = part(new THREE.TorusGeometry(0.038, 0.007, 3, 8), towerMat, x, 0.165, 0);
    band.rotation.y = Math.PI / 2;
    group.add(band);
  }
  // Dykkeror foran, kryssror bak og propell i en ring.
  for (const side of [1, -1]) {
    const plane = part(finGeometry(0.08, 0.06), darkMat, 0.2, -0.02, side * 0.14);
    plane.rotation.x = side * Math.PI / 2; // peker ut fra skroget
    group.add(plane);
  }
  for (let k = 0; k < 4; k++) {
    const fin = part(finGeometry(0.13, 0.1), darkMat, -0.36, 0, 0);
    fin.rotation.x = (k * Math.PI) / 2;
    group.add(fin);
  }
  const shroud = part(new THREE.TorusGeometry(0.1, 0.014, 4, 12), darkMat, -0.43, 0, 0);
  shroud.rotation.y = Math.PI / 2;
  group.add(shroud);
  const propeller = new THREE.Group();
  propeller.position.set(-0.45, 0, 0);
  for (let k = 0; k < 3; k++) {
    const blade = part(new THREE.BoxGeometry(0.012, 0.085, 0.035), towerMat, 0, 0, 0);
    blade.geometry.translate(0, 0.045, 0);
    blade.rotation.x = (k * Math.PI * 2) / 3;
    blade.rotation.y = 0.4; // vridde blader
    propeller.add(blade);
  }
  group.add(propeller);
  return propeller;
}

export function makeTorpedo() {
  const group = new THREE.Group();
  const body = part(
    new THREE.CapsuleGeometry(0.05, 0.22, 2, 6),
    new THREE.MeshLambertMaterial({ color: '#d5dde2', flatShading: true }),
  );
  body.rotation.z = Math.PI / 2;
  // Rund rød nese foran og korsformede finner bak, slik at man ser hvilken vei den går.
  const nose = part(new THREE.SphereGeometry(0.06, 6, 4), new THREE.MeshBasicMaterial({ color: '#ff5340' }), 0.15, 0, 0);
  const finMat = new THREE.MeshLambertMaterial({ color: '#5a6870' });
  group.add(
    body,
    nose,
    part(new THREE.BoxGeometry(0.06, 0.2, 0.02), finMat, -0.17, 0, 0),
    part(new THREE.BoxGeometry(0.06, 0.02, 0.2), finMat, -0.17, 0, 0),
  );
  group.scale.setScalar(1.9);
  return group;
}

// Lyskaster foran baugen: varmt lys som treffer bunnen under ubåten.
export function addHeadlight(sub) {
  const lamp = new THREE.PointLight('#ffe2a0', 2.4, 3.4, 1.4);
  lamp.position.set(0.3, -0.12, 0);
  sub.add(lamp);
  if (fx.beam) sub.add(makeBeam(lamp.position));
  return lamp;
}

// Synlig lyskjegle skrått ned og fram fra lampen, sterkest nærmest lampen. Legger til lys og
// skriver ikke dybde, så den verken skjuler noe eller får kontur.
const BEAM_LENGTH = 0.5;
function makeBeam(from) {
  const geometry = new THREE.ConeGeometry(0.17, BEAM_LENGTH, 12, 1, true).translate(0, -BEAM_LENGTH / 2, 0);
  const material = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color('#ffe2a0') } },
    vertexShader: `
      varying float vNear;
      void main() {
        vNear = uv.y; // 1 ved lampen, 0 ytterst
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      varying float vNear;
      void main() { gl_FragColor = vec4(uColor * pow(vNear, 1.6) * 0.32, 1.0); }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(geometry, material);
  beam.position.copy(from);
  beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(1, -0.55, 0).normalize());
  return beam;
}

// Snur en modell slik at den peker i rutenettretningen (dx, dy).
export function setHeading(object, dx, dy) {
  if (dx === 0 && dy === 0) return;
  object.rotation.y = Math.atan2(-dy, dx);
}

export function disposeObject(object) {
  object.traverse((obj) => {
    obj.geometry?.dispose();
    for (const m of [].concat(obj.material ?? [])) m.dispose();
  });
  object.removeFromParent();
}
