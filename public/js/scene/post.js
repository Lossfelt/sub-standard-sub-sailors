// Etterbehandling: scenen tegnes først til en lavoppløst flate, og legges så på skjermen med
// havdyp-bakgrunn, lysstråler ovenfra, vignett og ordnet dithering for pikselkunst-preg.
// Dybden lagres også, slik at alt som står foran noe annet kan få en mørk kontur. Bak brettet kan
// det ligge et bilde av biotopen (public/assets/img/biome-*.webp) i stedet for fargeovergangen.
import * as THREE from 'three';
import { fx } from './fx.js';

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D tScene;
  uniform sampler2D tDepth;
  uniform vec2 uTexel;      // størrelsen på én spillpiksel i uv
  uniform float uDepthRange; // avstanden mellom kameraets nær- og fjernplan, i verdensenheter
  uniform float uEdge;       // hvor stor dybdeforskjell (i verdensenheter) som gir kontur
  uniform float uOutline;    // 0 = av, ellers hvor mørk konturen er
  uniform sampler2D tBackdrop;
  uniform float uBackdrop;   // 0 = fargeovergang, 1 = bildet av biotopen
  uniform vec2 uCover;       // skalering som lar bildet dekke skjermen uten å strekkes
  uniform float uTime;
  uniform float uDither; // 1 gir fullt prikkemønster, lavere gir roligere flater
  varying vec2 vUv;

  // Kompakt 4x4 Bayer-matrise uten oppslagstabell.
  float bayer2(vec2 a) {
    a = floor(a);
    return fract(a.x / 2.0 + a.y * a.y * 0.75);
  }
  float bayer4(vec2 a) {
    return bayer2(0.5 * a) * 0.25 + bayer2(a);
  }

  // Kontur på pikselen nærmest kameraet der dybden hopper. Kameraet er ortografisk, så dybden er
  // lineær og kan regnes om til verdensenheter direkte. Flater som skrår bort gir jevne, små
  // forskjeller fra piksel til piksel og kommer under terskelen.
  float edge() {
    float d = texture2D(tDepth, vUv).r;
    float far = max(
      max(texture2D(tDepth, vUv + vec2(uTexel.x, 0.0)).r, texture2D(tDepth, vUv - vec2(uTexel.x, 0.0)).r),
      max(texture2D(tDepth, vUv + vec2(0.0, uTexel.y)).r, texture2D(tDepth, vUv - vec2(0.0, uTexel.y)).r)
    );
    return step(uEdge, (far - d) * uDepthRange);
  }

  void main() {
    vec4 scene = texture2D(tScene, vUv);
    vec3 lit = uOutline > 0.0 ? scene.rgb * (1.0 - uOutline * edge()) : scene.rgb;

    // Bakgrunn: lysere blått oppe der lyset kommer fra, nesten svart nederst.
    float depth = distance(vUv, vec2(0.5, 1.1));
    vec3 background = mix(vec3(0.030, 0.110, 0.175), vec3(0.004, 0.012, 0.030), smoothstep(0.15, 1.15, depth));
    if (uBackdrop > 0.0) {
      // Dempet litt, så brettet står fram. Bildet leses i spillets lave oppløsning og blir pikselert.
      vec3 picture = texture2D(tBackdrop, (vUv - 0.5) * uCover + 0.5).rgb * 0.7;
      background = mix(background, picture, uBackdrop);
    }
    // Lag som legger lys til (kaustikk) kan gi dekning over 1, derfor klemmes den.
    vec3 color = lit + background * (1.0 - clamp(scene.a, 0.0, 1.0));

    // Skrå lysstråler som sakte vandrer, sterkest øverst. De ligger i skjermbildet og ikke i
    // scenen, så de tegnes bare i bakgrunnen. Over brettet så de ut som en stripe som fulgte skjermen.
    float x = vUv.x + (1.0 - vUv.y) * 0.35;
    float rays = (0.5 + 0.5 * sin(x * 21.0 + uTime * 0.22)) * (0.5 + 0.5 * sin(x * 8.0 - uTime * 0.15 + 1.3));
    rays = pow(rays, 3.0) * smoothstep(0.1, 1.0, vUv.y) * (1.0 - clamp(scene.a, 0.0, 1.0));
    color += vec3(0.07, 0.17, 0.22) * rays * 0.5;

    float vignette = smoothstep(0.95, 0.3, distance(vUv, vec2(0.5)));
    color *= mix(0.5, 1.0, vignette);

    // Fra lineært lys til skjermfarger, litt ekstra metning, og så få fargetrinn med dithering.
    color = pow(max(color, 0.0), vec3(1.0 / 2.2));
    float luma = dot(color, vec3(0.299, 0.587, 0.114));
    color = mix(vec3(luma), color, 1.08);
    const float LEVELS = 26.0;
    color = floor(color * LEVELS + 0.47 + (bayer4(gl_FragCoord.xy) - 0.47) * uDither) / LEVELS;
    gl_FragColor = vec4(color, 1.0);
  }
`;

export class PostProcess {
  constructor(renderer) {
    this.renderer = renderer;
    // Halvflyt gir jevne overganger i de mørke fargene. Eldre enheter uten støtte får vanlige 8 bit.
    const gl = renderer.getContext();
    const floatOk = gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float');
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: floatOk ? THREE.HalfFloatType : THREE.UnsignedByteType,
      magFilter: THREE.NearestFilter,
      minFilter: THREE.NearestFilter,
      depthTexture: fx.outline ? new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) : null,
    });
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: this.target.texture },
        tDepth: { value: this.target.depthTexture },
        uTexel: { value: new THREE.Vector2(1, 1) },
        uDepthRange: { value: 1 },
        uEdge: { value: 1 },
        uOutline: { value: 0 },
        tBackdrop: { value: null },
        uBackdrop: { value: 0 },
        uCover: { value: new THREE.Vector2(1, 1) },
        uTime: { value: 0 },
        uDither: { value: 1 },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);
    this.camera = new THREE.Camera();
  }

  setSize(width, height) {
    this.target.setSize(width, height);
    this.material.uniforms.uTexel.value.set(1 / width, 1 / height);
    this.aspect = width / height;
    this.updateCover();
  }

  // Bildet bak brettet for biotopen med dette nummeret (rekkefølgen i THEMES i terrain.js).
  // Fargeovergangen vises til bildet er lastet, og hvis det ikke finnes.
  setBackdrop(index) {
    const u = this.material.uniforms;
    if (!fx.backdrop || this.backdropIndex === index) return;
    this.backdropIndex = index;
    u.uBackdrop.value = 0;
    new THREE.TextureLoader().load(`/assets/img/biome-${index}.webp`, (texture) => {
      if (this.backdropIndex !== index) return texture.dispose(); // et nytt spill kom først
      texture.colorSpace = THREE.SRGBColorSpace;
      u.tBackdrop.value?.dispose();
      u.tBackdrop.value = texture;
      this.imageAspect = texture.image.width / texture.image.height;
      this.updateCover();
      u.uBackdrop.value = 1;
    });
  }

  // Som background-size: cover. Den delen av bildet som stikker utenfor skjermen, kuttes likt
  // på begge sider, så midten av bildet havner bak midten av brettet.
  updateCover() {
    const image = this.imageAspect ?? 16 / 9;
    const screen = this.aspect ?? 1;
    this.material.uniforms.uCover.value.set(Math.min(1, screen / image), Math.min(1, image / screen));
  }

  render(scene, camera, time, detail = 1) {
    const u = this.material.uniforms;
    u.uDither.value = 0.3 + 0.7 * detail;
    if (fx.outline) {
      // Bunnen skrår bort fra kameraet, så dybden øker litt for hver piksel oppover skjermen.
      // Terskelen må ligge over det, og det er mer per piksel jo lenger ute man er zoomet.
      const worldPerPixel = (camera.top - camera.bottom) / camera.zoom / this.target.height;
      u.uDepthRange.value = camera.far - camera.near;
      u.uEdge.value = 0.08 + worldPerPixel * 4;
      // Mørkningen skjer i lineært lys, før gammakorreksjonen, så 0,85 blir omtrent halvparten så
      // lyst på skjermen. Litt mykere helt utzoomet, der alt er smått.
      u.uOutline.value = 0.7 + 0.15 * detail;
    }
    const { renderer } = this;
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    this.material.uniforms.uTime.value = time;
    renderer.render(this.scene, this.camera);
  }
}
