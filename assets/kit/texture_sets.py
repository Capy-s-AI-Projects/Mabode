"""Which texture sets there are. See assets/textures.py for what the options do."""
import numpy as np
from __main__ import ambientcg, normal_from_height, polyhaven, resize  # noqa: F401  (the sources live in textures.py)


def noise(px, cells, seed, octaves=4):
    """Seamless cloudy noise, 0..1 with an average near a half."""
    rng = np.random.default_rng(seed)
    out, amp, total = np.zeros((px, px), np.float32), 1.0, 0.0
    for o in range(octaves):
        n = cells * 2 ** o
        if n > px // 2:
            break
        g = np.pad(rng.random((n, n), np.float32), ((4, 4), (4, 4)), mode='wrap')[..., None]
        big = resize(g, px * (n + 8) // n, px * (n + 8) // n)[..., 0]
        e = px * 4 // n
        out += amp * big[e:e + px, e:e + px]
        total += amp
        amp *= 0.5
    return out / total


def leaf():
    """One leaf, filling the tile: u from stalk to tip, the midrib along the middle, side veins."""
    px = 1024
    v, u = np.meshgrid((np.arange(px) + 0.5) / px, (np.arange(px) + 0.5) / px, indexing='ij')
    s = np.abs(v - 0.5) * 2
    rib = np.exp(-(s / (0.035 - 0.02 * u)) ** 2)
    # Side veins leave the midrib every so often and curve towards the tip.
    phase = (u - 0.32 * s ** 1.4) * 11
    d = np.abs(phase - np.round(phase)) / 11
    veins = np.exp(-(d / 0.006) ** 2) * np.clip(1.15 - s, 0, 1)
    cells = noise(px, 32, 5, 4)
    puff = (np.cos((phase - np.round(phase)) * np.pi) ** 2) * 0.0009 * np.clip(1 - s * 0.7, 0, 1)
    height = puff - veins * 0.0004 - rib * 0.0010 + cells * 0.00025
    tone = 1 + 0.45 * rib + 0.22 * veins + 0.35 * (noise(px, 3, 7) - 0.5) + 0.2 * (cells - 0.5) - 0.12 * s ** 4
    color = np.stack([tone * (1 + 0.25 * (rib + veins * 0.5)), tone, tone * (1 - 0.1 * rib)], -1)
    rough = 1 + 0.25 * (cells - 0.5) - 0.1 * rib
    return {'color': color.astype(np.float32), 'normal': normal_from_height(height, (0.3, 0.15)).astype(np.float32), 'ao': np.ones((px, px), np.float32), 'rough': rough.astype(np.float32), 'size': (1.0, 1.0), 'source': 'Made for Mabode, CC0'}


SETS = {
    # Furniture
    'oak': {'make': polyhaven('oak_veneer_01', rotate=True)},
    'walnut': {'make': polyhaven('walnut_veneer', rotate=True)},
    'linen': {'make': polyhaven('rough_linen'), 'px': 1024},
    'leather': {'make': polyhaven('brown_leather'), 'px': 1024},
    # Plants. The UVs of leaves run 0..1, so the tile is "one metre".
    'leaf': {'make': leaf, 'px': 1024, 'normal_px': 512, 'arm_px': 256},
    # Outside
    'lawn': {'make': ambientcg('Grass004', size=(2.4, 2.4), even=0.85), 'px': 1024, 'arm': False},
    # Walls and floors
    'planks': {'make': polyhaven('laminate_floor_03', rotate=True)},
    'plaster': {'make': polyhaven('beige_wall_001'), 'px': 1024, 'contrast': 0.5},
    # Outside: what is laid on the ground.
    'gravel': {'make': polyhaven('clean_pebbles'), 'px': 1024, 'relief': 1.2},
    'paving': {'make': polyhaven('concrete_pavement_02', even=0.8), 'px': 1024},
    'setts': {'make': polyhaven('stone_tiles_03'), 'px': 1024},
    'decking': {'make': polyhaven('wood_floor_deck'), 'px': 1024, 'relief': 1.2},
    'bed': {'make': polyhaven('gravel'), 'px': 1024, 'relief': 1.2},
}
