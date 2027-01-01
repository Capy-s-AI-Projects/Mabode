"""Which texture sets there are. See assets/textures.py for what the options do."""
import numpy as np
from __main__ import ambientcg, normal_from_height, polyhaven, resize  # noqa: F401  (the sources live in textures.py)
from surfaces import basket, changed, herringbone, holes, keys, membrane, pantiles, pile, plain, ripples, scratched, seams, slates, tiles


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


VENEER = polyhaven('oak_veneer_01', rotate=True)
MARBLE = changed(ambientcg('Marble001', size=(2.0, 2.0)), grey=0.6, soften=1.5)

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
    # Tiles and brick. Their joints take the finish's `joint` colour.
    'marble': {'make': MARBLE, 'normal': False},
    'marble-tiles': {'make': tiles((2.4, 2.4), 2048, 4, 4, 0.002, corner=0.0005, edge=0.001, tilt=0.0006, wave=0, tone=0.02, mottle=0, seed=21, surface=MARBLE), 'normal_px': 1024, 'loss': 1.3},
    'tiles-wall': {'make': tiles((0.6, 0.6), 1024, 4, 4, 0.0025, edge=0.0016, wave=0.00006, wave_mm=14, tilt=0.004, tone=0.018, seed=22), 'px': 1024},
    'tiles-floor': {'make': tiles((1.2, 1.2), 1024, 4, 4, 0.0032, edge=0.0014, wave=0.00004, wave_mm=40, tilt=0.0015, grain=0.000006, tone=0.022, mottle=0.012, joint_rough=2.2, seed=23), 'px': 1024},
    'tiles-clay': {'make': tiles((0.8, 0.8), 1024, 4, 4, 0.006, corner=0.004, edge=0.003, rag=0.0004, wave=0.0002, wave_mm=30, tilt=0.004, grain=0.00006, tone=0.1, mottle=0.07, hue=0.025, pits=0.0004, joint_rough=1.3, seed=24), 'px': 1024},
    'subway': {'make': tiles((0.6, 0.6), 1024, 4, 8, 0.0022, bond=0.5, edge=0.0018, wave=0.00007, wave_mm=12, tilt=0.006, tone=0.02, seed=25), 'px': 1024},
    'brick': {'make': tiles((0.9, 0.9), 1024, 4, 12, 0.01, bond=0.5, corner=0.003, edge=0.004, depth=0.005, rag=0.0007, wave=0.0004, wave_mm=18, tilt=0.012, grain=0.00016, tone=0.2, mottle=0.11, hue=0.05, pits=0.0014, joint_rough=1.1, seed=26), 'px': 1024, 'loss': 2},
    # Floors
    'parquet': {'make': basket(VENEER), 'loss': 1.5},
    'herringbone': {'make': herringbone(VENEER), 'loss': 1.5},
    'terrazzo': {'make': ambientcg('Terrazzo013', size=(0.75, 0.75)), 'normal': False},
    'granite': {'make': ambientcg('Granite002A', size=(0.6, 0.6)), 'px': 1024, 'contrast': 1.3, 'normal': False},
    'quartz': {'make': changed(ambientcg('Granite002A', size=(0.6, 0.6)), grey=1, size=(0.3, 0.3), soften=0.22), 'px': 512, 'arm_px': 512, 'normal': False},
    'concrete': {'make': ambientcg('Concrete034', size=(2.4, 1.2)), 'px': 2048, 'relief': 0.35},
    'carpet': {'make': pile(), 'px': 1024, 'loss': 2, 'color_loss': 0.76, 'arm_px': 512},
    # Upholstery
    'velvet': {'make': plain(0.6, 1024, [(0.00022, 30, 20), (0.00005, 7, 5), (0.00005, 0.6, 0.6)], [(0.05, 25, 16)], 41, [(0.055, 32, 20), (0.035, 9, 6), (0.05, 0.6, 0.6)]), 'px': 1024, 'arm_px': 256},
    'boucle': {'make': changed(polyhaven('curly_teddy_natural'), size=(0.42, 0.42)), 'px': 1024, 'relief': 1.3, 'contrast': 1.3},
    # Plain materials: only relief and shine
    'lacquer': {'make': plain(0.25, 512, [(0.0000022, 2.2, 2.2), (0.000005, 9, 9)], [(0.03, 1, 1), (0.02, 0.5, 0.5)], 31), 'color': False, 'normal_px': 512, 'arm_px': 512},
    'powder': {'make': plain(0.12, 512, [(0.000009, 0.9, 0.9), (0.000004, 0.4, 0.4)], [(0.05, 1, 1), (0.05, 0.5, 0.5)], 32), 'color': False, 'normal_px': 512, 'arm_px': 512},
    'brushed': {'make': plain(0.3, 1024, [(0.0000009, 40, 0.3), (0.0000005, 12, 0.2)], [(0.05, 45, 0.3), (0.05, 15, 0.2)], 33, [(0.014, 50, 0.3)]), 'px': 1024, 'normal_px': 512},
    'polished': {'make': scratched(0.4, 512, 260, 34, 0), 'color': False, 'normal': False, 'arm_px': 512},
    'smudges': {'make': scratched(0.6, 512, 40, 35, 0.08), 'color': False, 'normal': False, 'arm_px': 512},
    'plastic': {'make': plain(0.06, 512, [(0.0000045, 0.35, 0.35), (0.000003, 0.8, 0.8)], [(0.06, 0.4, 0.4)], 36), 'color': False, 'normal_px': 512, 'arm_px': 512},
    'glaze': {'make': plain(0.3, 512, [(0.00002, 12, 12), (0.000004, 4, 4)], [(0.03, 2, 2)], 37), 'color': False, 'normal_px': 512, 'arm_px': 512},
    'clay': {'make': plain(0.3, 512, [(0.00003, 0.8, 0.8), (0.00006, 9, 9)], [(0.06, 10, 10), (0.05, 0.6, 0.6)], 38, [(0.02, 9, 9), (0.03, 2.2, 2.2), (0.05, 0.5, 0.5)]), 'px': 512, 'normal_px': 512, 'arm_px': 512},
    'peel': {'make': plain(0.06, 512, [(0.00007, 0.7, 0.7), (0.00002, 2, 2)], [(0.05, 1, 1)], 39, [(0.02, 1.5, 1.5), (0.03, 0.6, 0.6)]), 'px': 512, 'normal_px': 512, 'arm_px': 256},
    'paper': {'make': plain(0.3, 1024, [(0.000016, 0.5, 0.5), (0.000012, 2.5, 0.4), (0.00002, 1.6, 1.6)], [(0.04, 12, 12), (0.05, 0.6, 0.6)], 40), 'color': False, 'normal_px': 1024, 'arm_px': 512},
    'water': {'make': ripples(), 'color': False, 'arm': False, 'normal_px': 512},
    # Special things
    'pegboard': {'make': holes(0.025, 4, 0.0025, 512), 'px': 512, 'normal_px': 512, 'arm_px': 512},
    'pegboard-oak': {'make': holes(0.025, 20, 0.0025, 2048, VENEER), 'px': 1024, 'arm_px': 1024, 'normal_px': 1024},
    'keys': {'make': keys(), 'px': 512, 'normal_px': 1024, 'arm_px': 1024},
    'wicker': {'make': ambientcg('Wicker011A', size=(0.24, 0.24)), 'px': 1024, 'relief': 1.2},
    # Roofs
    'roof-tiles': {'make': pantiles(), 'px': 1024},
    'roof-slate': {'make': slates(), 'px': 1024},
    'roof-seams': {'make': seams(), 'px': 1024},
    'roof-membrane': {'make': membrane(), 'px': 1024},
}
