"""Makes web/clouds.webp, the weather on Neptune, after the pictures Voyager 2 took in 1989: soft bands, the
Great Dark Spot with its bright companion, the small dark spot, "Scooter" and thin white cirrus. It's worked
out from noise that is drawn along by the winds; no photograph is used. planet.js wraps it round the globe.
Two grey maps above each other: the tone of the deep air, then the white clouds that float over it.
    python tools/planet.py web/clouds.webp      (needs numpy and Pillow)"""
import sys
import numpy as np
from PIL import Image
W, H = 3072, 1536
rng = np.random.default_rng(1989)
lon, lat = np.meshgrid((np.arange(W) + .5) / W * 360 - 180, 90 - (np.arange(H) + .5) / H * 180)
fy, fx = np.fft.fftfreq(H)[:, None] * H, np.fft.rfftfreq(W)[None] * W

def field(stretch, low, high, slope):
    """Noise that closes round the globe: longer along the winds by stretch, details between low and high."""
    k = np.hypot(fx * stretch / 2, fy)
    a = np.where(k > 0, np.maximum(k, 1e-6) ** -slope, 0) * np.exp(-(k / high) ** 2) * (1 - np.exp(-(k / low) ** 2))
    n = np.fft.irfft2(np.fft.rfft2(rng.normal(size=(H, W))) * a, (H, W))
    return (n / n.std()).astype(np.float32)

def at(m, x, y):
    """m looked up at other places (in dots), blended."""
    x = np.mod(x, W); y = np.clip(y, 0, H - 1.001); a, b = x.astype(int) % W, y.astype(int); u, v = x - np.floor(x), y - b; c = (a + 1) % W
    return (m[b, a] * (1 - u) + m[b, c] * u) * (1 - v) + (m[b + 1, a] * (1 - u) + m[b + 1, c] * u) * v

step = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
X, Y = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32)); D = W / 360

# the winds: everything is carried sideways, faster in some latitudes, and curls a little where they rub
curl, curl2 = field(3, 3, 60, 1.7), field(2, 14, 220, 1.6)
px, py = X + D * (5 * curl + 1.2 * curl2), Y + D * (1.1 * np.roll(curl, 611, 1) + .32 * np.roll(curl2, 377, 1))

def storm(clon, clat, rx, ry, spin):
    """How far each place is from a storm's middle (1 at its edge), and the air turned round it."""
    global px, py
    dx, dy = (lon - clon + 180) % 360 - 180, lat - clat; q = np.hypot(dx / rx, dy / ry); t = spin * np.exp(-q ** 2 * .9)
    c, s = np.cos(t), np.sin(t); gx, gy = dx / rx, dy / ry; nx, ny = (gx * c - gy * s) * rx, (gx * s + gy * c) * ry
    px, py = px + (nx - dx) * D, py - (ny - dy) * D
    return q, dx, dy
big, bx, by = storm(-20, -21, 17, 7.2, 2.6)
small, sx, sy = storm(68, -54, 7, 3.4, 2.2)

# the tone of the deep air
long, mid, fine = field(14, 2, 90, 1.5), field(9, 10, 300, 1.35), field(5, 50, 900, 1.15)
bands = np.interp(lat[:, 0], [-90, -72, -64, -52, -44, -33, -24, -10, 2, 14, 26, 38, 52, 66, 90], [.30, .42, .36, .52, .43, .60, .55, .66, .60, .68, .56, .60, .46, .42, .34])
bands = np.convolve(np.pad(bands, 60, 'edge'), np.hanning(81) / np.hanning(81).sum(), 'same')[60:-60]
tone = at(np.repeat(bands[:, None], W, 1), px, Y + (py - Y) * 2.2) + .050 * at(long, px, py) + .030 * at(mid, px, py) + .013 * at(fine, px, py)
edge = .05 * at(mid, px * .7 + 99, py) + .04 * curl2
tone -= .30 * (1 - step(.62, 1.22, big + edge)) + .05 * np.exp(-((big - 1.25) / .3) ** 2)
tone += .055 * np.exp(-((big - 1.62) / .28) ** 2)
tone -= .20 * (1 - step(.55, 1.2, small + edge))

# white clouds of methane ice: long threads that come in groups, high above the rest
thread, tuft, groups = field(26, 14, 420, 1.0), field(11, 30, 900, .95), field(3.2, 2, 16, 1.6)
qx, qy = X + D * (2.2 * curl + .5 * curl2), Y + D * (.7 * np.roll(curl, 611, 1) + .20 * np.roll(curl2, 377, 1))
th = .72 * at(thread, qx, qy) + .42 * at(tuft, qx, qy)
where = sum(a * np.exp(-((lat - c - 1.6 * curl) / w) ** 2) for c, w, a in ((27, 4.5, 1.), (36, 3, .5), (-31, 3.4, .75), (-46, 3, .5), (-70, 3, .75), (6, 3, .28), (52, 3, .3)))
cloud = step(.55, 2.5, th + .55 * groups) * where * step(-.1, 1.3, groups) * .95
veil = step(-.3, 2.2, groups + .4 * at(long, qx, qy)) * where * .10

def wisp(clon, clat, length, wide, bend, strength, lean=0):
    """One bright streak: thick in the middle, combed into threads, thinning out at both ends."""
    dx, dy = (lon - clon + 180) % 360 - 180, lat - clat; u = dx / length; body = np.clip(1 - u * u, 0, 1)
    v = (dy - bend * u * u - lean * u - .35 * curl2) / (wide * (body ** .6 + .05))
    return strength * body ** .8 * np.exp(-v * v * 1.4) * step(-1.5, 1.1, th + .9 * body - .5 * np.abs(v))
for a in ((-22, -29.6, 15, 1.5, 3.4, 1.), (-14, -31.6, 13, .8, 2.2, .7, .5), (-30, -27.8, 8, .6, 2.4, .6, -.8), (-2, -26, 7, .5, 1, .4, 1.2),   # the bright companion
          (68, -54.3, 3.2, .9, 0, .9), (22, -42, 5, 1.2, .4, .85), (26, -43.2, 6, .5, .2, .5),                                              # the small spot's core; Scooter
          (-45, 24, 26, .7, -1.2, .75, 1.2), (-38, 27, 20, .9, -1, .9, .8), (-60, 29.4, 17, .5, .8, .6, -.6), (50, 26, 24, .8, 1.2, .8, -1), (62, 29, 16, .5, .6, .55, .6), (140, 25, 28, .8, 1, .8, .8), (150, -33, 20, .7, 1, .6, -.6), (-120, 28, 22, .7, -1, .75, -1), (-130, -30, 18, .6, .8, .5, .5)):
    cloud = np.maximum(cloud, wisp(*a))
cloud = np.clip(cloud + veil, 0, 1)

out = np.concatenate([np.clip((tone - .12) / .76, 0, 1), cloud ** .8])
Image.fromarray((out * 255 + rng.random(out.shape)).clip(0, 255).astype(np.uint8)).save(sys.argv[1], quality=84, method=6)
