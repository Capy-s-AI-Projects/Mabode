"""House plants: trunks and stems as tubes, every leaf a real curved blade."""
import math
import random

from mabode_kit import blade, circle, join, move, prism, put_leaf, soften, smooth_path, sweep, turned, ellipse
from registry import item


def pot(m, r, h, wall=0.008, foot=0.82):
    """A tapered pot with a rolled rim, filled with soil nearly to the top."""
    o = turned([(0, 0), (r * foot - 0.006, 0), (r * foot, 0.005), (r * 0.93, h * 0.6), (r, h - 0.006), (r - 0.002, h - 0.001), (r - wall / 2, h), (r - wall + 0.001, h - 0.002), (r - wall, h - 0.012), (r - wall - 0.004, h - 0.05)], 48)
    m.part('Pot', o, 'pot', w='stretch', d='stretch', h='start')
    s = soften(prism(ellipse(2 * r - 2 * wall, 2 * r - 2 * wall, 40), 0.02, (0, 0, h - 0.045), 0), 0.004, 0.02)
    m.part('Soil', s, 'soil', w='stretch', d='stretch', h='start')
    return h - 0.03


@item('plant-fig', 0.55, 0.55, 1.7)
def fig(m, stems=3, leaves=17):
    """A fiddle-leaf fig: a few woody stems, big waisted leaves climbing them in a spiral."""
    w, d, h = m.size
    top = pot(m, 0.155, 0.29)
    rnd = random.Random(4)

    def fiddle(t):
        return (math.sin(math.pi * t ** 1.35) ** 0.62) * (0.62 + 0.38 * t) * (1 - 0.18 * math.exp(-((t - 0.38) / 0.12) ** 2)) if 0 < t < 1 else 0

    all_leaves, wood = [], []
    for k in range(stems):
        a0 = math.tau * k / stems + 0.5
        height = h - 0.17 - (0, 0.26, 0.5)[k % 3]
        lean = 0.075 + 0.02 * k
        pts = smooth_path([(math.cos(a0) * 0.03, math.sin(a0) * 0.03, top - 0.03), (math.cos(a0) * 0.045, math.sin(a0) * 0.045, 0.6), (math.cos(a0 + 0.5) * lean * 0.9, math.sin(a0 + 0.5) * lean * 0.9, height * 0.72), (math.cos(a0 + 0.8) * lean, math.sin(a0 + 0.8) * lean, height)], 7)
        wood.append(sweep(pts, circle(1, 9), scale=lambda t: 0.0115 - 0.0075 * t))
        for i in range(leaves):
            f = 0.3 + 0.7 * (i / (leaves - 1)) ** 0.9 if k == 0 else 0.42 + 0.58 * i / (leaves - 1)
            p = pts[min(len(pts) - 1, int(f * (len(pts) - 1)))]
            turn = math.degrees(a0) + i * 137.5 + rnd.uniform(-14, 14)
            size = (0.185 + 0.05 * math.sin(math.pi * min(1, i / leaves + 0.15))) * rnd.uniform(0.86, 1.08) * (0.62 if i == leaves - 1 else 1)
            tilt = 12 + 58 * (i / leaves) ** 1.6 + rnd.uniform(-9, 9)
            leaf = blade(size, size * 0.66, fiddle, droop=rnd.uniform(0.5, 1.1), fold=rnd.uniform(0.12, 0.3), wave=0.12, segs=7, seed=k * 100 + i)
            for v in leaf.data.vertices:
                v.co.x += 0.022
            stalk = sweep([(0, 0, 0), (0.012, 0, 0.001), (0.026, 0, 0.0)], circle(0.0022, 5))
            all_leaves.append(put_leaf(join(leaf, stalk), p, turn, tilt, rnd.uniform(-16, 16)))
    m.part('Stems', join(*wood), 'stem', w='centre', d='centre', h='stretch', uv='own')
    m.part('Leaves', join(*all_leaves), 'leaves', w='stretch', d='stretch', h='stretch', uv='own')
    m.zones(h=(0.3, h))
