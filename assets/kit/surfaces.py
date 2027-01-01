"""
Surfaces made here rather than scanned: tiles, bricks, laid wood, metals, glazes, roofs.

Every maker returns the maps assets/textures.py writes: 'color' (light, any average), 'normal', 'ao',
'rough', 'size' in metres, and for things with joints 'joint': 1 where the joint is. Rows of the maps run
up the wall (v), columns along it (u). Heights are metres. All of them repeat exactly.
"""
import numpy as np
from __main__ import normal_from_height

MADE = 'Made for Mabode, CC0'


def grid(size, px):
    """Metres across and up for every pixel."""
    w, h = size
    nx, ny = px, max(1, round(px * h / w))
    return np.meshgrid((np.arange(nx) + 0.5) * w / nx, (np.arange(ny) + 0.5) * h / ny)


def blur(img, sx, sy=None):
    """A soft blur that wraps round the edges; spreads in pixels."""
    sy = sx if sy is None else sy
    H, W = img.shape
    fy, fx = np.fft.fftfreq(H)[:, None], np.fft.rfftfreq(W)[None]
    return np.fft.irfft2(np.fft.rfft2(img) * np.exp(-2 * np.pi ** 2 * ((fx * sx) ** 2 + (fy * sy) ** 2)), s=(H, W))


def specks(shape, seed, sx, sy=None):
    """Smooth random bumps about sx by sy pixels wide: average 0, usual size 1."""
    n = blur(np.random.default_rng(seed).normal(size=shape), sx, sy)
    n -= n.mean()
    return n / n.std()


def clouds(shape, seed, wide, octaves=5):
    """Rough noise with bumps from `wide` pixels down."""
    n = sum(specks(shape, seed + i, wide / 2 ** i) * 0.55 ** i for i in range(octaves) if wide / 2 ** i > 0.3)
    return n / n.std()


def sample(img, size, x, y):
    """A picture of `size` metres looked up at any place, repeating."""
    H, W = img.shape[:2]
    fx, fy = x / size[0] * W - 0.5, y / size[1] * H - 0.5
    ix, iy = np.floor(fx).astype(int), np.floor(fy).astype(int)
    ax, ay = fx - ix, fy - iy
    if img.ndim == 3:
        ax, ay = ax[..., None], ay[..., None]
    a, b, c, d = img[iy % H, ix % W], img[iy % H, (ix + 1) % W], img[(iy + 1) % H, ix % W], img[(iy + 1) % H, (ix + 1) % W]
    return (a * (1 - ax) + b * ax) * (1 - ay) + (c * (1 - ax) + d * ax) * ay


def inside(lx, ly, w, h, corner=0.0):
    """How far a place is inside a rounded rectangle about 0,0 (below 0: outside)."""
    qx, qy = np.abs(lx) - (w / 2 - corner), np.abs(ly) - (h / 2 - corner)
    return corner - np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) - np.minimum(np.maximum(qx, qy), 0)


def laid(size, px, nx, ny, bond=0.0):
    """Rows of equal pieces: which piece, and where on it from its middle."""
    X, Y = grid(size, px)
    tw, th = size[0] / nx, size[1] / ny
    j = np.floor(Y / th).astype(int)
    x = X / tw - (j * bond) % 1
    i = np.floor(x).astype(int)
    return (j % ny) * nx + i % nx, (x - i - 0.5) * tw, (Y / th - j - 0.5) * th


def rounded(d, r):
    """The height of an edge rounded over r metres, by distance from the edge."""
    t = np.clip(d / r, 0, 1)
    return r * (np.sqrt(np.maximum(0, 1 - (1 - t) ** 2)) - 1)


def tiles(size, px, nx, ny, joint, bond=0.0, corner=0.001, edge=0.0012, depth=0.0012, rag=0.0, tilt=0.002, wave=0.00002, wave_mm=25, grain=0.0, tone=0.02, mottle=0.01, hue=0.0, pits=0.0, joint_rough=2.4, seed=1, surface=None):
    """Tiles or bricks in their joints. `tone` differs from tile to tile, `mottle` within one."""

    def make():
        rng = np.random.default_rng(seed)
        mm = px / size[0] / 1000
        id, lx, ly = laid(size, px, nx, ny, bond)
        n = nx * ny
        shape = id.shape
        d = inside(lx, ly, size[0] / nx - joint, size[1] / ny - joint, corner)
        if rag:
            d = d + rag * clouds(shape, seed + 10, 9 * mm, 4)
        m = np.clip(0.5 - d * mm * 1000, 0, 1)
        sand = specks(shape, seed + 20, max(0.5, 0.5 * mm))
        face = rounded(d, edge) + wave * specks(shape, seed + 30, wave_mm * mm) + grain * clouds(shape, seed + 40, 3 * mm, 4)
        face += (rng.normal(size=n) * tilt)[id] * lx + (rng.normal(size=n) * tilt)[id] * ly
        if pits:
            hole = np.clip(clouds(shape, seed + 50, 2.2 * mm, 3) - 1.7, 0, 1)
            face -= pits * hole
        height = np.where(d > 0, face, -depth + np.clip(d / joint, -1, 0) * depth * 0.4 + 0.00012 * sand)
        shade = 1 + (rng.normal(size=n) * tone)[id] + mottle * clouds(shape, seed + 60, 30 * mm, 6)
        rgb = 1 + (rng.normal(size=(n, 3)) * hue)[id]
        col = shade[..., None] * rgb
        if pits:
            col *= (1 - 0.5 * hole)[..., None]
        rough = 1 + 0.06 * clouds(shape, seed + 70, 40 * mm, 5) + (rng.normal(size=n) * 0.05)[id]
        if surface:
            s = surface()
            turned = rng.integers(0, 2, n)[id] * 2 - 1
            at = lx * turned + (rng.random(n) * s['size'][0])[id], ly * turned + (rng.random(n) * s['size'][1])[id]
            c = sample(s['color'] / s['color'].mean(axis=(0, 1)), s['size'], *at)
            col = col * c
            r = sample(s['rough'], s['size'], *at)
            rough = rough * r / r.mean()
        k = m[..., None]
        col = np.maximum(col, 0.02)
        # The joint has its own colour (see Finish.joint), so here it only varies.
        col = col / col[d > 0].mean(axis=0) * (1 - k) + (1 + 0.07 * sand)[..., None] * k
        ao = 1 - 0.38 * np.clip(blur(m, max(0.6, 0.7 * mm)), 0, 1)
        return {'color': col, 'normal': normal_from_height(height, size), 'ao': ao, 'rough': np.maximum(rough, 0.3) * (1 - m) + joint_rough * m, 'joint': m, 'size': size, 'source': surface().get('source') if surface else MADE}

    return make


# Laid wood ---------------------------------------------------------------------------------------


def _wood(source, size, px, id, n, lx, ly, d, seed, tone=0.1):
    """Strips cut from a scanned veneer: each from another place, a shade lighter or darker."""
    rng = np.random.default_rng(seed)
    s = source()
    flip, flop = (rng.integers(0, 2, (2, n)) * 2 - 1)[:, id]
    x, y = lx * flip + (rng.random(n) * s['size'][0])[id], ly * flop + (rng.random(n) * s['size'][1])[id]
    c = sample(s['color'] / s['color'].mean(axis=(0, 1)), s['size'], x, y)
    grey = c.mean(axis=-1)
    warm = (rng.normal(size=n) * 0.03)[id][..., None] * np.array([1, 0.1, -1.2])
    c = c * np.exp((rng.normal(size=n) * tone)[id])[..., None] * (1 + warm)
    gap = np.exp(-(np.maximum(d, 0) / 0.0006) ** 2)
    c = c * (1 - 0.72 * gap)[..., None]
    r = sample(s['rough'], s['size'], x, y)
    height = rounded(d, 0.0012) + 0.00006 * np.clip(grey - 1, -1, 0.5) + (rng.normal(size=n) * 0.0012)[id] * ly
    return {'color': c, 'normal': normal_from_height(height, size), 'ao': 1 - 0.5 * gap, 'rough': r / r.mean() * (1 + 0.3 * gap) * (1 + rng.normal(size=n) * 0.05)[id], 'size': size, 'source': s['source']}


def basket(source, block=0.21, strips=3, blocks=6, px=2048, seed=3):
    """Parquet in squares of strips, each turned from the next."""

    def make():
        size = (block * blocks, block * blocks)
        X, Y = grid(size, px)
        i, j = np.floor(X / block).astype(int), np.floor(Y / block).astype(int)
        a, b = X - (i + 0.5) * block, Y - (j + 0.5) * block
        up = (i + j) % 2 == 1
        lx, across = np.where(up, b, a), np.where(up, a, b) + block / 2
        w = block / strips
        k = np.clip(np.floor(across / w).astype(int), 0, strips - 1)
        ly = across - (k + 0.5) * w
        return _wood(source, size, px, (j * blocks + i) * strips + k, blocks * blocks * strips, lx, ly, inside(lx, ly, block, w), seed)

    return make


def herringbone(source, w=0.08, k=6, across=2, px=2048, seed=4):
    """Strips k times as long as wide, laid in a zigzag at 45 degrees to the walls."""

    def make():
        s = across * np.sqrt(2) * k * w
        X, Y = grid((s, s), px)
        p, q = (X + Y) / np.sqrt(2) / w, (Y - X) / np.sqrt(2) / w
        cx, cy = np.floor(p).astype(int), np.floor(q).astype(int)
        t = (cx - cy) % (2 * k)
        flat = t < k
        x0, y0 = np.where(flat, cx - t, cx), np.where(flat, cy, cy - (2 * k - 1 - t))
        lx = np.where(flat, p - x0, q - y0) - k / 2
        ly = np.where(flat, q - y0, p - x0) - 0.5
        # A strip's middle, in whole steps that repeat with the tile.
        mx, my = np.where(flat, 2 * x0 + k, 2 * x0 + 1), np.where(flat, 2 * y0 + 1, 2 * y0 + k)
        steps = 4 * k * across
        _, id = np.unique(((mx - my) % steps) * steps + (mx + my) % steps, return_inverse=True)
        id = id.reshape(X.shape)
        return _wood(source, (s, s), px, id, id.max() + 1, lx * w, ly * w, inside(lx * w, ly * w, k * w, w), seed)

    return make


# Plain materials: relief and gloss only ------------------------------------------------------------


def plain(size, px, relief, rough, seed=1, color=None):
    """`relief` (metres) and `rough` (share) list (strength, mm, mm up) of bumps; `color` likewise."""

    def make():
        shape = (px, px)
        mm = px / size / 1000

        def add(parts, at):
            return sum((a * specks(shape, seed + at + i, max(0.4, x * mm), max(0.4, y * mm)) for i, (a, x, y) in enumerate(parts)), np.zeros(shape))

        c = np.repeat((1 + add(color or [], 200))[..., None], 3, axis=-1)
        return {'color': np.maximum(c, 0.05), 'normal': normal_from_height(add(relief, 0), (size, size)), 'ao': np.ones(shape), 'rough': np.maximum(1 + add(rough, 100), 0.35), 'size': (size, size), 'source': MADE}

    return make


def scratched(size, px, lines, seed=1, smears=0.12):
    """Fine scratches and faint smears that only show in the shine."""

    def make():
        rng = np.random.default_rng(seed)
        out = np.zeros((px, px))
        for _ in range(lines):
            n = int(rng.uniform(0.05, 0.5) * px)
            a, bend = rng.uniform(0, 2 * np.pi), rng.normal() * 1.2 / px
            t = a + bend * np.arange(n)
            x, y = rng.uniform(0, px) + np.cumsum(np.cos(t)), rng.uniform(0, px) + np.cumsum(np.sin(t))
            out[y.astype(int) % px, x.astype(int) % px] += rng.uniform(0.05, 0.22) * np.sin(np.linspace(0, np.pi, n))
        r = 1 + blur(out, 0.45) + smears * clouds((px, px), seed + 5, px / 9, 5)
        return {'color': np.ones((px, px, 3)), 'normal': None, 'ao': np.ones((px, px)), 'rough': np.maximum(r, 0.5), 'size': (size, size), 'source': MADE}

    return make


def holes(pitch, n, r, px, wood=None):
    """Pegboard: round holes, the colour of the dark behind them given by the finish's joint."""

    def make():
        size = (pitch * n, pitch * n)
        _, lx, ly = laid(size, px, n, n)
        X, Y = grid(size, px)
        d = np.hypot(lx, ly) - r
        m = np.clip(0.5 - d * px / size[0], 0, 1)
        shape = d.shape
        col, rough, source = np.ones((*shape, 3)), 1 + 0.05 * clouds(shape, 3, px / 12), MADE
        if wood:
            s = wood()
            col, rough, source = sample(s['color'], s['size'], X, Y), sample(s['rough'], s['size'], X, Y), s['source']
            col, rough = col / col.mean(axis=(0, 1)), rough / rough.mean()
        height = np.where(d > 0, rounded(d, 0.0008), -0.0012) + 0.000004 * specks(shape, 5, px / size[0] / 1000)
        k = m[..., None]
        return {'color': col * (1 - k) + k, 'normal': normal_from_height(height, size), 'ao': 1 - 0.7 * np.clip(blur(m, 1), 0, 1), 'rough': rough * (1 - m) + 1.5 * m, 'joint': m, 'size': size, 'source': source}

    return make


def keys(px=1024, n=16, size=0.3):
    """Keycaps: a sloping skirt, a slightly hollow top, the dark well between (the finish's joint)."""

    def make():
        id, lx, ly = laid((size, size), px, n, n)
        p = size / n
        d = inside(lx, ly, p - 0.0012, p - 0.0012, 0.0015)
        m = np.clip(0.5 - d * px / size, 0, 1)
        top = np.clip(d / 0.0026, 0, 1)
        top = top * top * (3 - 2 * top)
        height = np.where(d > 0, 0.0022 * top - 0.0005 * top * (1 - (np.hypot(lx, ly) / (p * 0.5)) ** 2), -0.0015) + 0.000003 * specks(lx.shape, 2, 0.6)
        tone = (0.93 + 0.07 * top) * (1 - m) + m
        return {'color': np.repeat(tone[..., None], 3, -1), 'normal': normal_from_height(height, (size, size)), 'ao': 1 - 0.55 * np.clip(blur(np.clip(1 - d / 0.0015, 0, 1), 2), 0, 1), 'rough': 1 + 0.05 * specks(lx.shape, 4, 1) + 0.3 * m, 'joint': m, 'size': (size, size), 'source': MADE}

    return make


def pile(size=0.4, px=1024, pitch=0.0042, seed=9):
    """Cut wool pile: tufts close together, each a little higher, lighter or darker than the next."""

    def make():
        rng = np.random.default_rng(seed)
        n = round(size / pitch)
        X, Y = grid((size, size), px)
        x, y = X / size * n, Y / size * n
        i, j = np.floor(x).astype(int), np.floor(y).astype(int)
        jx, jy = rng.uniform(0.12, 0.88, (2, n, n))
        up, light = rng.normal(size=(2, n, n))
        best, who = np.full(X.shape, 9.0), np.zeros(X.shape, int)
        for a in (-1, 0, 1):
            for b in (-1, 0, 1):
                ii, jj = (i + a) % n, (j + b) % n
                d = np.hypot(x - (i + a) - jx[jj, ii], y - (j + b) - jy[jj, ii])
                near = d < best
                best, who = np.where(near, d, best), np.where(near, jj * n + ii, who)
        mm = px / size / 1000
        fibres = specks(X.shape, seed + 1, 0.3 * mm)
        deep = np.clip(best, 0, 1) ** 2
        height = blur(-0.0022 * deep + 0.00035 * up.ravel()[who] + 0.00016 * fibres, 0.6)
        lie = clouds(X.shape, seed + 2, 55 * mm, 3)
        tone = 1 + 0.055 * light.ravel()[who] + 0.05 * fibres + 0.025 * lie - 0.42 * deep
        return {'color': np.repeat(np.maximum(tone, 0.2)[..., None], 3, -1), 'normal': normal_from_height(height, (size, size)), 'ao': 1 - 0.5 * np.clip(deep, 0, 1), 'rough': 1 + 0.02 * lie, 'size': (size, size), 'source': MADE}

    return make


def ripples(size=1.6, px=512, seed=8):
    """Water moved by a light wind."""

    def make():
        X, Y = grid((size, size), px)
        rng = np.random.default_rng(seed)
        h = np.zeros(X.shape)
        for _ in range(60):
            a, b = rng.integers(-16, 17, 2)
            f = np.hypot(a, b)
            if f < 2:
                continue
            h += 0.014 / f ** 1.5 * np.sin(2 * np.pi * (a * X + b * Y) / size + rng.uniform(0, 7))
        return {'color': None, 'normal': normal_from_height(h, (size, size)), 'ao': None, 'rough': None, 'size': (size, size), 'source': MADE}

    return make


# Roofs. v runs up the slope ------------------------------------------------------------------------


def pantiles(size=1.5, px=1024, cols=6, rows=5, seed=11):
    """Curved clay tiles in courses: each course's lower edge lies on the one below."""

    def make():
        rng = np.random.default_rng(seed)
        id, lx, ly = laid((size, size), px, cols, rows)
        w, h = size / cols, size / rows
        n, mm, shape = cols * rows, px / size / 1000, id.shape
        u, t = lx / w + 0.5, ly / h + 0.5
        # A roll on the left, a shallow pan on the right.
        roll = np.where(u < 0.42, np.sin(np.pi * u / 0.42) ** 0.8 * 0.034, -0.011 * np.sin(np.pi * (u - 0.42) / 0.58) ** 0.9)
        lift = 0.016 * (1 - t)
        lip = rounded(ly + h / 2, 0.006)
        height = roll + lift + lip + 0.00035 * clouds(shape, seed, 14 * mm, 5) + (rng.normal(size=n) * 0.012)[id] * lx
        under = np.exp(-(1 - t) * h / 0.018)
        side = np.exp(-((np.minimum(u, 1 - u) * w) / 0.004) ** 2) + 0.6 * np.exp(-(((u - 0.42) * w) / 0.012) ** 2)
        tone = np.exp((rng.normal(size=n) * 0.13)[id]) * (1 + 0.1 * clouds(shape, seed + 9, 60 * mm, 6)) * (1 - 0.65 * under) * (1 - 0.4 * np.clip(side, 0, 1))
        hue = 1 + (rng.normal(size=n) * 0.05)[id][..., None] * np.array([-0.3, 0.6, 1])
        return {'color': np.maximum(tone, 0.05)[..., None] * hue, 'normal': normal_from_height(height, (size, size)), 'ao': (1 - 0.7 * under) * (1 - 0.35 * np.clip(side, 0, 1)), 'rough': 1 + 0.08 * clouds(shape, seed + 3, 20 * mm), 'size': (size, size), 'source': MADE}

    return make


def slates(size=1.6, px=1024, cols=5, rows=8, seed=12):
    """Split slates laid half over each other."""

    def make():
        rng = np.random.default_rng(seed)
        id, lx, ly = laid((size, size), px, cols, rows, 0.5)
        w, h = size / cols, size / rows
        n, mm, shape = cols * rows, px / size / 1000, id.shape
        d = np.minimum(w / 2 - 0.0015 - np.abs(lx), ly + h / 2) + 0.0008 * clouds(shape, seed, 10 * mm, 4)
        t = ly / h + 0.5
        cleft = clouds(shape, seed + 4, 40 * mm, 6)
        steps = np.round(specks(shape, seed + 5, 26 * mm, 18 * mm) * 1.3) / 1.3
        height = 0.007 * (1 - t) + rounded(np.maximum(d, 0), 0.003) + 0.00035 * cleft + 0.0005 * blur(steps, 1) + (rng.normal(size=n) * 0.006)[id] * lx
        gap = np.clip(1 - np.maximum(w / 2 - np.abs(lx), 0) / 0.004, 0, 1)
        under = np.exp(-(1 - t) * h / 0.01)
        dark = (1 - 0.7 * gap) * (1 - 0.6 * under)
        tone = np.exp((rng.normal(size=n) * 0.17)[id]) * (1 + 0.07 * cleft) * dark
        hue = 1 + (rng.normal(size=n) * 0.035)[id][..., None] * np.array([1, 0, -1])
        return {'color': np.maximum(tone, 0.05)[..., None] * hue, 'normal': normal_from_height(height, (size, size)), 'ao': dark, 'rough': 1 + 0.1 * cleft + (rng.normal(size=n) * 0.1)[id], 'size': (size, size), 'source': MADE}

    return make


def seams(size=2.0, px=1024, n=4, seed=13):
    """Metal sheets with folded seams standing between them, running up the slope."""

    def make():
        X, _ = grid((size, size), px)
        p = size / n
        x = np.abs((X + p / 2) % p - p / 2)
        shape, mm = X.shape, px / size / 1000
        seam = 1 / (1 + np.exp((x - 0.011) / 0.0014))
        height = 0.022 * seam + 0.0006 * specks(shape, seed, 70 * mm, 220 * mm) * np.clip(x / 0.05, 0, 1)
        shade = np.exp(-np.maximum(x - 0.011, 0) / 0.012) * (1 - seam)
        tone = (1 + 0.025 * clouds(shape, seed + 2, 120 * mm, 6)) * (1 - 0.4 * shade)
        return {'color': np.repeat(tone[..., None], 3, -1), 'normal': normal_from_height(height, (size, size)), 'ao': 1 - 0.55 * shade, 'rough': 1 + 0.08 * clouds(shape, seed + 7, 60 * mm, 6), 'size': (size, size), 'source': MADE}

    return make


def membrane(size=2.0, px=1024, seed=14):
    """Roofing felt with mineral grit, in metre-wide strips that overlap."""

    def make():
        X, _ = grid((size, size), px)
        shape, mm = X.shape, px / size / 1000
        x = X % 1.0
        edge = x + 0.0015 * specks(shape, seed, 30 * mm)
        height = 0.004 * np.clip(1 - edge / 0.9, 0, 1) + 0.00022 * specks(shape, seed + 1, 0.6) + 0.0009 * specks(shape, seed + 2, 60 * mm)
        line = np.exp(-(np.minimum(x, 1 - x) / 0.006) ** 2)
        tone = (1 + 0.1 * specks(shape, seed + 3, 0.6) + 0.05 * clouds(shape, seed + 4, 200 * mm, 6)) * (1 - 0.5 * line)
        return {'color': np.repeat(np.maximum(tone, 0.1)[..., None], 3, -1), 'normal': normal_from_height(height, (size, size)), 'ao': 1 - 0.4 * line, 'rough': 1 + 0.04 * clouds(shape, seed + 5, 50 * mm), 'size': (size, size), 'source': MADE}

    return make


def changed(source, grey=None, size=None, soften=None):
    """A scan with less colour (`grey` 0..1), at another size, or with less contrast (`soften`)."""

    def make():
        s = dict(source())
        c = s['color'] / s['color'].mean(axis=(0, 1))
        if grey is not None:
            c = c + (c.mean(axis=-1, keepdims=True) - c) * grey
        if soften is not None:
            c = 1 + (c - 1) * soften
        s['color'] = np.maximum(c, 0.02)
        s['size'] = size or s['size']
        return s

    return make
