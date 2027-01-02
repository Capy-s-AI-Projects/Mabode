"""
A quick studio picture of built models, to judge their shape before looking at them in the app:

    python assets/look.py sofa-3 [more ids] [--angle 35] [--close] [--out pictures/]

Clay-coloured, one tone per slot. Needs the raw GLB from build.py.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
TONES = [(0.62, 0.58, 0.52), (0.30, 0.19, 0.11), (0.16, 0.17, 0.18), (0.75, 0.73, 0.70), (0.35, 0.42, 0.40), (0.55, 0.36, 0.22)]


def option(name, default):
    return type(default)(sys.argv[sys.argv.index(name) + 1]) if name in sys.argv else default


def look(id, angle, close, out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, '.raw', f'{id}.glb'))
    objs = [o for o in scene.objects if o.type == 'MESH']
    slots = {}
    for o in objs:
        slot = o.get('mabode', {}).get('slot', '?')
        if slot not in slots:
            m = bpy.data.materials.new(slot)
            m.use_nodes = True
            b = m.node_tree.nodes['Principled BSDF']
            b.inputs['Base Color'].default_value = (*TONES[len(slots) % len(TONES)], 1)
            b.inputs['Roughness'].default_value = 0.6
            slots[slot] = m
        o.data.materials.clear()
        o.data.materials.append(slots[slot])
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    mid, size = (lo + hi) / 2, (hi - lo).length
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, lo.z - 0.0005))
    w = bpy.data.worlds.new('w')
    scene.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.8, 0.85, 0.9, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.45
    for loc, energy, s in (((-1.2, -1.5, 1.8), 60, 1.2), ((1.6, -0.6, 1.0), 14, 1.6)):
        l = bpy.data.lights.new('l', 'AREA')
        l.energy, l.size = energy * size * size, s * size
        o = bpy.data.objects.new('l', l)
        o.location = mid + Vector(loc) * size
        o.rotation_euler = (mid - o.location).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(o)
    cam = bpy.data.cameras.new('c')
    cam.lens = 60
    co = bpy.data.objects.new('c', cam)
    a = math.radians(angle)
    dist = size * (1.0 if close else 1.95)
    aim = mid + (Vector((-(hi.x - lo.x) * 0.22, 0, 0)) if close else Vector())
    co.location = aim + Vector((-math.sin(a), -math.cos(a), 0.42)) * dist
    co.rotation_euler = (aim - co.location).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(co)
    scene.camera = co
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 40
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 960, 720
    scene.view_settings.view_transform = 'AgX'
    scene.render.filepath = os.path.join(out, f'{id}{"-close" if close else ""}.png')
    bpy.ops.render.render(write_still=True)
    print(scene.render.filepath)


out = os.path.abspath(option('--out', os.path.join(HERE, '.raw')))
for id in [a for i, a in enumerate(sys.argv[1:], 1) if not a.startswith('--') and sys.argv[i - 1] not in ('--angle', '--out')]:
    look(id, option('--angle', 35.0), '--close' in sys.argv, out)
