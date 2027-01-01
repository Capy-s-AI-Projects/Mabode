"""
Makes the surface textures (`pip install numpy pillow`, and the `ktx` tool from KTX-Software 4.4):

    python assets/textures.py                every set
    python assets/textures.py oak linen      some sets
    python assets/textures.py --list

A set is what a finish is made of, at its true size. Each has up to three maps in public/textures/<set>/:
  color.ktx2    the surface's colour divided by its average, so a finish's own colour tints it and
                the average on screen is exactly that colour (the variation keeps its hue)
  normal.ktx2   the relief
  arm.ktx2      red: soft shadow in the creases; green: roughness divided by its average;
                blue: where the joints between tiles are (they take the finish's own joint colour)
plus swatch.webp, a small picture of the colour map for lists.

Rules: u runs along the grain (wood) or the warp (cloth); sizes are metres; everything must tile.
Every source must be CC0 or made here. The sources end up in assets/SOURCES.md.
"""
import io
import json
import os
import shutil
import subprocess
import sys
import urllib.request

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, 'kit'))
OUT = os.path.join(HERE, '..', 'public', 'textures')
CACHE = os.path.join(HERE, '.cache')
INDEX = os.path.join(HERE, '..', 'src', 'catalog', 'textures')
KTX = os.environ.get('KTX', 'ktx')


def to_linear(v):
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def to_srgb(v):
    v = np.clip(v, 0, 1)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - 0.055)


def fetch(url, name):
    """Downloads once. The service only sees a generic client name."""
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        req = urllib.request.Request(url, headers={'User-Agent': 'asset-build/1.0'})
        with urllib.request.urlopen(req, timeout=120) as r, open(path + '.part', 'wb') as f:
            shutil.copyfileobj(r, f)
        os.replace(path + '.part', path)
    return path


def read(path):
    """An image as floats 0..1, RGB."""
    return np.asarray(Image.open(path).convert('RGB'), dtype=np.float32) / 255


def resize(img, w, h):
    """Averages down (or up) channel by channel in float."""
    ch = [np.asarray(Image.fromarray(img[..., i].astype(np.float32), 'F').resize((w, h), Image.Resampling.LANCZOS)) for i in range(img.shape[2])]
    return np.stack(ch, axis=-1)


def fit_tile(img, w, h):
    """Resizes a repeating picture without a seam at its edges."""
    H, W = img.shape[:2]
    if (W, H) == (w, h):
        return img
    a, b = max(1, W // 16), max(1, H // 16)
    big = resize(np.pad(img, ((b, b), (a, a), (0, 0)), mode='wrap'), w + 2 * round(a * w / W), h + 2 * round(b * h / H))
    x, y = round(a * w / W), round(b * h / H)
    return big[y:y + h, x:x + w]


def turn(color, normal, arm):
    """Turns a set by a quarter, so the grain runs along u. The relief's directions turn with it."""
    n = np.rot90(normal, 1).copy()
    x, y = n[..., 0].copy(), n[..., 1].copy()
    n[..., 0], n[..., 1] = 1 - y, x
    return np.rot90(color, 1), n, np.rot90(arm, 1)


def flatten_blotches(color, amount):
    """Evens out light and dark patches wider than about a fifth of the tile, which show repeats."""
    h, w, _ = color.shape
    small = resize(color, 32, 32)
    f = np.fft.fft2(small, axes=(0, 1))
    ky, kx = np.meshgrid(np.fft.fftfreq(32) * 32, np.fft.fftfreq(32) * 32, indexing='ij')
    keep = np.exp(-(kx ** 2 + ky ** 2) / 8)[..., None]
    low = np.real(np.fft.ifft2(f * keep, axes=(0, 1)))
    # Wrap-around upscaling keeps the tile seamless.
    pad = np.pad(low, ((8, 8), (8, 8), (0, 0)), mode='wrap')
    big = resize(pad, w * 48 // 32, h * 48 // 32)
    big = big[h // 4: h // 4 + h, w // 4: w // 4 + w]
    mean = color.mean(axis=(0, 1))
    return color * (mean / np.maximum(big, 1e-3)) ** amount


# Sources ----------------------------------------------------------------------------------------


def polyhaven(id, px='2k', rotate=False, even=0.6, size=None):
    """A Poly Haven texture (CC0). Its real size comes with it."""

    def make():
        info = json.load(open(fetch(f'https://api.polyhaven.com/info/{id}', f'{id}.info.json')))
        files = json.load(open(fetch(f'https://api.polyhaven.com/files/{id}', f'{id}.files.json')))
        maps = [read(fetch(files[k][px]['jpg']['url'], f'{id}_{k}_{px}.jpg')) for k in ('Diffuse', 'nor_gl', 'arm')]
        w, h = size or [d / 1000 for d in info['dimensions'][:2]]
        color, normal, arm = maps
        if rotate:
            color, normal, arm = turn(color, normal, arm)
            w, h = h, w
        color = to_linear(color)
        if even:
            color = flatten_blotches(color, even)
        return {'color': color, 'normal': normal, 'ao': arm[..., 0], 'rough': arm[..., 1], 'size': (w, h), 'source': f'Poly Haven, [{info["name"]}](https://polyhaven.com/a/{id}), CC0'}

    return make


def ambientcg(id, px='2K', rotate=False, even=0.6, size=None):
    """An ambientCG texture (CC0). `size` in metres is needed when the site does not give one."""
    import zipfile

    def make():
        z = zipfile.ZipFile(fetch(f'https://ambientcg.com/get?file={id}_{px}-JPG.zip', f'{id}_{px}.zip'))

        def one(kind):
            names = [n for n in z.namelist() if n.endswith(f'_{kind}.jpg')]
            return read(io.BytesIO(z.read(names[0]))) if names else None

        color, normal, rough, ao = one('Color'), one('NormalGL'), one('Roughness'), one('AmbientOcclusion')
        arm = np.stack([ao[..., 0] if ao is not None else np.ones(rough.shape[:2]), rough[..., 0], rough[..., 0]], axis=-1)
        w, h = size
        if rotate:
            color, normal, arm = turn(color, normal, arm)
            w, h = h, w
        color = to_linear(color)
        if even:
            color = flatten_blotches(color, even)
        return {'color': color, 'normal': normal, 'ao': arm[..., 0], 'rough': arm[..., 1], 'size': (w, h), 'source': f'ambientCG, [{id}](https://ambientcg.com/a/{id}), CC0'}

    return make


def normal_from_height(height, size, strength=1.0):
    """The relief of a height map (metres), seamless. `size` is the tile's (w, h) in metres."""
    H, W = height.shape
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * size[0] / W) * strength
    # Rows run downwards while v runs up.
    dy = -(np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * size[1] / H) * strength
    n = np.stack([-dx, -dy, np.ones_like(height)], axis=-1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return (n + 1) / 2


# Writing ----------------------------------------------------------------------------------------


def ktx(img, path, srgb, mode, loss=1.0):
    """`loss` above 1 makes a smaller, slightly rougher file: for busy surfaces, which hide it."""
    tmp = path + '.png'
    Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)).save(tmp, compress_level=1)
    args = [KTX, 'create', '--format', 'R8G8B8_SRGB' if srgb else 'R8G8B8_UNORM', '--assign-oetf', 'srgb' if srgb else 'linear', '--generate-mipmap', '--mipmap-wrap', 'wrap', '--threads', '2']
    if mode == 'small':
        args += ['--encode', 'basis-lz', '--clevel', '2', '--qlevel', str(round(190 / loss))]
    else:
        args += ['--encode', 'uastc', '--uastc-quality', '1', '--uastc-rdo', '--uastc-rdo-l', str(1.6 * loss), '--zstd', '18']
        if mode == 'fine':
            args += ['--normalize']
    r = subprocess.run([*args, tmp, path], capture_output=True, text=True)
    os.remove(tmp)
    if r.returncode:
        raise RuntimeError(r.stderr)


def write(name, spec):
    s = spec['make']()
    folder = os.path.join(OUT, name)
    shutil.rmtree(folder, ignore_errors=True)
    os.makedirs(folder)
    w, h = s['size']
    entry = {'size': [round(w, 4), round(h, 4)]}
    px = spec.get('px', 2048)

    def fit(img, p):
        # Longer sides get more pixels, as powers of two.
        k = 2 ** round(np.log2(max(w, h) / min(w, h)))
        a, b = (p, p // k) if w >= h else (p // k, p)
        return fit_tile(img if img.ndim == 3 else img[..., None], a, b)

    if spec.get('color', True):
        c = fit(s['color'], px)
        # The average is taken as the eye does: over the whole tile, in light.
        c = np.maximum(c / c.mean(axis=(0, 1)), 0)
        contrast = spec.get('contrast', 1)
        if contrast != 1:
            c = 1 + (c - 1) * contrast
        gain = float(min(4, max(1.05, np.percentile(c, 99.7))))
        out = to_srgb(np.clip(c / gain, 0, 1))
        joint = fit(s['joint'], px) if 'joint' in s else None
        ktx(out, os.path.join(folder, 'color.ktx2'), True, 'small', spec.get('color_loss', spec.get('loss', 1)))
        entry['gain'] = round(gain, 4)
        p = min(out.shape[0], out.shape[1])
        crop = to_srgb(np.clip(resize(np.clip(c[:p, :p], 0, 4), 96, 96) / 1.6, 0, 1))
        if joint is not None:
            # Joints are see-through in the little picture: the app puts their colour there.
            crop = np.concatenate([crop, 1 - np.clip(resize(joint[:p, :p], 96, 96), 0, 1)], axis=-1)
        Image.fromarray((crop * 255).astype(np.uint8)).save(os.path.join(folder, 'swatch.webp'), quality=80, method=6)
        entry['swatch'] = 1.6
    if spec.get('normal', True):
        n = fit(s['normal'], spec.get('normal_px', 1024)) * 2 - 1
        n[..., :2] *= spec.get('relief', 1)
        n[..., 2] = np.maximum(n[..., 2], 0.05)
        n /= np.linalg.norm(n, axis=-1, keepdims=True)
        ktx((n + 1) / 2, os.path.join(folder, 'normal.ktx2'), False, 'fine', spec.get('loss', 1))
        entry['normal'] = True
    if spec.get('arm', True):
        ao, r = fit(s['ao'], spec.get('arm_px', 1024)), fit(s['rough'], spec.get('arm_px', 1024))
        r = r / r.mean()
        rg = float(min(3, max(1.05, np.percentile(r, 99.7))))
        joint = fit(s['joint'], spec.get('arm_px', 1024)) if 'joint' in s else np.zeros_like(ao)
        # Three maps that differ need the better format; two that rise and fall together do not.
        ktx(np.concatenate([ao, np.clip(r / rg, 0, 1), joint], axis=-1), os.path.join(folder, 'arm.ktx2'), False, 'mask' if 'joint' in s else 'small', spec.get('loss', 1))
        entry['rough'] = round(rg, 4)
        if 'joint' in s:
            entry['joint'] = True
    bytes = sum(os.path.getsize(os.path.join(folder, f)) for f in os.listdir(folder))
    entry['source'] = s['source']
    os.makedirs(INDEX, exist_ok=True)
    with open(os.path.join(INDEX, f'{name}.json'), 'w') as f:
        f.write(json.dumps(entry, ensure_ascii=False) + '\n')
    print(f"{name}: {w:.2f} x {h:.2f} m, {bytes / 1024:.0f} KB", flush=True)


def main():
    from texture_sets import SETS
    if '--list' in sys.argv:
        print('\n'.join(SETS))
        return
    names = [a for a in sys.argv[1:] if not a.startswith('-')] or list(SETS)
    for n in names:
        if n not in SETS:
            sys.exit(f'No such texture set: {n}')
        write(n, SETS[n])


if __name__ == '__main__':
    main()
