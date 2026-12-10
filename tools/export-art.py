"""Gjør de rå bildene fra tools/gen-art.mjs om til ferdige WebP-filer i public/assets/img.

Kjør: python3 tools/export-art.py   Krever Pillow (pip install pillow).
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / 'tools' / 'art' / 'raw'
OUT = ROOT / 'public' / 'assets' / 'img'


def save(image, name, quality):
    path = OUT / f'{name}.webp'
    image.save(path, quality=quality, method=6)
    print(f'skrev {path.relative_to(ROOT)} ({path.stat().st_size // 1024} kB)')


def resized(name, size, mode='RGB'):
    return Image.open(RAW / f'{name}.png').convert(mode).resize(size, Image.LANCZOS)


# Menyen: bakgrunn og havbunn i full størrelse, ubåten beskåret til seg selv (den flyttes i CSS).
save(resized('splash-bg', (1920, 1280)), 'splash-bg', 82)
save(resized('splash-mid', (1920, 1280), 'RGBA'), 'splash-mid', 85)
sub = Image.open(RAW / 'splash-sub.png').convert('RGBA')
save(sub.crop(sub.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox()), 'splash-sub', 88)

# Sluttbanneret er rundt 420 punkter bredt, så 768 holder også på skjermer med høy tetthet.
for name in ('end-victory', 'end-defeat', 'end-draw'):
    save(resized(name, (768, 432)), name, 85)

# Bakgrunnene bak brettet tegnes i spillets lave oppløsning (en tredjedel eller halvparten av
# skjermen), så 960 punkter i bredden er mer enn nok.
for i in range(6):
    save(resized(f'biome-{i}', (960, 540)), f'biome-{i}', 80)
