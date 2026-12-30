"""
Which items there are. `@item(id, w, d, h, **options)` above a function that builds the item.
`also=['sofa-3-leather']` lists catalog items that are the same model in other finishes or sizes.
Other options are passed to the function, so one function can build a family.
"""
ITEMS = {}


def item(id, w, d, h, **options):
    def add(fn):
        if id in ITEMS:
            raise ValueError(f'{id} is defined twice')
        ITEMS[id] = (fn, (w, d, h), options)
        return fn

    return add
