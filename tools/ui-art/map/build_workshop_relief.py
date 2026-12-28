#!/usr/bin/env python3
"""Bake a compact, orthographic editor relief from the game DEM and palettes.

  python tools/ui-art/map/build_workshop_relief.py /path/to/verified/dem.png
Requires Pillow, NumPy, and SciPy. Only build-time; no extra editor dependencies.
Coordinates and data credit: see web/workshop-atlas/img/workshop-map-relief.md.
"""
from pathlib import Path
import argparse
import hashlib
import json
import math
import re

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi


ROOT = Path(__file__).resolve().parents[3]
W, H = 2100, 1540
DEM_SHA256 = "a95ecec79d6ed3f3566ce3a144ff656d34919bb8da1462dcc8c667e245443ede"
F32 = np.float32


def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, f):
    f = np.asarray(f, dtype=F32)[..., None]
    return a + (b - a) * f


def rgb(hexstr):
    return np.asarray([int(hexstr[i:i+2], 16) for i in (0, 2, 4)], dtype=F32)


def source(root, rel):
    return (root / rel).read_text(encoding="utf-8")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("dem", type=Path, help="verified formal-game DEM PNG")
    cli.add_argument("--official-root", type=Path, default=ROOT, help="checkout with the official art data")
    cli.add_argument("--output", type=Path, default=ROOT / "web/workshop-atlas/img/workshop-map-relief.webp")
    args = cli.parse_args()
    dem, official, output = args.dem, args.official_root, args.output
    if hashlib.sha256(dem.read_bytes()).hexdigest() != DEM_SHA256:
        raise ValueError("Expected the verified 4200 × 3080 formal-game DEM, not an arbitrary picture.")
    with Image.open(dem) as im:
        enc = np.asarray(im.convert("RGB"), dtype=np.uint8)
    if enc.shape != (H * 2, W * 2, 3):
        raise ValueError("Unexpected world grid.")
    metres = enc[..., 0].astype(F32) * 256 + enc[..., 1] - 11000
    del enc
    m = np.asarray(Image.fromarray(metres).resize((W, H), Image.Resampling.BOX), dtype=F32)
    del metres

    cb = re.search(r"export const LOOK_QINGLV = \{(.*?)\n\};", source(official, "web/ui/scene/map/looks.js"), re.S).group(1)
    colors = {k: rgb(v) for k, v in re.findall(r"(\w+): '#([0-9a-f]{6})'", cb)}
    C = colors.__getitem__
    shore = m > -1
    seed = np.zeros_like(shore)
    seed[[0, -1], :] = ~shore[[0, -1], :]
    seed[:, [0, -1]] = ~shore[:, [0, -1]]
    sea = ndi.binary_propagation(seed, mask=~shore)
    # Topographic depressions inland aren't ocean. Antialias true shore instead.
    land = ~sea
    inland = ndi.distance_transform_edt(land).astype(F32)
    coast = ndi.distance_transform_edt(sea).astype(F32)
    y, x = np.ogrid[:H, :W]
    lat = 67 - y / 20
    ortho_noise = np.random.default_rng(162709).random((H, W), dtype=F32) - .5
    wash = ndi.gaussian_filter(ortho_noise, 32) * 44
    plain = C("field") * (.985 + wash[..., None] * .07)
    dry = smooth(110, 390, inland) * (1 - smooth(49, 56, lat))
    humid = (1 - dry) * (1 - smooth(30, 37, lat))
    dongbei = (1 - dry) * smooth(1240, 1400, x) * smooth(38, 42, lat) * (1 - smooth(50, 55, lat))
    plain = mix(plain, C("steppe"), dry * .85)
    plain = mix(plain, C("paddy"), (humid * .8 + dongbei * .5) * (1 - smooth(350, 1400, m)))
    plain = mix(plain, mix(C("silk"), C("ochre"), .28), smooth(2100, 4700, ndi.minimum_filter(m, size=27)))
    small_l, small_h = ndi.minimum_filter(m, size=21), ndi.maximum_filter(m, size=21)
    big_l, big_h = ndi.minimum_filter(m, size=61), ndi.maximum_filter(m, size=61)
    relative = np.clip((m - small_l) / np.maximum(small_h - small_l, 1), 0, 1) * .45
    relative += np.clip((m - big_l) / np.maximum(big_h - big_l, 1), 0, 1) * .55
    amp = (small_h - small_l) * .46 + (big_h - big_l) * .54
    hill = smooth(70, 630, amp)
    mass = smooth(260, 1390, amp) * smooth(.15, .65, relative)
    mountain = mix(C("ochre"), C("green"), smooth(.29, .68, relative))
    mountain = mix(mountain, C("blue"), smooth(.62, .99, relative) * smooth(750, 1900, amp) * .78)
    ground = mix(plain, mountain, mass * .92)
    hillShade = ndi.gaussian_filter(np.maximum(m, 0), 1.15)
    gy, gx = np.gradient(hillShade)
    sx, sy = gx / 135, gy / 135
    diffuse = (.58 * sx + .36 * sy + .735) / np.sqrt(1 + sx * sx + sy * sy) - .735
    bright = np.clip(diffuse, -.62, .325) * (hill * .82 + .16)
    ground = mix(ground, ground * (C("deep") / 255) * .72, -np.minimum(bright, 0) * .91)
    ground = mix(ground, rgb("f7e5ba"), np.maximum(bright, 0) * .81)
    ridge = smooth(12, 75, -ndi.laplace(hillShade))
    ground = mix(ground, C("ink"), ridge * hill * smooth(.4, .76, relative) * .26)
    ground = mix(ground, rgb("ede6ce"), smooth(4500, 6600, m) * smooth(.44, .92, relative) * .89)
    ground *= 1 + (ortho_noise * .02 + wash * .024)[..., None]

    seaTone = mix(C("sea"), C("seaDeep"), smooth(47, 555, -m) * .74)
    seaTone = mix(seaTone, C("seaAbyss"), smooth(560, 3800, -m) * .56)
    seaTone = mix(seaTone, rgb("c7d8bc"), np.exp(-coast / 6) * .58)
    seaTone *= 1 + (wash * .06 + ortho_noise * .015)[..., None]
    normal = np.asarray(np.clip(mix(seaTone, ground, ndi.gaussian_filter(land.astype(F32), .46)), 0, 255), dtype=np.uint8)
    out = Image.fromarray(normal)
    ink_layer = Image.new("RGBA", (W, H))
    ink = ImageDraw.Draw(ink_layer)
    data = source(official, "web/preview/img/east-asia-basemap-data.js")
    data = json.loads(data[data.index("{"):data.rindex("}") + 1])
    min_x, max_x = data["extent"]["lon"]
    min_y, max_y = data["extent"]["lat"]
    for path in data["lakePaths"]:
        for ring in path.split("M"):
            pts = [(round((min_x - 55 + float(a) * (max_x - min_x) / 1200) * 20),
                    round((67 - max_y + float(b) * (max_y - min_y) / 720) * 20))
                   for a, b in re.findall(r"(-?[\d.]+)[ ,]+(-?[\d.]+)", ring)]
            if len(pts) >= 3:
                ink.polygon(pts, fill=(97, 139, 138, 151))
    out.paste(ink_layer, mask=ink_layer.getchannel("A"))
    trunk_data = source(official, "web/ui/scene/map/trunks.js")
    rivers = []
    for up, points in re.findall(r"up: (\d+), pts: \[([^]]+)\]", trunk_data):
        flat = [float(i) for i in points.split(",")]
        path = list(zip(flat[::2], flat[1::2]))
        length = sum(math.dist(a, b) for a, b in zip(path, path[1:]))
        if len(path) > 2 and length > 12:
            rivers.append((int(up) + length, path))
    river_mask = Image.new("L", (W * 2, H * 2))
    mark = ImageDraw.Draw(river_mask)
    for size, path in sorted(rivers):
        opacity, weight = (132, 3) if size > 240 else (111, 2) if size > 85 else (94, 1)
        mark.line([(round(a * 2), round(b * 2)) for a, b in path], fill=opacity, width=weight, joint="curve")
    out.paste((62, 111, 119), mask=river_mask.resize((W, H), Image.Resampling.LANCZOS))
    out.save(output, "WEBP", quality=86, method=6)
    print(output.stat().st_size, hashlib.sha256(output.read_bytes()).hexdigest())
    return output


if __name__ == "__main__":
    main()
