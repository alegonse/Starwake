"""
Draw Starwake's flat, cartoon-style map of Earth.

Input: land outlines from Natural Earth (public domain), as written by
extract-land.mjs. Output: an equirectangular map (longitude -180..180 left to
right, latitude 90..-90 top to bottom) in a few flat colours:

- deep ocean, and lighter shallow water along the coasts;
- land, coloured by a simple climate guess: tropical forest, temperate
  green, dry steppe, desert, tundra and ice.

The deserts and climate bands are our own rough approximations of the real
ones, drawn as simple shapes; they are meant to read well from orbit, not to
be an accurate climate map.

Usage: python3 make-map.py <rings.json> <output.png>
"""
import json
import math
import sys

from PIL import Image, ImageDraw, ImageFilter

W, H = 2048, 1024

# Flat colours (sRGB), kept below the glow threshold.
DEEP = (16, 58, 110)
SHALLOW = (34, 98, 150)
FOREST = (46, 104, 52)
GREEN = (82, 128, 62)
STEPPE = (140, 136, 82)
DESERT = (196, 168, 112)
TUNDRA = (112, 120, 96)
ICE = (206, 216, 224)


def xy(lon, lat):
    return ((lon + 180) / 360 * W, (90 - lat) / 180 * H)


def lonlat(x, y):
    return (x + 0.5) / W * 360 - 180, 90 - (y + 0.5) / H * 180


def wobble(lon, lat):
    """A smooth, irregular wiggle in -1..1, so region edges look natural."""
    return (
        0.5 * math.sin(lon * 0.21 + lat * 0.13)
        + 0.3 * math.sin(lon * 0.53 - lat * 0.41 + 1.3)
        + 0.2 * math.sin(lon * 1.13 + lat * 0.97 + 2.1)
    )


def ellipse_value(lon, lat, clon, clat, rlon, rlat):
    """< 1 inside a rough ellipse centred on (clon, clat), radii in degrees."""
    return ((lon - clon) / rlon) ** 2 + ((lat - clat) / rlat) ** 2 + 0.35 * wobble(lon * 1.7, lat * 1.7)


# Rough shapes of the great dry regions: (centre lon, centre lat, radius lon, radius lat).
DESERTS = [
    (8, 23, 26, 8),     # Sahara, west and centre
    (26, 22, 9, 7),     # Libyan and Eastern deserts
    (46, 23, 9, 7),     # Arabian desert
    (56, 30, 6, 4),     # Iranian plateau deserts
    (70, 27, 3.5, 2.5),  # Thar
    (84, 39, 7, 2.5),   # Taklamakan
    (104, 42, 9, 3.5),  # Gobi
    (130, -25, 11, 6),  # Australian interior
    (21, -24, 4, 4),    # Kalahari
    (15, -22, 2, 5),    # Namib
    (-70, -24, 1.5, 6), # Atacama
    (-112, 33, 5, 4),   # US south-west
    (-68, -42, 3, 6),   # Patagonian steppe-desert
]
STEPPES = [
    (60, 47, 22, 5),    # Central Asian steppe
    (-104, 42, 6, 8),   # Great Plains
    (25, 12, 25, 4),    # Sahel
    (135, -28, 16, 9),  # Outer Australian dry lands
    (-63, -33, 5, 5),   # Pampas
    (47, 33, 10, 6),    # Middle East
]


def land_colour(lon, lat):
    alat = abs(lat)
    w = wobble(lon, lat)
    if lat < -60:
        return ICE  # Antarctica
    if lat > 59.5 and -12 > lon > -50 - (lat - 60) * 1.3:
        return ICE  # Greenland
    if alat > 76 + 2 * w:
        return ICE
    if lat > 63 + 3 * w:
        return TUNDRA
    for d in DESERTS:
        if ellipse_value(lon, lat, *d) < 1:
            return DESERT
    for s in STEPPES:
        if ellipse_value(lon, lat, *s) < 1:
            return STEPPE
    if alat < 11 + 3 * w:
        return FOREST
    return GREEN


def main():
    rings_path, out_path = sys.argv[1:3]
    rings = json.load(open(rings_path))

    # Land mask. Draw at 2x and scale down for clean, smooth coastlines.
    S = 2
    big = Image.new('L', (W * S, H * S), 0)
    draw = ImageDraw.Draw(big)
    for ring in rings:
        if len(ring) < 3:
            continue
        # Make longitudes continuous where a ring crosses the date line, then
        # draw it three times (shifted by a full turn) so every part lands on
        # the map.
        lons = [ring[0][0]]
        for lon, _ in ring[1:]:
            prev = lons[-1]
            while lon - prev > 180:
                lon -= 360
            while lon - prev < -180:
                lon += 360
            lons.append(lon)
        lats = [lat for _, lat in ring]
        for shift in (-360, 0, 360):
            pts = [(x * S, y * S) for x, y in (xy(lon + shift, lat) for lon, lat in zip(lons, lats))]
            draw.polygon(pts, fill=255)
    mask = big.resize((W, H), Image.LANCZOS).point(lambda v: 255 if v >= 128 else 0)

    # Shallow water: a band along the coasts.
    shallow = mask.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(2)).point(lambda v: 255 if v > 90 else 0)

    img = Image.new('RGB', (W, H), DEEP)
    px = img.load()
    m = mask.load()
    sh = shallow.load()
    for y in range(H):
        for x in range(W):
            if m[x, y]:
                px[x, y] = land_colour(*lonlat(x, y))
            elif sh[x, y]:
                px[x, y] = SHALLOW
    # Sea ice around Antarctica's coast is part of the land mask already;
    # add the Arctic sea ice as a flat cap.
    for y in range(H):
        lon, lat = lonlat(0, y)
        if lat > 80 or lat < -78:
            for x in range(W):
                if not m[x, y]:
                    px[x, y] = ICE
    img = img.quantize(colors=16, dither=Image.Dither.NONE)
    img.save(out_path, optimize=True)
    print('wrote', out_path)


main()
