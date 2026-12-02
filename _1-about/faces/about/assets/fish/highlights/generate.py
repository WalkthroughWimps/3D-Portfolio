#!/usr/bin/env python3
"""Generate candidate UV-aligned fish emissive maps from exported GLBs.

Uses only Python's standard library. Input GLBs are read in place and never
modified. Output PNG dimensions, pixel orientation, and alpha follow each
source base-color texture exactly. Emission levels below are linear-light
values; PNG RGB bytes are sRGB encoded for glTF/Three.js color textures.
"""
from __future__ import annotations

import json
import math
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[6]
OUT = Path(__file__).resolve().parent
FISH = ROOT / "_1-about/faces/about/assets/fish/fish-rig.glb"
MOUNT = ROOT / "_1-about/faces/about/assets/fish/fish-mount.glb"
PNG_SIG = b"\x89PNG\r\n\x1a\n"


def glb_images(path: Path):
    data = path.read_bytes()
    if data[:4] != b"glTF":
        raise ValueError(f"Not a GLB: {path}")
    json_len = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20 + json_len].decode("utf-8").rstrip(" \t\r\n\0"))
    bin_offset = 20 + json_len + 8
    images = {}
    for image in doc.get("images", []):
        if image.get("mimeType") != "image/png" or "bufferView" not in image:
            raise ValueError(f"Expected embedded PNG image in {path}: {image}")
        view = doc["bufferViews"][image["bufferView"]]
        start = bin_offset + view.get("byteOffset", 0)
        images[image["name"]] = data[start:start + view["byteLength"]]
    return doc, images


def decode_png(data: bytes):
    if not data.startswith(PNG_SIG):
        raise ValueError("Input image is not PNG")
    pos = 8
    chunks = []
    width = height = color_type = bit_depth = None
    while pos < len(data):
        n = struct.unpack_from(">I", data, pos)[0]
        kind = data[pos + 4:pos + 8]
        body = data[pos + 8:pos + 8 + n]
        pos += n + 12
        if kind == b"IHDR":
            width, height, bit_depth, color_type, comp, filt, interlace = struct.unpack(">IIBBBBB", body)
            if bit_depth != 8 or interlace != 0 or comp != 0 or filt != 0:
                raise ValueError("Only non-interlaced 8-bit PNGs are supported")
        elif kind == b"IDAT":
            chunks.append(body)
        elif kind == b"IEND":
            break
    channels = {2: 3, 6: 4}.get(color_type)
    if channels is None:
        raise ValueError(f"Unsupported PNG color type {color_type}")
    bpp, stride = channels, width * channels
    raw = zlib.decompress(b"".join(chunks))
    rows = []
    previous = bytearray(stride)
    cursor = 0
    for _ in range(height):
        filter_type = raw[cursor]
        scan = bytearray(raw[cursor + 1:cursor + 1 + stride])
        cursor += stride + 1
        for i in range(stride):
            left = scan[i - bpp] if i >= bpp else 0
            up = previous[i]
            upper_left = previous[i - bpp] if i >= bpp else 0
            if filter_type == 1:
                scan[i] = (scan[i] + left) & 255
            elif filter_type == 2:
                scan[i] = (scan[i] + up) & 255
            elif filter_type == 3:
                scan[i] = (scan[i] + ((left + up) // 2)) & 255
            elif filter_type == 4:
                p = left + up - upper_left
                pa, pb, pc = abs(p - left), abs(p - up), abs(p - upper_left)
                predictor = left if pa <= pb and pa <= pc else up if pb <= pc else upper_left
                scan[i] = (scan[i] + predictor) & 255
            elif filter_type != 0:
                raise ValueError(f"Unsupported PNG filter {filter_type}")
        rows.append(scan)
        previous = scan
    pixels = []
    for row in rows:
        if channels == 3:
            pixels.extend((row[i], row[i + 1], row[i + 2], 255) for i in range(0, stride, 3))
        else:
            pixels.extend(tuple(row[i:i + 4]) for i in range(0, stride, 4))
    return width, height, pixels


def encode_png(width: int, height: int, pixels):
    raw = bytearray()
    for y in range(height):
        raw.append(0)
        for r, g, b, a in pixels[y * width:(y + 1) * width]:
            raw.extend((r, g, b, a))
    def chunk(kind, body):
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body) & 0xffffffff)
    header = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return PNG_SIG + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")


def srgb_encode(linear):
    linear = max(0.0, min(1.0, linear))
    encoded = 12.92 * linear if linear <= 0.0031308 else 1.055 * (linear ** (1 / 2.4)) - 0.055
    return max(0, min(255, round(encoded * 255)))


def luminance(rgb):
    def linear(c):
        c /= 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (linear(x) for x in rgb)
    return .2126 * r + .7152 * g + .0722 * b


def srgb_decode(encoded):
    encoded = encoded / 255
    return encoded / 12.92 if encoded <= 0.04045 else ((encoded + 0.055) / 1.055) ** 2.4


def color_bytes(source_rgb, strength):
    # Keep the authored texture's hue and detail, but scale in linear light.
    return tuple(srgb_encode(srgb_decode(c) * strength) for c in source_rgb)


def render(name, source_png, mode, details):
    width, height, source = decode_png(source_png)
    dark_line = [luminance(pixel[:3]) < .07 for pixel in source] if mode == "scales" else None
    near_dark_line = [False] * len(source) if mode == "scales" else None
    if mode == "scales":
        for index, is_dark in enumerate(dark_line):
            if not is_dark:
                continue
            x, y = index % width, index // width
            for dy in (-1, 0, 1):
                ny = y + dy
                if ny < 0 or ny >= height:
                    continue
                for dx in (-1, 0, 1):
                    nx = x + dx
                    if dx == 0 and dy == 0 or nx < 0 or nx >= width:
                        continue
                    near_dark_line[ny * width + nx] = True
    output, mask, region_ids = [], [], []
    counts = {"transparent": 0, "bright": 0, "dark": 0, "green": 0, "blue": 0, "red": 0, "other": 0}
    for r, g, b, a in source:
        if a == 0:
            output.append((0, 0, 0, 0)); mask.append((0, 0, 0, 0)); region_ids.append(0); counts["transparent"] += 1; continue
        lum = luminance((r, g, b))
        if mode == "fish":
            strength = .15
            counts["other"] += 1
        elif mode == "cloud":
            blueish = b > r * 1.12 and b > g * 1.04
            sky = blueish and r < 100 and g < 180
            strength, region = (.22, 2) if sky else (.30, 1) if blueish else (.35, 0)
            counts["blue" if blueish else "other"] += 1
            region_key = "sky" if sky else "cloud_blue" if blueish else "clouds"
            counts[region_key] = counts.get(region_key, 0) + 1
        elif mode == "wood":
            strength = .15
            counts["other"] += 1
        elif mode == "nameplate":
            redish = r > g * 1.28 and r > b * 1.18 and r > 36
            dark = lum < .08
            if redish:
                strength, key = .65, "red"
            elif dark:
                strength, key = .30, "dark"
            else:
                strength, key = .20, "other"
            counts[key] += 1
        elif mode == "scales":
            dark = dark_line[len(region_ids)]
            if dark:
                # Keep source-black contour pixels black; only adjacent green pixels glow.
                strength, key, region = 0, "dark", 0
                rgb = (0, 0, 0)
                counts["dark_contour"] = counts.get("dark_contour", 0) + 1
            else:
                # Bright green corner gaps get the existing Scale lines control.
                gap = lum >= .16
                t = max(0.0, min(1.0, (lum - .07) / (.72 - .07)))
                trace = near_dark_line[len(region_ids)] and not gap
                if gap:
                    strength, key, region = .40 + .25 * t, "bright", 1
                    region_key = "green_gaps"
                elif trace:
                    strength, key, region = .58, "bright", 2
                    region_key = "dark_line_adjacent_green_trace"
                else:
                    strength, key, region = .35 + .15 * t, "bright", 0
                    region_key = "scale_body"
                counts[region_key] = counts.get(region_key, 0) + 1
            counts[key] += 1
        else:
            raise ValueError(mode)
        if mode != "scales" or not dark:
            rgb = color_bytes((r, g, b), strength)
        if mode == 'nameplate' and key == 'dark':
            # Black carries almost no color energy; retain a subtle neutral
            # highlight so its 30% response can actually be seen.
            floor = srgb_encode(.025 * strength)
            rgb = tuple(max(channel, floor) for channel in rgb)
        output.append((*rgb, a))
        level = round(strength * 255)
        mask.append((level, level, level, a))
        region_ids.append(region if mode in ("cloud", "scales") else 0)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{name}-emissive.png").write_bytes(encode_png(width, height, output))
    (OUT / f"{name}-strength-mask.png").write_bytes(encode_png(width, height, mask))
    if mode in ("cloud", "scales"):
        region_png = [((0, 128, 255)[value], 0, 0, 255) for value in region_ids]
        (OUT / f"{name}-regions.png").write_bytes(encode_png(width, height, region_png))
    details.update({"size": [width, height], "pixels": width * height, "classification_counts": counts,
                    "emissive": f"{name}-emissive.png", "strength_mask": f"{name}-strength-mask.png"})


fish_doc, fish_images = glb_images(FISH)
mount_doc, mount_images = glb_images(MOUNT)
source_specs = [
    ("fish", fish_images["SingingFish_Fish_BaseColor"], "fish", {"asset": FISH.name, "source_image": "SingingFish_Fish_BaseColor"}),
    ("cloud", None, "cloud", {"asset": MOUNT.name, "material": "FishMount_Cloudy_Wallpaper"}),
    ("wood", None, "wood", {"asset": MOUNT.name, "material": "FishMount_Board"}),
    ("nameplate", None, "nameplate", {"asset": MOUNT.name, "material": "FishMount_Nameplate"}),
    ("scales", None, "scales", {"asset": MOUNT.name, "material": "FishMount_Tiles_(Green,_Fish_Tiles)"}),
]

# Source image indices follow the material baseColorTexture references in the
# GLB. The exporter puts all image nodes into the GLB; query those indices by
# name to avoid depending on incidental image ordering.
def base_image_name(doc, material_name):
    material = next(m for m in doc["materials"] if m["name"] == material_name)
    texture_index = material["pbrMetallicRoughness"]["baseColorTexture"]["index"]
    image_index = doc["textures"][texture_index]["source"]
    return doc["images"][image_index]["name"]

source_specs = [source_specs[0]] + [
    (name, mount_images[base_image_name(mount_doc, details["material"])], mode,
     {**details, "source_image": base_image_name(mount_doc, details["material"])})
    for name, _image, mode, details in source_specs[1:]
]

specs = {
    "fish": {"mode": "fish", "linear_strength": .15, "color_linear": "source base-color RGB scaled in linear light"},
    "cloud": {"mode": "cloud", "white_cloud_linear_strength": .35, "blue_cloud_linear_strength": .30,
              "sky_linear_strength": .22, "sky_classifier": "blueish with sRGB red < 100 and green < 180"},
    "wood": {"mode": "wood", "linear_strength": .15, "color_linear": "source base-color RGB scaled in linear light"},
    "nameplate": {"mode": "nameplate", "default_linear_strength": .20, "red_region_linear_strength": .65, "black_region_linear_strength": .30},
    "scales": {"mode": "scales", "green_scale_body_linear_strength_range": [.35, .50],
                "green_corner_gap_linear_strength_range": [.40, .65], "adjacent_green_trace_linear_strength": .58,
                "trace_region": "non-dark source-green pixels 8-connected to dark contour pixels, excluding corner gaps",
                "green_corner_gap_threshold_linear_luminance": .16,
                "dark_line_threshold_linear_luminance": .07},
}
manifest = {"title": "Fish highlight texture candidate", "source_glbs": [str(FISH.relative_to(ROOT)), str(MOUNT.relative_to(ROOT))],
            "color_space": "Input base-color PNGs are sRGB. Emissive PNG RGB is source RGB decoded to linear light, multiplied by the listed strength, then encoded as sRGB. Alpha is copied from base color.",
            "uv_alignment": "Each output is pixel-aligned to the exact GLB base-color image used by that material. No UV transforms or geometry are changed.",
            "site_contrast_transform": {"source": "_1-about/faces/about/fish-face.js applySettings", "smoothstep": "e = c*c*(3-2*c)", "gain": "(.08+2.32*e)/1.24", "usage": "Multiply material emissiveIntensity by gain at runtime; these static maps do not bake contrast."},
            "profiles": {}, "limitations": [
                "Candidate masks classify texels from the exported base-color PNG only; they do not rasterize mesh UV coverage, so unpainted or unused atlas areas can also contain emission.",
                "Material-to-image matching uses the exported GLB baseColorTexture references, including KHR_texture_transform on clouds and rear scales. The image is UV-aligned; the existing material transform must remain in place.",
                "Cloud blue and nameplate red/black are heuristic RGB classifications. Fish, wood, and scale hues are preserved from the source maps. Review the PNGs in the model before integrating.",
                "Emissive maps are standalone candidate assets and are not attached to or embedded in the live GLBs."
            ]}
for name, image_data, mode, details in source_specs:
    render(name, image_data, mode, details)
    manifest["profiles"][name] = {**specs[name], **details}
(OUT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
print(f"Wrote {len(source_specs) * 2} PNGs and manifest to {OUT}")

# Region IDs let the runtime independently scale colors that share a material.
# They are sampled as linear data and never change the authored color maps.
for name in ('nameplate',):
    width, height, pixels = decode_png((OUT / f'{name}-strength-mask.png').read_bytes())
    def region(strength):
        return 128 if strength == 166 else 255 if strength == 76 else 0
    data = [(region(r), 0, 0, 255) for r, g, b, a in pixels]
    (OUT / f'{name}-regions.png').write_bytes(encode_png(width, height, data))
