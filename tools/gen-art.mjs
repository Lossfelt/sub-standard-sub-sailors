// Genererer bildene til menyen, sluttskjermen og bakgrunnen bak brettet med Nano Banana 3 via
// OpenRouter. Rå bilder lagres i tools/art/raw (ikke i git). Gjør dem om til ferdige filer i
// public/assets/img med: python3 tools/export-art.py
//
// Kjør: node tools/gen-art.mjs [navn ...] [--force]   Uten navn lages alle som mangler.
// Krever OPENROUTER_API_KEY. På Node 22.21 eller nyere bak en proxy: NODE_USE_ENV_PROXY=1.
//
// Noen jobber bygger på andres resultat (lagene deles ut fra splash-full), så rekkefølgen under
// betyr noe. tools/art/src har inndata som ikke kan lages på nytt herfra: det gamle tittelbildet
// og et bilde av ubåtmodellen fra spillet (models.js) til referanse.
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ART = join(dirname(fileURLToPath(import.meta.url)), 'art');
const SRC = join(ART, 'src');
const RAW = join(ART, 'raw');
const MODEL = 'google/gemini-nano-banana-3';
const args = process.argv.slice(2);
const FORCE = args.includes('--force');
const only = args.filter((a) => !a.startsWith('--'));

const NO_TEXT = 'No text, no letters, no numbers, no UI, no watermark.';
const TRANSPARENT = 'Everything else must be fully transparent: output a PNG with a transparent '
  + 'background (alpha channel), not a checkerboard pattern and not a solid colour.';
const SUB = 'the battered yellow pirate submarine from the reference image (teardrop hull with welded '
  + 'patches and rust streaks, low conning tower, three round portholes per side, bent periscope, '
  + 'crooked antenna, strapped-on tank, ring around the propeller, small black pirate flag with a '
  + 'white skull)';
const STYLE = 'Detailed pixel art in the same style and palette as a moody 16-bit underwater game: '
  + 'deep navy and teal water, soft light shafts from above, crisp pixel clusters, no blur.';
// Bakgrunner bak brettet: brettet dekker midten, så det viktige må ligge i kantene, og alt må være
// mørkt og rolig nok til at brettet står fram.
const BACKDROP = 'A wide background for the area around an isometric game board, seen from a '
  + 'slightly raised angle looking across the deep sea floor into the distance. The middle of the '
  + 'image will be covered by the board, so put the interesting shapes towards the edges and keep '
  + 'the centre as open dark water. Keep it dark, low contrast and calm, with most detail as '
  + 'distant silhouettes, so it never competes with the board. ' + STYLE + ' ' + NO_TEXT;

const JOBS = [
  // Det gamle tittelbildet med ubåten byttet ut mot den som er i spillet nå.
  {
    name: 'splash-full', aspect: '3:2', size: '2K', refs: [`${SRC}/splash-original.webp`, `${SRC}/sub-ref.png`],
    prompt: 'Edit the first image (a pixel art title screen). Replace the small yellow submarine in the '
      + 'middle with the submarine shown in the second image, redrawn in exactly the same detailed '
      + 'isometric pixel art style, lighting and palette as the rest of the first image. The new '
      + `submarine must keep the second image's design: ${SUB}, so it looks like a battered pirate `
      + 'submarine. Keep the warm headlight glow under the bow. Keep everything else in the first '
      + 'image unchanged: composition, ruins, wreck, rocks, plants, light rays, bubbles. ' + NO_TEXT,
  },
  // Lagene til menyen, delt ut av tittelbildet.
  {
    name: 'splash-bg', aspect: '3:2', size: '2K', refs: [`${RAW}/splash-full.png`],
    prompt: 'This image will be split into parallax layers for an animated title screen. Output ONLY '
      + 'the far background layer: the open deep water, the light rays from the surface, the distant '
      + 'blue silhouettes of underwater mountains and the floating bubbles. Remove the seabed diorama in '
      + 'the foreground (tiles, ruins, wreck, plants, the near rocks) and the submarine, and paint in '
      + 'what would be behind them: more deep dark water fading to near black at the bottom, with soft '
      + 'distant mountain silhouettes. Same canvas size, same pixel art style, same palette and same '
      + 'light rays as the input. ' + NO_TEXT,
  },
  {
    name: 'splash-mid', aspect: '3:2', size: '2K', refs: [`${RAW}/splash-full.png`],
    prompt: 'This image will be split into parallax layers for an animated title screen. Output ONLY '
      + 'the seabed diorama layer: the isometric tiled seabed with the ruins, the shipwreck, the rocks '
      + 'and mountains standing on it, the plants, corals, chest and pots, exactly where they are in '
      + 'the input. Remove the submarine and repaint the parts it covered. Everything else (open water, '
      + `light rays, distant background, bubbles) must be transparent. ${TRANSPARENT} Same canvas size `
      + 'and same positions as the input, same pixel art style. ' + NO_TEXT,
  },
  {
    name: 'splash-sub', aspect: '3:2', size: '2K', refs: [`${RAW}/splash-full.png`],
    prompt: 'This image will be split into parallax layers for an animated title screen. Output ONLY '
      + 'the submarine with its pirate flag, periscope and the small warm headlight at the bow, exactly '
      + `as it appears in the input, at the same size and the same position on the same canvas size. ${TRANSPARENT} `
      + 'No light beam, no bubbles. Same pixel art style. ' + NO_TEXT,
  },
  // Bilder øverst i sluttbanneret.
  {
    name: 'end-victory', aspect: '16:9', size: '1K', refs: [`${RAW}/splash-sub.png`],
    prompt: `A wide illustration: ${SUB} bursting up through the surface of the sea at dusk, water `
      + 'spraying, the flag flying proudly, a few gold coins and a bottle bobbing in the waves around '
      + 'it, distant smoke from sinking rivals on the horizon. Triumphant but scruffy and a bit comic. '
      + STYLE + ' ' + NO_TEXT,
  },
  {
    name: 'end-defeat', aspect: '16:9', size: '1K', refs: [`${RAW}/splash-sub.png`],
    prompt: `A wide illustration: ${SUB}, now cracked open and dark, sinking nose first through deep `
      + 'water towards the sea floor, trailing a long column of bubbles and loose bolts, its flag torn, '
      + 'a captain\'s hat drifting up towards the faint light above. Sad but slightly comic. '
      + STYLE + ' ' + NO_TEXT,
  },
  {
    name: 'end-draw', aspect: '16:9', size: '1K', refs: [`${RAW}/splash-sub.png`],
    prompt: 'A wide illustration: four small battered pirate submarines in different colours (yellow, '
      + 'red, blue and green), all built like the reference image, lying wrecked and half buried side '
      + 'by side on the dark sea floor, each with a thin trail of bubbles rising, a crab sitting on '
      + 'top of one of them looking unimpressed. Nobody won. Comic and gloomy. ' + STYLE + ' ' + NO_TEXT,
  },
  // Én bakgrunn per biotop, i samme rekkefølge som THEMES i public/js/scene/terrain.js.
  {
    name: 'biome-0', aspect: '16:9', size: '2K',
    prompt: 'Biome: a lush tropical coral reef at depth. Distant silhouettes of large coral heads, '
      + 'sea fans and reef walls on the left and right, small fish schools as specks, blue-green '
      + 'water. ' + BACKDROP,
  },
  {
    name: 'biome-1', aspect: '16:9', size: '2K',
    prompt: 'Biome: a barren abyssal plain. Very dark blue-violet water, distant volcanic ridges on '
      + 'the horizon with a few faint orange glows from far away hydrothermal vents, a ghostly '
      + 'jellyfish or two. ' + BACKDROP,
  },
  {
    name: 'biome-2', aspect: '16:9', size: '2K',
    prompt: 'Biome: under an ice shelf in a polar sea. The underside of the ice ceiling is visible '
      + 'along the top edge with cold pale light coming through cracks, icebergs reaching down at the '
      + 'sides, pale cold cyan water. ' + BACKDROP,
  },
  {
    name: 'biome-3', aspect: '16:9', size: '2K',
    prompt: 'Biome: a ship graveyard. Murky brown-green water, distant silhouettes of sunken '
      + 'sailing ships, broken masts and old steamships lying on the sea floor at the sides, floating '
      + 'particles. ' + BACKDROP,
  },
  {
    name: 'biome-4', aspect: '16:9', size: '2K',
    prompt: 'Biome: a kelp forest. Tall golden-brown kelp stalks rising towards the light at the left '
      + 'and right edges, sunbeams between them, sandy haze in the distance, green-teal water. '
      + BACKDROP,
  },
  {
    name: 'biome-5', aspect: '16:9', size: '2K',
    prompt: 'Biome: hot springs on a basalt sea floor. Dark charcoal water, distant black smoker '
      + 'chimneys at the sides puffing dark plumes, warm orange and yellow glows and bacterial mats '
      + 'far away, shimmering heat. ' + BACKDROP,
  },
];

async function exists(path) {
  return access(path).then(() => true, () => false);
}

function mime(path) {
  if (path.endsWith('.png')) return 'image/png';
  if (path.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

async function generate(job) {
  const out = join(RAW, `${job.name}.png`);
  if (!FORCE && await exists(out)) return;
  const content = [{ type: 'text', text: job.prompt }];
  for (const ref of job.refs ?? []) {
    const data = (await readFile(ref)).toString('base64');
    content.push({ type: 'image_url', image_url: { url: `data:${mime(ref)};base64,${data}` } });
  }
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      modalities: ['image', 'text'],
      messages: [{ role: 'user', content }],
      image_config: { aspect_ratio: job.aspect, image_size: job.size },
      usage: { include: true },
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${job.name}: HTTP ${res.status} ${JSON.stringify(json).slice(0, 300)}`);
  const url = json.choices?.[0]?.message?.images?.[0]?.image_url?.url;
  if (!url) throw new Error(`${job.name}: fikk ikke noe bilde tilbake`);
  await mkdir(RAW, { recursive: true });
  await writeFile(out, Buffer.from(url.split(',')[1], 'base64'));
  console.log(`skrev ${out} (${json.usage?.cost?.toFixed(3) ?? '?'} USD)`);
}

// Én om gangen: OpenRouter avviser forespørsler som går samtidig når kreditten er lav, og
// noen jobber trenger resultatet fra en tidligere.
let failed = 0;
for (const job of JOBS.filter((j) => !only.length || only.includes(j.name))) {
  try {
    await generate(job);
  } catch (err) {
    failed += 1;
    console.error(String(err.message));
  }
}
process.exit(failed ? 1 : 0);
