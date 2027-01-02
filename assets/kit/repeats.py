"""
Parts that come again and again as an item gets longer: fence boards, railing posts and bars, radiator
columns, slats. The model holds ONE of them; the app lays out as many as fit, evenly, at every size
(also at the item's own size), and the designer shows them as parts of their own: "Post 1", "Post 2"…

    from repeats import repeat

    w, d, h = m.size
    # Boards 0.12 wide, 2 mm apart: each keeps its width, the gaps give a little.
    repeat(m.part('Board', board(0.12, 0.02, h), 'frame', h='stretch', grain='h'), w=(-w / 2, w / 2, 0.122))
    # The same, but each board fills its share and the 2 mm gaps stay (modelled at the share it has at base size).
    repeat(m.part('Board', …), w=(-w / 2, w / 2, 0.122), fit=True)
    # Posts about 1.2 m apart with one at each end: from the first post's centre to the last one's.
    repeat(m.part('Post', …), w=(-w / 2 + t / 2, w / 2 - t / 2, 1.2), ends=True)
    # A rail between each two posts (model it bay - t wide, bay = the distance between posts at base size).
    repeat(m.part('Rail', …), w=(same span, 1.2), fit=True)
    # Bars inside each bay, about 0.1 apart, as far from the posts' faces as from each other.
    repeat(m.part('Bar', …), w=(same span, 0.1), ends='between', bay=1.2, inset=t / 2)

- The span (from, to, wanted distance) is in the item's coordinates at its own size, as in Model.zones.
  Its ends keep their distance to the item's edges, or move with the item's zones when they lie inside one.
  `w` and `d` and `h` can be combined for a grid.
- Copies = round(span / distance), never fewer than `least`; `ends=True` gives one more, 'between' one fewer.
- Where the part itself stands along a repeated axis does not matter; its other axes follow their rules.
- Give a part with `fit` slice_w (or _d, _h) so its rounded ends keep their shape.
- `grow=0.25` on a part that covers a big item (a hedge's leaves): the wanted distance grows with the item's
  surface to that power once it is bigger than it was made, so a huge one does not draw ten times as much.
- Keep a repeated part light: a railing 8 m long has 70 bars. A part's name must not end in a number.
"""


def repeat(part, w=None, d=None, h=None, ends=None, fit=False, least=None, bay=None, inset=None, grow=None):
    """Lays `part` (what m.part returned) out again along w, d or h: (from, to, wanted distance)."""
    extras = part['mabode'].to_dict()
    out = {}
    for axis, span in (('x', w), ('y', h), ('z', (-d[1], -d[0], d[2]) if d else None)):
        if not span:
            continue
        r = {'from': float(span[0]), 'to': float(span[1]), 'pitch': float(span[2])}
        if least:
            r['min'] = int(least)
        if fit:
            r['fit'] = True
        if ends:
            r['ends'] = ends
        if bay:
            r['within'] = {'pitch': float(bay), **({'inset': float(inset)} if inset else {})}
        if grow:
            r['grow'] = float(grow)
        out[axis] = r
    extras['repeat'] = out
    part['mabode'] = extras
    return part
