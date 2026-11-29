#!/usr/bin/env python3
"""Generate boxless, transparent-background Quillvibe open-folio app icons (.png, .ico, .icns)."""
import math
import os
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ICONS_DIR = os.path.join(ROOT, "src-tauri", "icons")
PUBLIC_DIR = os.path.join(ROOT, "public")
ASSETS_DIR = os.path.join(ROOT, "assets")
os.makedirs(ICONS_DIR, exist_ok=True)
os.makedirs(PUBLIC_DIR, exist_ok=True)
os.makedirs(ASSETS_DIR, exist_ok=True)

EMBLEM_CENTER_X = 32.0
EMBLEM_CENTER_Y = 32.5
EMBLEM_SCALE = 1.46


def norm_pt(x: float, y: float) -> tuple[float, float]:
    return (
        ((x - EMBLEM_CENTER_X) / 64.0) * EMBLEM_SCALE,
        ((y - EMBLEM_CENTER_Y) / 64.0) * EMBLEM_SCALE,
    )


def cubic_points(
    p0: tuple[float, float],
    p1: tuple[float, float],
    p2: tuple[float, float],
    p3: tuple[float, float],
    steps: int = 24,
) -> list[tuple[float, float]]:
    pts = []
    for i in range(1, steps + 1):
        t = i / steps
        mt = 1.0 - t
        mt2 = mt * mt
        t2 = t * t
        x = mt2 * mt * p0[0] + 3.0 * mt2 * t * p1[0] + 3.0 * mt * t2 * p2[0] + t2 * t * p3[0]
        y = mt2 * mt * p0[1] + 3.0 * mt2 * t * p1[1] + 3.0 * mt * t2 * p2[1] + t2 * t * p3[1]
        pts.append(norm_pt(x, y))
    return pts


def build_layers() -> list[tuple[list[tuple[float, float]], tuple[float, float, float, float], tuple[float, float, float], bool]]:
    # 1. Warm bronze back folio cradle (#7e6644)
    cradle = [norm_pt(11, 27)]
    cradle += cubic_points((11, 27), (11, 24.4), (13.1, 22.8), (15.6, 23.4))
    cradle.append(norm_pt(32, 27.6))
    cradle.append(norm_pt(48.4, 23.4))
    cradle += cubic_points((48.4, 23.4), (50.9, 22.8), (53, 24.4), (53, 27))
    cradle.append(norm_pt(53, 43.2))
    cradle += cubic_points((53, 43.2), (53, 45.8), (51.1, 47.9), (48.5, 48.6))
    cradle.append(norm_pt(34.6, 52.3))
    cradle += cubic_points((34.6, 52.3), (32.9, 52.8), (31.1, 52.8), (29.4, 52.3))
    cradle.append(norm_pt(15.5, 48.6))
    cradle += cubic_points((15.5, 48.6), (12.9, 47.9), (11, 45.8), (11, 43.2))

    # 2. Rising quill-page crest (#d9b478)
    wing = [norm_pt(33.2, 31.4)]
    wing += cubic_points((33.2, 31.4), (33.0, 21.6), (38.1, 13.8), (47.6, 12.2))
    wing += cubic_points((47.6, 12.2), (48.4, 21.8), (43.2, 28.8), (33.2, 31.4))

    # 3. Sculpted left ivory page (#f5f2eb)
    left_page = [norm_pt(13.5, 23.4)]
    left_page += cubic_points((13.5, 23.4), (13.5, 19.7), (16.1, 17.7), (19.8, 18.1))
    left_page += cubic_points((19.8, 18.1), (25.8, 18.7), (30.2, 22.8), (30.2, 29.2))
    left_page.append(norm_pt(30.2, 49.1))
    left_page += cubic_points((30.2, 49.1), (30.2, 50.7), (28.6, 51.3), (27.2, 50.1))
    left_page += cubic_points((27.2, 50.1), (23.6, 47.0), (19.9, 45.6), (17.1, 45.2))
    left_page += cubic_points((17.1, 45.2), (14.7, 44.8), (13.5, 43.1), (13.5, 40.3))

    # 4. Sculpted right ivory page (#dfd9cd)
    right_page = [norm_pt(33.8, 35.4)]
    right_page += cubic_points((33.8, 35.4), (33.8, 29.8), (38.1, 26.2), (44.2, 26.0))
    right_page.append(norm_pt(45.8, 26.0))
    right_page += cubic_points((45.8, 26.0), (48.8, 26.0), (50.8, 28.0), (50.8, 31.0))
    right_page.append(norm_pt(50.8, 40.6))
    right_page += cubic_points((50.8, 40.6), (50.8, 43.2), (49.4, 44.8), (46.8, 45.2))
    right_page += cubic_points((46.8, 45.2), (43.9, 45.6), (40.3, 47.0), (36.7, 50.1))
    right_page += cubic_points((36.7, 50.1), (35.3, 51.3), (33.8, 50.7), (33.8, 49.1))

    layers = []
    for pts, col, has_rim in [
        (cradle, (126.0, 102.0, 68.0), False),
        (wing, (217.0, 180.0, 120.0), False),
        (left_page, (245.0, 242.0, 235.0), True),
        (right_page, (223.0, 217.0, 205.0), True),
    ]:
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        bbox = (min(xs), min(ys), max(xs), max(ys))
        layers.append((pts, bbox, col, has_rim))
    return layers


LAYERS = build_layers()


def sd_polygon(px: float, py: float, pts: list[tuple[float, float]]) -> float:
    n = len(pts)
    min_d2 = 1e9
    inside = False
    j = n - 1
    for i in range(n):
        ax, ay = pts[j]
        bx, by = pts[i]
        vx = bx - ax
        vy = by - ay
        wx = px - ax
        wy = py - ay
        denom = vx * vx + vy * vy
        t = 0.0 if denom <= 1e-12 else max(0.0, min(1.0, (wx * vx + wy * vy) / denom))
        dx = px - (ax + t * vx)
        dy = py - (ay + t * vy)
        d2 = dx * dx + dy * dy
        if d2 < min_d2:
            min_d2 = d2
        if ((ay > py) != (by > py)) and (px < ax + (py - ay) * (bx - ax) / ((by - ay) or 1e-12)):
            inside = not inside
        j = i
    d = math.sqrt(min_d2)
    return -d if inside else d


def over_premul(
    dst_r: float,
    dst_g: float,
    dst_b: float,
    dst_a: float,
    src_col: tuple[float, float, float],
    src_a: float,
) -> tuple[float, float, float, float]:
    sa = max(0.0, min(1.0, src_a))
    inv = 1.0 - sa
    return (
        src_col[0] * sa + dst_r * inv,
        src_col[1] * sa + dst_g * inv,
        src_col[2] * sa + dst_b * inv,
        sa + dst_a * inv,
    )


def sample_logo_pixel(nx: float, ny: float, px_scale: float) -> tuple[float, float, float, float]:
    """Sample single sub-pixel in normalized [-0.5, 0.5] coordinates on a transparent canvas."""
    out_r = out_g = out_b = out_a = 0.0
    pad = 3.0 / px_scale
    rim_half = 0.009

    for pts, (min_x, min_y, max_x, max_y), layer_col, has_rim in LAYERS:
        if nx < min_x - pad or nx > max_x + pad or ny < min_y - pad or ny > max_y + pad:
            continue
        sd = sd_polygon(nx, ny, pts)
        fill_a = max(0.0, min(1.0, 0.5 - sd * px_scale))
        if fill_a > 0.0:
            out_r, out_g, out_b, out_a = over_premul(out_r, out_g, out_b, out_a, layer_col, fill_a)
        if has_rim:
            rim_a = max(0.0, min(1.0, 0.5 - (abs(sd) - rim_half) * px_scale)) * 0.24
            if rim_a > 0.0:
                out_r, out_g, out_b, out_a = over_premul(out_r, out_g, out_b, out_a, (43.0, 36.0, 29.0), rim_a)

    if out_a <= 1e-6:
        return (0.0, 0.0, 0.0, 0.0)
    return (out_r / out_a, out_g / out_a, out_b / out_a, out_a * 255.0)


def render_icon_rgba(size: int) -> bytes:
    """Render supersampled RGBA icon."""
    buf = bytearray(size * size * 4)
    grid = 3 if size <= 64 else 2
    inv_g = 1.0 / grid
    samples = grid * grid

    for y in range(size):
        for x in range(size):
            ar = ag = ab = aa = 0.0
            for sy in range(grid):
                py = (y + (sy + 0.5) * inv_g) / size - 0.5
                for sx in range(grid):
                    px = (x + (sx + 0.5) * inv_g) / size - 0.5
                    r, g, b, a = sample_logo_pixel(px, py, float(size))
                    ar += r * a
                    ag += g * a
                    ab += b * a
                    aa += a
            idx = (y * size + x) * 4
            if aa > 0.0:
                buf[idx] = int(max(0, min(255, round(ar / aa))))
                buf[idx + 1] = int(max(0, min(255, round(ag / aa))))
                buf[idx + 2] = int(max(0, min(255, round(ab / aa))))
                buf[idx + 3] = int(max(0, min(255, round(aa / samples))))
    return bytes(buf)


def encode_png(size: int, rgba: bytes) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    raw = bytearray()
    stride = size * 4
    for row in range(size):
        raw.append(0)
        raw.extend(rgba[row * stride : (row + 1) * stride])

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), 9)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def encode_bmp_24(width: int, height: int, rgb_top_down: bytes) -> bytes:
    """Encode 24-bit uncompressed BGR bottom-up Windows BMP for NSIS MUI2."""
    row_bytes = width * 3
    pad = (4 - (row_bytes % 4)) % 4
    stride = row_bytes + pad
    pixel_size = stride * height
    file_size = 54 + pixel_size

    header = struct.pack(
        "<2sIHHI",
        b"BM",
        file_size,
        0,
        0,
        54,
    )
    dib = struct.pack(
        "<IIIHHIIIIII",
        40,
        width,
        height,
        1,
        24,
        0,
        pixel_size,
        2835,
        2835,
        0,
        0,
    )
    out = bytearray(header + dib)
    pad_bytes = b"\x00" * pad
    for y in range(height - 1, -1, -1):
        base = y * row_bytes
        for x in range(width):
            i = base + x * 3
            r, g, b = rgb_top_down[i], rgb_top_down[i + 1], rgb_top_down[i + 2]
            out.append(b)
            out.append(g)
            out.append(r)
        if pad:
            out.extend(pad_bytes)
    return bytes(out)


def render_nsis_bitmap(
    width: int,
    height: int,
    *,
    is_header: bool,
    accent: tuple[float, float, float],
    top_bg: tuple[float, float, float],
    bot_bg: tuple[float, float, float],
) -> bytes:
    """Render an Adobe-style dark editorial bitmap using the crisp supersampled Quillvibe emblem."""
    buf = bytearray(width * height * 3)
    logo_size = 40.0 if is_header else 96.0
    logo_cx = width - 32.0 if is_header else width * 0.5
    logo_cy = height * 0.48 if is_header else 108.0
    glow_r = 26.0 if is_header else 66.0

    for y in range(height):
        ty = y / max(1, height - 1)
        bg_r = top_bg[0] * (1.0 - ty) + bot_bg[0] * ty
        bg_g = top_bg[1] * (1.0 - ty) + bot_bg[1] * ty
        bg_b = top_bg[2] * (1.0 - ty) + bot_bg[2] * ty

        for x in range(width):
            r, g, b = bg_r, bg_g, bg_b

            # Subtle drafting grid lines every 18px (clean architectural texture, no clutter)
            if not is_header and ((x % 24 == 0) or (y % 24 == 0)):
                r = r * 0.96 + 255.0 * 0.04
                g = g * 0.96 + 255.0 * 0.04
                b = b * 0.96 + 255.0 * 0.04

            # Soft radial keylight centered behind the emblem
            dx = x + 0.5 - logo_cx
            dy = y + 0.5 - logo_cy
            dist = math.sqrt(dx * dx + dy * dy)
            if dist < glow_r:
                falloff = (1.0 - dist / glow_r) ** 2 * 0.14
                r = r * (1.0 - falloff) + accent[0] * falloff
                g = g * (1.0 - falloff) + accent[1] * falloff
                b = b * (1.0 - falloff) + accent[2] * falloff

            # Crisp accent rules matching dark creative-suite installers
            if is_header and y >= height - 2:
                r, g, b = accent
            elif not is_header and x >= width - 2:
                r, g, b = accent
            elif not is_header and (y == 206 and 28 <= x <= width - 28):
                r = r * 0.65 + accent[0] * 0.35
                g = g * 0.65 + accent[1] * 0.35
                b = b * 0.65 + accent[2] * 0.35

            # Composite real supersampled Quillvibe open-folio & gold quill emblem
            if abs(dx) <= logo_size * 0.65 and abs(dy) <= logo_size * 0.65:
                acc_r = acc_g = acc_b = acc_a = 0.0
                for sy in range(2):
                    ny = ((y + (sy + 0.5) * 0.5) - logo_cy) / logo_size
                    for sx in range(2):
                        nx = ((x + (sx + 0.5) * 0.5) - logo_cx) / logo_size
                        sr, sg, sb, sa_255 = sample_logo_pixel(nx, ny, logo_size)
                        sa = sa_255 / 255.0
                        acc_r += sr * sa
                        acc_g += sg * sa
                        acc_b += sb * sa
                        acc_a += sa
                alpha = min(1.0, acc_a / 4.0)
                if alpha > 0.002 and acc_a > 0.0:
                    lr = acc_r / acc_a
                    lg = acc_g / acc_a
                    lb = acc_b / acc_a
                    r = lr * alpha + r * (1.0 - alpha)
                    g = lg * alpha + g * (1.0 - alpha)
                    b = lb * alpha + b * (1.0 - alpha)

            idx = (y * width + x) * 3
            buf[idx] = int(max(0, min(255, round(r))))
            buf[idx + 1] = int(max(0, min(255, round(g))))
            buf[idx + 2] = int(max(0, min(255, round(b))))
    return encode_bmp_24(width, height, bytes(buf))


def encode_multi_ico(images: list[tuple[int, bytes]]) -> bytes:
    count = len(images)
    header = struct.pack("<HHH", 0, 1, count)
    offset = 6 + 16 * count
    entries = bytearray()
    blobs = bytearray()
    for sz, png_bytes in images:
        dim = 0 if sz >= 256 else sz
        entries.extend(struct.pack("<BBBBHHII", dim, dim, 0, 0, 1, 32, len(png_bytes), offset))
        blobs.extend(png_bytes)
        offset += len(png_bytes)
    return header + bytes(entries) + bytes(blobs)


def encode_icns(chunks: list[tuple[bytes, bytes]]) -> bytes:
    body = bytearray()
    for ostype, payload in chunks:
        body.extend(struct.pack(">4sI", ostype, 8 + len(payload)))
        body.extend(payload)
    return struct.pack(">4sI", b"icns", 8 + len(body)) + bytes(body)


import sys


def main() -> None:
    bmp_only = "--bmp-only" in sys.argv[1:]
    if not bmp_only:
        png_16 = encode_png(16, render_icon_rgba(16))
        png_32 = encode_png(32, render_icon_rgba(32))
        png_48 = encode_png(48, render_icon_rgba(48))
        png_128 = encode_png(128, render_icon_rgba(128))
        png_256 = encode_png(256, render_icon_rgba(256))
        png_512 = encode_png(512, render_icon_rgba(512))
        ico_bytes = encode_multi_ico([(16, png_16), (32, png_32), (48, png_48), (256, png_256)])
        icns_bytes = encode_icns([(b"ic07", png_128), (b"ic08", png_256), (b"ic09", png_512)])
    else:
        png_32 = png_128 = png_256 = png_512 = ico_bytes = icns_bytes = b""

    nsis_sidebar = render_nsis_bitmap(
        164,
        314,
        is_header=False,
        accent=(199.0, 169.0, 123.0),
        top_bg=(11.0, 13.0, 18.0),
        bot_bg=(20.0, 25.0, 37.0),
    )
    nsis_header = render_nsis_bitmap(
        150,
        57,
        is_header=True,
        accent=(199.0, 169.0, 123.0),
        top_bg=(11.0, 13.0, 18.0),
        bot_bg=(18.0, 22.0, 32.0),
    )
    nsis_uninst_sidebar = render_nsis_bitmap(
        164,
        314,
        is_header=False,
        accent=(196.0, 124.0, 100.0),
        top_bg=(12.0, 13.0, 17.0),
        bot_bg=(25.0, 18.0, 21.0),
    )
    nsis_uninst_header = render_nsis_bitmap(
        150,
        57,
        is_header=True,
        accent=(196.0, 124.0, 100.0),
        top_bg=(12.0, 13.0, 17.0),
        bot_bg=(22.0, 17.0, 20.0),
    )

    targets: list[tuple[str, list[tuple[str, bytes]]]] = [
        (
            ICONS_DIR,
            [
                ("nsis-sidebar.bmp", nsis_sidebar),
                ("nsis-header.bmp", nsis_header),
                ("nsis-uninstaller-sidebar.bmp", nsis_uninst_sidebar),
                ("nsis-uninstaller-header.bmp", nsis_uninst_header),
            ],
        ),
    ]
    if not bmp_only:
        targets[0][1].extend(
            [
                ("32x32.png", png_32),
                ("128x128.png", png_128),
                ("128x128@2x.png", png_256),
                ("icon.png", png_512),
                ("icon.ico", ico_bytes),
                ("icon.icns", icns_bytes),
            ]
        )
        targets.append((PUBLIC_DIR, [("favicon.ico", ico_bytes)]))
        targets.append((ASSETS_DIR, [("quillvibe-icon-512.png", png_512)]))

    for target_dir, files in targets:
        for name, data in files:
            with open(os.path.join(target_dir, name), "wb") as fh:
                fh.write(data)
    print(f"Generated NSIS BMPs{' and app icons' if not bmp_only else ''} in {ICONS_DIR}")


if __name__ == "__main__":
    main()
