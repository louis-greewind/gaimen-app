#!/usr/bin/env python3
"""Generate PNG icons (green background, white ring = ○) with the stdlib only."""
import struct, zlib, os, math

OUT = os.path.join(os.path.dirname(__file__), '..', 'icons')
BG, FG = (11, 107, 75), (255, 255, 255)

def png(size, radius_frac, ring_frac, round_corners, path):
    rows = []
    c = size / 2
    r_out = size * radius_frac
    r_in = r_out - size * ring_frac
    corner = size * 0.19
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            px = BG + (255,)
            if round_corners:
                dx = max(corner - x, 0, x - (size - 1 - corner))
                dy = max(corner - y, 0, y - (size - 1 - corner))
                if dx * dx + dy * dy > corner * corner:
                    px = (0, 0, 0, 0)
            d = math.hypot(x + .5 - c, y + .5 - c)
            if px[3] and r_in <= d <= r_out:
                px = FG + (255,)
            row += bytes(px)
        rows.append(bytes(row))
    raw = b''.join(rows)
    def chunk(t, d):
        b = t + d
        return struct.pack('>I', len(d)) + b + struct.pack('>I', zlib.crc32(b) & 0xffffffff)
    data = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)) \
        + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')
    with open(os.path.join(OUT, path), 'wb') as f:
        f.write(data)

os.makedirs(OUT, exist_ok=True)
png(192, .29, .086, True, 'icon-192.png')
png(512, .29, .086, True, 'icon-512.png')
png(512, .22, .086, False, 'maskable-512.png')   # full-bleed, ring inside safe zone
png(180, .29, .086, False, 'apple-touch-icon.png')  # iOS rounds corners itself
print('icons written')
