// Bevegelse i vertex-shaderen: tare og koraller som svaier i strømmen. Tiden settes én gang per
// bilde fra World.frame, og deles av alle materialene.
import { fx } from './fx.js';

export const swayTime = { value: 0 };

// Bøyer formen mer jo høyere opp punktet ligger, med egen takt per instans ut fra posisjonen.
// height er formens høyde, med midten i origo slik three.js lager kjegler og sylindre.
export function swayMaterial(material, height, amount) {
  if (!fx.motion) return material;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSwayTime = swayTime;
    shader.vertexShader = `uniform float uSwayTime;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      {
        vec3 root = vec3(instanceMatrix[3]);
        float up = clamp((position.y + ${(height / 2).toFixed(3)}) / ${height.toFixed(3)}, 0.0, 1.0);
        float bend = up * up * ${amount.toFixed(3)};
        float phase = root.x * 1.7 + root.z * 1.3;
        transformed.x += bend * sin(uSwayTime * 1.3 + phase);
        transformed.z += bend * 0.6 * sin(uSwayTime * 0.9 + phase * 1.4);
      }`,
    );
  };
  return material;
}
