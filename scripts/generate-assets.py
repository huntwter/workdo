"""
Pure-Python antialiased Workdo brand icon and splash asset generator.
Generates crisp RGBA PNGs matching Workdo's Forest Green (#1B5E3F), Warm Off-White (#FAF8F5),
and Restrained Terracotta (#C86D3B) palette with zero external dependencies.
"""
import math
import os
import struct
import zlib

ASSETS_DIR = os.path.join(os.path.dirname(__file__), "..", "assets", "images")


def write_png(path: str, width: int, height: int, rgba_bytes: bytes) -> None:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack("!I", len(data))
            + tag
            + data
            + struct.pack("!I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    raw_rows = bytearray()
    stride = width * 4
    for y in range(height):
        raw_rows.append(0)  # filter type 0
        raw_rows.extend(rgba_bytes[y * stride : (y + 1) * stride])

    ihdr = struct.pack("!IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png_data = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(bytes(raw_rows), 6))
        + chunk(b"IEND", b"")
    )
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(png_data)


def dist_segment(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
    vx, vy = bx - ax, by - ay
    wx, wy = px - ax, py - ay
    c1 = wx * vx + wy * vy
    if c1 <= 0:
        return math.hypot(px - ax, py - ay)
    c2 = vx * vx + vy * vy
    if c2 <= c1:
        return math.hypot(px - bx, py - by)
    b = c1 / c2
    return math.hypot(px - (ax + b * vx), py - (ay + b * vy))


def sdf_rounded_rect(px: float, py: float, cx: float, cy: float, hw: float, hh: float, r: float) -> float:
    dx = abs(px - cx) - (hw - r)
    dy = abs(py - cy) - (hh - r)
    return math.hypot(max(dx, 0.0), max(dy, 0.0)) + min(max(dx, dy), 0.0) - r


def clamp01(v: float) -> float:
    return 0.0 if v < 0.0 else (1.0 if v > 1.0 else v)


def blend(dst: tuple[int, int, int, int], src: tuple[int, int, int, int]) -> tuple[int, int, int, int]:
    sa = src[3] / 255.0
    da = dst[3] / 255.0
    out_a = sa + da * (1.0 - sa)
    if out_a <= 1e-6:
        return (0, 0, 0, 0)
    r = int((src[0] * sa + dst[0] * da * (1.0 - sa)) / out_a)
    g = int((src[1] * sa + dst[1] * da * (1.0 - sa)) / out_a)
    b = int((src[2] * sa + dst[2] * da * (1.0 - sa)) / out_a)
    return (r, g, b, int(out_a * 255))


def render_workdo_mark(
    size: int,
    bg_color: tuple[int, int, int, int],
    mark_color: tuple[int, int, int, int],
    accent_color: tuple[int, int, int, int],
    rounded_card: bool = False,
    scale: float = 1.0,
) -> bytes:
    buf = bytearray(size * size * 4)
    inv = 1.0 / size
    aa = 1.6 / size

    # Geometric bold "W" monogram + warm accent keystone dot above center
    # Normalized coordinates [-0.5, 0.5] scaled by `scale`
    s = scale
    strokes = [
        ((-0.26 * s, -0.15 * s), (-0.14 * s, 0.19 * s)),
        ((-0.14 * s, 0.19 * s), (0.0 * s, -0.03 * s)),
        ((0.0 * s, -0.03 * s), (0.14 * s, 0.19 * s)),
        ((0.14 * s, 0.19 * s), (0.26 * s, -0.15 * s)),
    ]
    stroke_r = 0.052 * s
    dot_cx, dot_cy, dot_r = 0.0, -0.22 * s, 0.056 * s

    for y in range(size):
        ny = (y + 0.5) * inv - 0.5
        row_offset = y * size * 4
        for x in range(size):
            nx = (x + 0.5) * inv - 0.5

            px = bg_color
            if rounded_card:
                d_card = sdf_rounded_rect(nx, ny, 0.0, 0.0, 0.44, 0.44, 0.13)
                card_cov = clamp01(0.5 - d_card / aa)
                if card_cov <= 0.0:
                    px = (0, 0, 0, 0)
                else:
                    px = (bg_color[0], bg_color[1], bg_color[2], int(bg_color[3] * card_cov))

            d_w = min(
                dist_segment(nx, ny, a[0], a[1], b[0], b[1]) - stroke_r
                for a, b in strokes
            )
            w_cov = clamp01(0.5 - d_w / aa)
            if w_cov > 0.0:
                px = blend(px, (mark_color[0], mark_color[1], mark_color[2], int(mark_color[3] * w_cov)))

            d_dot = math.hypot(nx - dot_cx, ny - dot_cy) - dot_r
            dot_cov = clamp01(0.5 - d_dot / aa)
            if dot_cov > 0.0:
                px = blend(px, (accent_color[0], accent_color[1], accent_color[2], int(accent_color[3] * dot_cov)))

            idx = row_offset + x * 4
            buf[idx] = px[0]
            buf[idx + 1] = px[1]
            buf[idx + 2] = px[2]
            buf[idx + 3] = px[3]
    return bytes(buf)


def main() -> None:
    forest = (27, 94, 63, 255)      # #1B5E3F
    offwhite = (250, 248, 245, 255) # #FAF8F5
    terracotta = (200, 109, 59, 255)# #C86D3B
    white = (255, 255, 255, 255)
    transparent = (0, 0, 0, 0)

    # Main 1024x1024 app icon (full bleed forest green with warm off-white W + terracotta keystone)
    write_png(
        os.path.join(ASSETS_DIR, "icon.png"),
        1024,
        1024,
        render_workdo_mark(1024, forest, offwhite, terracotta, rounded_card=False, scale=1.0),
    )

    # Android Adaptive Foreground (transparent background, padded inside 66% safe zone)
    write_png(
        os.path.join(ASSETS_DIR, "android-icon-foreground.png"),
        1024,
        1024,
        render_workdo_mark(1024, transparent, offwhite, terracotta, rounded_card=False, scale=0.72),
    )

    # Android Adaptive Background (solid forest green)
    write_png(
        os.path.join(ASSETS_DIR, "android-icon-background.png"),
        1024,
        1024,
        bytes(forest) * (1024 * 1024),
    )

    # Android Adaptive Monochrome
    write_png(
        os.path.join(ASSETS_DIR, "android-icon-monochrome.png"),
        1024,
        1024,
        render_workdo_mark(1024, transparent, white, white, rounded_card=False, scale=0.72),
    )

    # Splash icon (rounded forest green mark on transparent canvas for #FAF8F5 splash screen)
    write_png(
        os.path.join(ASSETS_DIR, "splash-icon.png"),
        512,
        512,
        render_workdo_mark(512, forest, offwhite, terracotta, rounded_card=True, scale=0.92),
    )

    # Android Notification Icon (96x96 white mark on transparent background)
    write_png(
        os.path.join(ASSETS_DIR, "notification-icon.png"),
        96,
        96,
        render_workdo_mark(96, transparent, white, white, rounded_card=False, scale=1.15),
    )

    # Favicon (48x48)
    write_png(
        os.path.join(ASSETS_DIR, "favicon.png"),
        48,
        48,
        render_workdo_mark(48, forest, offwhite, terracotta, rounded_card=True, scale=0.95),
    )
    print("Generated all Workdo PNG assets successfully.")


if __name__ == "__main__":
    main()

