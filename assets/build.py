"""
Builds catalog models with Blender (`pip install bpy==5.3.1`):

    python assets/build.py                 every item
    python assets/build.py sofa-3 desk     some items
    python assets/build.py --list          what there is

Each file in assets/models/ registers its items with @item(...). Raw GLBs go to assets/.raw/;
`npm run models` then compresses them into public/models/ and writes the index the app reads.
"""
import importlib.util
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, 'kit'))

import registry  # noqa: E402


def main():
    folder = os.path.join(HERE, 'models')
    for f in sorted(os.listdir(folder)):
        if f.endswith('.py'):
            spec = importlib.util.spec_from_file_location(f[:-3], os.path.join(folder, f))
            spec.loader.exec_module(importlib.util.module_from_spec(spec))
    args = [a for a in sys.argv[1:] if not a.startswith('-')]
    if '--list' in sys.argv:
        print('\n'.join(sorted(registry.ITEMS)))
        return
    unknown = [a for a in args if a not in registry.ITEMS]
    if unknown:
        sys.exit(f"No such item: {', '.join(unknown)}")
    out = os.path.join(HERE, '.raw')
    os.makedirs(out, exist_ok=True)
    import mabode_kit
    for id in args or sorted(registry.ITEMS):
        t = time.time()
        mabode_kit.reset()
        fn, size, opts = registry.ITEMS[id]
        m = mabode_kit.Model(id, *size, **{k: v for k, v in opts.items() if k in ('source', 'license')})
        m.also = opts.get('also', [])
        fn(m, **{k: v for k, v in opts.items() if k not in ('source', 'license', 'also')})
        m.export(os.path.join(out, f'{id}.glb'))
        print(f'  {time.time() - t:.1f} s', flush=True)


main()
