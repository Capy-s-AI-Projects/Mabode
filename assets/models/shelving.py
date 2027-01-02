"""Bookcases, shelves and cube units, with real books, pots and woven baskets on them."""
import math
import random

from mabode_kit import board, circle, copy, join, move, prism, rounded_rect, smooth_path, sweep, tube, turned
from props import BOOK_COLOURS, Soup, pot, row, speck, stack, trailing_plant, woven
from registry import item


class Things:
    """What stands on the shelves, gathered into parts per place ('left', 'right'…) and finish."""

    def __init__(self, seed):
        self.rnd = random.Random(seed)
        self.books = {}
        self.objects = {}

    def soups(self, place):
        return self.books.setdefault(place, {})

    def add(self, place, name, slot, *objs, uv='box'):
        self.objects.setdefault((place, name, slot, uv), []).extend(objs)

    def put(self, m, rules, h='stretch'):
        for place, soups in self.books.items():
            for slot, soup in soups.items():
                what = 'Book pages' if slot == 'pages' else 'Book lettering' if slot == 'print' else f'{BOOK_COLOURS[slot]} books'
                hh = h(place) if callable(h) else h
                m.part(f'{what}, {place}', soup.object(), slot, w=rules[place], d='start', h=hh, grain='h')
        used = set()
        for (place, name, slot, uv), objs in self.objects.items():
            # A clay vase and a white one can share a place.
            if (place, name) in used:
                name = f'{name} 2'
            used.add((place, name))
            m.part(f'{name}, {place}', join(*objs), slot, w=rules[place], d='start', h=h(place) if callable(h) else h, uv=uv)

    # One group on a shelf. `x` is its outer end, `side` 1 going right from there, -1 going left.
    def group(self, kind, place, x, side, z, clear, front, depth, width):
        rnd, soups = self.rnd, self.soups(place)
        back = front + depth / 2
        mid = x + side * width / 2
        if kind in ('row', 'upright', 'small'):
            row(rnd, soups, x, width, z, clear, front, depth, side, lean=kind != 'upright', small=kind == 'small')
        elif kind in ('stack', 'stack-bowl', 'stack-pot'):
            top = stack(rnd, soups, mid, z, front + 0.01, 3 if kind == 'stack' else rnd.choice((2, 3)), min(0.215, width), min(0.165, depth))
            if kind == 'stack-bowl':
                self.add(place, 'Bowl', 'ceramic', pot([(0.024, 0), (0.05, 0.016), (0.066, 0.042)], at=(mid + 0.01, back - 0.01, top)), uv='own')
            if kind == 'stack-pot':
                self.add(place, 'Pot', 'pottery', pot([(0.026, 0), (0.042, 0.03), (0.036, 0.062), (0.022, 0.078), (0.025, 0.088)], at=(mid - 0.01, back - 0.01, top)), uv='own')
        elif kind == 'vase':
            self.add(place, 'Vase', 'pottery', pot([(0.032, 0), (0.056, 0.05), (0.052, 0.1), (0.026, 0.15), (0.022, 0.18), (0.029, 0.2)], at=(mid, back, z)), uv='own')
        elif kind == 'vases':
            self.add(place, 'Vase', 'ceramic', pot([(0.028, 0), (0.044, 0.03), (0.04, 0.075), (0.016, 0.115), (0.014, 0.15), (0.018, 0.162)], at=(mid - side * 0.035, back + 0.015, z)), uv='own')
            self.add(place, 'Pot', 'pottery', pot([(0.03, 0), (0.046, 0.024), (0.042, 0.055), (0.03, 0.068)], at=(mid + side * 0.055, back - 0.03, z)), uv='own')
        elif kind == 'bowl':
            self.add(place, 'Bowl', 'ceramic', pot([(0.034, 0), (0.07, 0.022), (0.092, 0.062)], 36, at=(mid, back, z)), uv='own')
        elif kind == 'plant':
            p, soil, green = trailing_plant(rnd, front=depth / 2 + 0.028, limit=0.03, drop=min(0.24, clear * 0.8))
            for name, slot, o in (('Plant pot', 'ceramic', p), ('Soil', 'soil', soil), ('Ivy', 'stems', green)):
                self.add(place, name, slot, move(o, mid, back, z), uv='own')


def case(m, t, z0, cols, levels, back_slot, top_over=True, plinth=True):
    """A bookcase's carcass: sides under the top, shelves let in between, a recessed plinth and back."""
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    inner = w - 2 * t
    m.zones(w=(-inner / 2, inner / 2), h=(z0 + t, h - t))
    m.part('Top', board(w, d, t, (0, 0, h - t / 2), 0.0018), 'body', w='stretch', h='end')
    for name, s, rule in (('Left side', -1, 'start'), ('Right side', 1, 'end')):
        m.part(name, board(t, d - 0.001, h - t - 0.0005, (s * (w - t) / 2, 0, (h - t) / 2), 0.0018), 'body', w=rule, h='stretch', slice_h=(z0 + t, h - 2 * t), grain='h')
    m.part('Bottom shelf', board(inner - 0.001, d - 0.012, t, (0, 0.002, z0 + t / 2), 0.0014), 'body', w='stretch', h='start')
    if plinth:
        m.part('Plinth', board(inner - 0.002, 0.016, z0 - 0.0015, (0, front + 0.034, z0 / 2), 0.001), 'body', w='stretch', h='start')
    m.part('Back panel', board(inner - 0.002, 0.005, h - z0 - t - 0.004, (0, rear - 0.0055, (z0 + h) / 2 - t / 2 + 0.0005), 0), back_slot, w='stretch', h='stretch', slice_h=(z0 + 0.05, h - 0.1), grain='h')
    for i, z in enumerate(levels):
        m.part(f'Shelf {i + 1}', board(inner - 0.001, d - 0.018, t - 0.002, (0, -0.0005, z), 0.0014), 'body', w='stretch', h='stretch')
    for c in range(1, cols):
        x = -inner / 2 + inner * c / cols
        ends = [z0 + t / 2] + list(levels) + [h - t / 2]
        for k, (a, b) in enumerate(zip(ends, ends[1:])):
            m.part(f'Upright {c}.{k + 1}' if cols > 2 else f'Upright {k + 1}', board(t - 0.002, d - 0.022, b - a - t + 0.0006, (x, 0.0005, (a + b) / 2), 0.0008), 'body', w='centre', h='stretch', grain='h')


def bookcase(m, layout, cols=1, seed=1, back='back', t=0.022, z0=0.045):
    w, d, h = m.size
    n = len(layout)
    pitch = (h - z0 - t) / n
    levels = [z0 + t / 2 + pitch * i for i in range(1, n)]
    case(m, t, z0, cols, levels, back)
    inner = w - 2 * t
    things = Things(seed)
    front, depth, clear = -d / 2 + 0.026, d - 0.055, pitch - t
    for i, groups in enumerate(layout):
        z = z0 + t / 2 + pitch * i + (t if i == 0 else t - 0.002) / 2 + 0.0006
        for place, kind, width in groups:
            edge = {'left': (-inner / 2 + 0.004, 1), 'right': (inner / 2 - 0.004, -1), 'middle left': (-t / 2 - 0.003, -1), 'middle right': (t / 2 + 0.003, 1)}[place]
            things.group(kind, 'middle' if place.startswith('middle') else place, edge[0], edge[1], z, clear, front, depth, width)
    if 'middle' in things.books:
        # Held symmetric about the upright, so these stay beside it at any width.
        for slot, soup in things.books['middle'].items():
            far = max((abs(v.x) for v in soup.v), default=0.1) + 0.0005
            for s in (-1, 1):
                speck(soup, (s * far, 0, levels[0]))
    things.put(m, {'left': 'start', 'right': 'end', 'middle': 'centre'})


@item('bookcase', 0.8, 0.3, 1.9, also=['bookcase-oak'])
def tall(m):
    bookcase(m, [
        [('left', 'upright', 0.3), ('right', 'stack', 0.21)],
        [('left', 'row', 0.36), ('right', 'vase', 0.13)],
        [('left', 'stack-bowl', 0.21), ('right', 'row', 0.31)],
        [('left', 'row', 0.33), ('right', 'plant', 0.16)],
        [('left', 'vases', 0.17), ('right', 'row', 0.32)],
    ], seed=11)


@item('bookcase-narrow', 0.45, 0.3, 1.9)
def narrow(m):
    bookcase(m, [
        [('left', 'upright', 0.37)],
        [('left', 'row', 0.27)],
        [('left', 'stack-bowl', 0.21)],
        [('right', 'row', 0.33)],
        [('left', 'small', 0.2), ('right', 'plant', 0.15)],
    ], seed=23)


@item('bookcase-wide', 1.6, 0.35, 2.0, also=['bookcase-wide-black'])
def wide(m):
    bookcase(m, [
        [('left', 'upright', 0.34), ('middle right', 'row', 0.38), ('right', 'stack', 0.17)],
        [('left', 'stack-pot', 0.21), ('middle left', 'row', 0.3), ('middle right', 'vase', 0.14), ('right', 'row', 0.34)],
        [('left', 'row', 0.42), ('middle right', 'upright', 0.24), ('right', 'bowl', 0.2)],
        [('middle left', 'row', 0.3), ('left', 'plant', 0.17), ('right', 'row', 0.4)],
        [('left', 'row', 0.3), ('middle left', 'vases', 0.17), ('middle right', 'stack-bowl', 0.21), ('right', 'small', 0.22)],
    ], cols=2, seed=5)


@item('bookcase-low', 0.8, 0.3, 1.0)
def low(m, t=0.022, z0=0.045):
    """Two tall shelves. It can grow to more than twice its height, so its books hold on to their shelf."""
    w, d, h = m.size
    inner = w - 2 * t
    pitch = (h - z0 - t) / 2
    level = z0 + t / 2 + pitch
    case(m, t, z0, 1, [level], 'back')
    front, depth, clear = -d / 2 + 0.026, d - 0.055, pitch - t
    lower, upper = Things(31), Things(47)
    z = z0 + t + 0.0006
    lower.group('row', 'bottom left', -inner / 2 + 0.004, 1, z, clear, front, depth, 0.36)
    lower.group('stack-bowl', 'bottom right', inner / 2 - 0.004, -1, z, clear, front, depth, 0.17)
    z = level + (t - 0.002) / 2 + 0.0006
    upper.group('vase', 'top left', -inner / 2 + 0.004, 1, z, clear, front, depth, 0.14)
    upper.group('row', 'top right', inner / 2 - 0.004, -1, z, clear, front, depth, 0.4)
    rules = {'bottom left': 'start', 'bottom right': 'end', 'top left': 'start', 'top right': 'end'}
    lower.put(m, rules, 'start')
    # A speck as far below the shelf as the books reach above it keeps their middle on the shelf's.
    for place, soups in upper.books.items():
        side = -1 if 'left' in place else 1
        for soup in soups.values():
            if soup.v:
                speck(soup, (side * (inner / 2 + t / 2), 0, 2 * level - max(v.z for v in soup.v)))
    upper.books = {p: s for p, s in upper.books.items() if s}
    for (place, name, slot, uv), objs in upper.objects.items():
        o = join(*objs)
        s = Soup()
        speck(s, (-(inner / 2 + t / 2), 0, 2 * level - max(v.co.z for v in o.data.vertices)))
        hidden = s.object()
        hidden.data.uv_layers.new(name='UVMap')
        upper.objects[(place, name, slot, uv)] = [o, hidden]
    upper.put(m, rules, 'centre')


@item('shelf-low', 1.2, 0.35, 0.8, also=['shelf-low-oak'])
def shelf_low(m, t=0.024, leg=0.1):
    """A low open unit: a frame of thick boards on short turned feet, open at the back above a slim rail."""
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    inner = w - 2 * t
    m.part('Top', board(w, d, t, (0, 0, h - t / 2), 0.002), 'body', w='stretch', h='end')
    m.part('Bottom', board(w, d, t, (0, 0, leg + t / 2), 0.002), 'body', w='stretch', h='start')
    side = h - leg - 2 * t - 0.001
    for name, s in (('Left side', -1), ('Right side', 1)):
        m.part(name, board(t, d - 0.004, side, (s * (w - t) / 2 - s * 0.0012, 0, leg + t + side / 2 + 0.0005), 0.0016), 'body', w='start' if s < 0 else 'end', h='stretch', grain='h')
    m.part('Upright', board(t - 0.004, d - 0.016, side, (0, 0, leg + t + side / 2 + 0.0005), 0.0012), 'body', w='centre', h='stretch', grain='h')
    mid = leg + t + side / 2
    bay = inner / 2 - (t - 0.004) / 2
    for i, s in enumerate((-1, 1)):
        m.part(f'Shelf {i + 1}', board(bay - 0.0016, d - 0.024, t - 0.004, (s * (bay / 2 + (t - 0.004) / 2), 0.002, mid + s * 0.02), 0.0014), 'body', w='centre', h='centre')
    m.part('Back panel', board(inner - 0.004, 0.005, side - 0.002, (0, rear - 0.012, mid), 0), 'back', w='stretch', h='stretch')
    for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        o = turned([(0, 0), (0.0115, 0), (0.0135, 0.002), (0.021, leg - 0.004), (0.021, leg - 0.0006), (0, leg - 0.0006)], 20, (sx * (w / 2 - 0.06), sy * (d / 2 - 0.055), 0))
        m.part(f'Foot {i + 1}', o, 'body', w='start' if sx < 0 else 'end', h='start', uv='own', grain='h')
    things = Things(8)
    fr, depth = front + 0.03, d - 0.07
    z = leg + t + 0.0006
    lo = mid - 0.02 + (t - 0.004) / 2 + 0.0006
    hi = mid + 0.02 + (t - 0.004) / 2 + 0.0006
    clear = side / 2 - 0.04
    x = inner / 2 - 0.006
    things.group('row', 'left', -x, 1, z, clear, fr, depth, 0.34)
    things.group('stack-pot', 'left', -x, 1, lo, clear, fr, depth, 0.23)
    things.group('row', 'right', x, -1, hi, clear, fr, depth, 0.27)
    things.group('stack-bowl', 'right', x, -1, z, clear, fr, depth, 0.24)
    things.put(m, {'left': 'start', 'right': 'end'})


@item('wall-shelf', 1.0, 0.22, 0.3)
def wall_shelf(m, t=0.02):
    """An open box on the wall."""
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    inner = w - 2 * t
    m.zones(w=(-inner / 2, inner / 2))
    m.part('Top', board(w, d, t, (0, 0, h - t / 2), 0.0018), 'body', w='stretch', h='end')
    m.part('Bottom', board(w, d, t, (0, 0, t / 2), 0.0018), 'body', w='stretch', h='start')
    for name, s, rule in (('Left side', -1, 'start'), ('Right side', 1, 'end')):
        m.part(name, board(t, d - 0.001, h - 2 * t - 0.001, (s * ((w - t) / 2 - 0.0004), 0, h / 2), 0.0016), 'body', w=rule, h='stretch', grain='h')
    m.part('Back panel', board(inner - 0.002, 0.006, h - 2 * t - 0.002, (0, rear - 0.005, h / 2), 0), 'back', w='stretch', h='stretch')
    things = Things(3)
    things.group('small', 'left', -inner / 2 + 0.004, 1, t + 0.0006, h - 2 * t, front + 0.022, d - 0.045, 0.2)
    things.group('vase', 'right', inner / 2 - 0.004, -1, t + 0.0006, h - 2 * t, front + 0.02, d - 0.045, 0.14)
    things.put(m, {'left': 'start', 'right': 'end'})


def bracket(x, z, rear, d, drop=0.13, bw=0.022):
    """A bent flat-bar bracket: a plate on the wall and an arm under the shelf, with two screws."""
    reach = d * 0.8
    r = 0.012
    path = [(x, rear - 0.0022, z - drop), (x, rear - 0.0022, z - r - 0.0022)]
    path += [(x, rear - 0.0022 - r + r * math.cos(math.pi / 2 * i / 5), z - 0.0022 - r + r * math.sin(math.pi / 2 * i / 5)) for i in range(1, 6)]
    path += [(x, rear - reach, z - 0.0022)]
    o = sweep(path, rounded_rect(bw, 0.004, 0.0014, 2))
    screws = [move(turned([(0.0042, 0), (0.004, 0.0012), (0.0026, 0.002), (0, 0.0022)], 12), x, rear - 0.0042, z - a, rx=90) for a in (0.045, drop - 0.018)]
    return join(o, *screws)


def floating(m, n, seed, layout, th=0.024):
    w, d, h = m.size
    rear = d / 2
    gap = (h - 0.13 - th) / (n - 1)
    bx = w / 2 - min(0.15, w * 0.18)
    things = Things(seed)
    for i in range(n):
        top = h - (n - 1 - i) * gap
        m.part(f'Shelf {i + 1}', board(w, d - 0.006, th, (0, 0.0, top - th / 2 - (0 if i < n - 1 else 0)), 0.0025), 'boards', w='stretch')
        for name, s in (('left', -1), ('right', 1)):
            m.part(f'Bracket {i + 1}, {name}', bracket(s * bx, top - th - 0.0005, rear, d), 'brackets', w='start' if s < 0 else 'end', uv='own')
        for place, kind, x, width in layout[i]:
            side = 1 if place == 'left' else -1
            things.group(kind, place, x, side, top + 0.0006, 0.24 if i == n - 1 else gap - th - 0.02, -d / 2 + 0.02, d - 0.05, width)
    return things


# Things on the top board would stand above the item's height, so the top one stays free for the user's own.
@item('wall-shelves', 0.9, 0.22, 0.6)
def wall_shelves(m):
    things = floating(m, 2, 9, [[('left', 'row', -0.4, 0.3), ('right', 'vases', 0.38, 0.17)], []])
    things.put(m, {'left': 'start', 'right': 'end'})


@item('wall-shelves-3', 0.8, 0.22, 0.9)
def wall_shelves_3(m):
    things = floating(m, 3, 14, [[('left', 'stack-pot', -0.34, 0.2), ('right', 'small', 0.36, 0.22)], [('left', 'row', -0.36, 0.28), ('right', 'plant', 0.33, 0.16)], []])
    things.put(m, {'left': 'start', 'right': 'end'})


def cubes(m, cols, rows, baskets, fill, seed, outer=0.034, t=0.016):
    """A cube unit: a thick frame round a thin grid, woven baskets in some cubes, books in others."""
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    iw, ih = w - 2 * outer, h - 2 * outer
    cw, ch = (iw - t * (cols - 1)) / cols, (ih - t * (rows - 1)) / rows
    m.part('Top', board(w, d, outer, (0, 0, h - outer / 2), 0.002), 'body', w='stretch', h='end')
    m.part('Bottom', board(w, d, outer, (0, 0, outer / 2), 0.002), 'body', w='stretch', h='start')
    for name, s in (('Left side', -1), ('Right side', 1)):
        m.part(name, board(outer, d - 0.0012, ih - 0.001, (s * ((w - outer) / 2 - 0.0006), 0, h / 2), 0.0018), 'body', w='start' if s < 0 else 'end', h='stretch', grain='h')
    for r in range(1, rows):
        m.part(f'Shelf {r}', board(iw - 0.001, d - 0.008, t, (0, 0.0005, outer + r * (ch + t) - t / 2), 0.0012), 'body', w='stretch', h='centre')
    for c in range(1, cols):
        x = -iw / 2 + c * (cw + t) - t / 2
        m.part(f'Upright {c}', join(*[board(t, d - 0.015, ch - 0.0008, (x, 0.0, outer + r * (ch + t) + ch / 2), 0.001) for r in range(rows)]), 'body', w='centre', h='stretch', grain='h')
    m.part('Back panel', board(iw - 0.002, 0.004, ih - 0.002, (0, rear - 0.007, h / 2), 0), 'body', w='stretch', h='stretch')
    things = Things(seed)
    bw, bd, bh = cw - 0.022, d - 0.05, ch - 0.05
    first = None
    for i, (c, r) in enumerate(baskets):
        x = -iw / 2 + c * (cw + t) + cw / 2
        z = outer + r * (ch + t) + 0.0006
        if first is None:
            first = woven(bw, bd, bh, 0.03, stake=0.034 if rows < 4 else 0.042, strand=0.0215 if cols < 4 or rows < 4 else 0.0265, taper=0.94, inside=True, rim=0.0075)
            tab = sweep([(-0.036, -bd / 2 * 0.985 - 0.001, bh * 0.7), (-0.034, -bd / 2 - 0.007, bh * 0.7), (0, -bd / 2 - 0.012, bh * 0.68), (0.034, -bd / 2 - 0.007, bh * 0.7), (0.036, -bd / 2 * 0.985 - 0.001, bh * 0.7)], rounded_rect(0.004, 0.024, 0.0014, 2))
        y = -0.004
        o, rim, pull = (copy(k, x, y, z) for k in (*first, tab))
        m.part(f'Basket {i + 1}', join(o, rim), 'baskets', w='centre', h='centre', uv='own')
        m.part(f'Basket pull {i + 1}', pull, 'pulls', w='centre', h='centre', uv='own')
    for c, r, kind, side, width in fill:
        x = -iw / 2 + c * (cw + t) + (0.004 if side > 0 else cw - 0.004)
        if kind in ('vase', 'vases', 'bowl', 'plant', 'stack', 'stack-bowl', 'stack-pot'):
            x += side * (cw - width) / 2 - side * 0.004
        things.group(kind, f'cube {c + 1}.{r + 1}', x, side, outer + r * (ch + t) + 0.0006, ch, front + 0.03, d - 0.12, width)
    # One set of parts for all cubes: they do not resize.
    merged = Things(0)
    for soups in things.books.values():
        for slot, s in soups.items():
            merged.soups('in the cubes').setdefault(slot, Soup()).add(s.v, s.f)
    for (_, name, slot, uv), objs in things.objects.items():
        merged.add('in the cubes', name, slot, *objs, uv=uv)
    merged.put(m, {'in the cubes': 'centre'}, 'centre')


@item('cube-2x2', 0.78, 0.39, 0.78)
def cube4(m):
    cubes(m, 2, 2, [(0, 0), (1, 0)], [(0, 1, 'row', 1, 0.31), (1, 1, 'plant', 1, 0.16)], 21)


@item('cube-4x2', 1.48, 0.39, 0.78)
def cube8(m):
    cubes(m, 4, 2, [(0, 0), (1, 0), (3, 0)], [(2, 0, 'row', 1, 0.32), (0, 1, 'row', 1, 0.3), (1, 1, 'vases', 1, 0.18), (3, 1, 'row', -1, 0.28)], 33)


@item('cube-4x4', 1.48, 0.39, 1.48)
def cube16(m):
    cubes(m, 4, 4, [(0, 0), (1, 0), (2, 0), (3, 0)], [(0, 1, 'upright', 1, 0.33), (1, 1, 'row', 1, 0.3), (3, 1, 'stack-bowl', 1, 0.22), (1, 2, 'vase', 1, 0.14), (2, 2, 'row', -1, 0.32), (0, 2, 'stack', 1, 0.22), (0, 3, 'plant', 1, 0.16), (1, 3, 'row', 1, 0.25), (3, 3, 'row', -1, 0.33), (2, 1, 'bowl', 1, 0.2)], 40)


def glass_jar(x, y, z, r, h, fill):
    """A storage jar: (glass, contents, lid)."""
    glass = turned([(0, 0.001), (r - 0.004, 0), (r, 0.005), (r, h - 0.018), (r - 0.004, h - 0.01), (r - 0.004, h - 0.001), (r - 0.007, h - 0.001), (r - 0.007, h - 0.012)], 24, (x, y, z))
    inside = turned([(0, 0.004), (r - 0.006, 0.004), (r - 0.003, 0.008), (r - 0.003, h * fill - 0.004), (r - 0.007, h * fill), (0, h * fill + 0.002)], 20, (x, y, z))
    lid = turned([(0, h - 0.006), (r - 0.0075, h - 0.006), (r - 0.0075, h - 0.0002), (r + 0.001, h), (r + 0.002, h + 0.002), (r + 0.002, h + 0.013), (r - 0.001, h + 0.016), (0, h + 0.016)], 24, (x, y, z))
    return glass, inside, lid


def mug(x, y, z, turn=0, r=0.04, h=0.085):
    body = pot([(r * 0.82, 0), (r, 0.012), (r, h - 0.002)], 26, 0.004, steps=2)
    ear = tube(smooth_path([(r - 0.002, 0, h * 0.8), (r + 0.016, 0, h * 0.82), (r + 0.026, 0, h * 0.62), (r + 0.022, 0, h * 0.36), (r - 0.003, 0, h * 0.24)], 3), 0.0042, 7)
    return move(join(body, ear), x, y, z, rz=turn)


@item('open-shelving', 1.2, 0.25, 0.7)
def open_shelving(m, th=0.03):
    """Kitchen shelves: thick boards on bar brackets, with jars, bowls, plates and mugs."""
    w, d, h = m.size
    rear = d / 2
    reach = 0.18  # what stands on the top board stays inside the item's height
    tops = [0.16 + th, h - reach]
    for i, top in enumerate(tops):
        m.part(f'Shelf {i + 1}', board(w, d - 0.004, th, (0, 0, top - th / 2), 0.003, 3), 'boards', w='stretch')
        for name, s in (('left', -1), ('right', 1)):
            m.part(f'Bracket {i + 1}, {name}', bracket(s * (w / 2 - 0.2), top - th - 0.0005, rear, d, 0.15, 0.026), 'brackets', uv='own')
    glass, food, food2, lids, china, clay = [], [], [], [], [], []

    def jars(z, spec):
        for x, y, r, hh, fill, to in spec:
            g, c, lid = glass_jar(x, y, z, r, hh, fill)
            glass.append(g)
            to.append(c)
            lids.append(lid)

    lo, hi = (t + 0.0006 for t in tops)
    jars(lo, [(-0.53, 0.02, 0.048, 0.2, 0.72, food), (-0.42, 0.0, 0.045, 0.15, 0.62, food2), (-0.325, 0.02, 0.04, 0.115, 0.8, food)])
    jars(hi, [(0.36, 0.015, 0.043, 0.14, 0.7, food2), (0.455, 0.0, 0.04, 0.115, 0.55, food), (0.545, 0.015, 0.043, 0.145, 0.85, food)])
    # A stack of bowls, plates in a pile, mugs in a row.
    for k in range(4):
        china.append(pot([(0.03, 0), (0.062, 0.022), (0.077, 0.052)], 32, 0.0035, (-0.12, 0.0, lo + k * 0.014)))
    for k in range(6):
        china.append(turned([(0, 0.002), (0.05, 0.002), (0.055, 0), (0.06, 0.003), (0.104, 0.014), (0.105, 0.0165), (0.1, 0.0165), (0.06, 0.0072), (0, 0.0065)], 32, (0.14, 0.0, lo + k * 0.0078)))
    clay += [pot([(0.045, 0), (0.07, 0.05), (0.068, 0.11), (0.045, 0.15), (0.05, 0.168)], 36, 0.006, (0.42, 0.0, lo))]
    spoons = []
    for k, (dx, dy, tx) in enumerate(((0.012, 0.01, 12), (-0.018, 0.0, -14), (0.0, -0.014, 4))):
        zs = [0.02, 0.19, 0.2, 0.21, 0.225, 0.24, 0.252, 0.259, 0.262]
        rs = [0.0042, 0.0045, 0.007, 0.013, 0.0185, 0.019, 0.015, 0.008, 0.001]
        s = sweep([(0, 0, zz) for zz in zs], [(a, b * 0.4) for a, b in circle(1, 10)], scale=lambda t: rs[round(t * 8)])
        spoons.append(move(s, 0.42 + dx, dy, lo + 0.01, ry=tx))
    china += [mug(-0.53 + k * 0.105, 0.005, hi, (-35, -60, -20, -50)[k]) for k in range(4)]
    clay += [pot([(0.05, 0), (0.1, 0.03), (0.125 * 0.93, 0.075)], 40, 0.006, (0.02, 0.0, hi)), pot([(0.045, 0), (0.09, 0.03), (0.108, 0.07)], 40, 0.005, (0.02, 0.0, hi + 0.03))]
    for name, slot, objs in (('Glass jars', 'jars', glass), ('Crockery', 'jars2', china), ('Stoneware', 'pottery', clay), ('Spoons', 'boards', spoons), ('Pasta and oats', 'contents', food), ('Coffee and beans', 'contents2', food2)):
        m.part(name, join(*objs), slot, w='centre', h='centre', uv='own')
    m.part('Jar lids', join(*lids), 'boards', w='centre', h='centre')
