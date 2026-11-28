import { useEffect, useMemo, useRef, useState } from 'react'
import { Pencil, Plus, Search, Star, Trash2, Upload, X } from 'lucide-react'
import { pickModelFiles } from '../import/ImportDialog'
import { useMine } from '../state/mine'
import { designNew, useDesigner } from '../state/designer'
import type { AssetDef } from '../catalog/types'
import { CATALOG, CATEGORY_LABELS, PLACEHOLDER_COLOURS, placeholderId, ROOM_LABELS, type CatalogItem } from '../catalog/manifest'
import { getAsset } from '../catalog/assets'
import type { CatalogFilters } from '../catalog/search'
import type { Category, Placement, RoomTag } from '../catalog/types'
import { Swatch } from './StyleDrawer'
import { placeAtCentre } from '../scene/Placer'
import { cachedThumbnail, thumbnail } from '../scene/thumbnails'
import { useLevel } from '../state/documentStore'
import { useViewStore } from '../state/viewStore'
import { library } from '../storage/library'

const cm = (m: number) => Math.round(m * 100)

function Thumb({ id }: { id: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [url, setUrl] = useState(() => cachedThumbnail(id) ?? '')
  useEffect(() => {
    if (url) return
    const el = ref.current
    if (!el) return
    // Render only what scrolls into view.
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect()
        void thumbnail(id).then(setUrl)
      }
    })
    io.observe(el)
    return () => io.disconnect()
  }, [id, url])
  return (
    <div ref={ref} className="aspect-square w-full overflow-hidden rounded-lg bg-sunken">
      {url ? <img src={url} alt="" draggable={false} className="h-full w-full object-cover" /> : <div className="h-full w-full animate-pulse bg-sunken" />}
    </div>
  )
}

function Card({ item, favourite, onFavourite }: { item: CatalogItem; favourite: boolean; onFavourite: () => void }) {
  // Press and drag into the scene to place; a click drops it in the middle of the view.
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    const start = { x: e.clientX, y: e.clientY }
    const move = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) return
      cleanup()
      useViewStore.getState().setPlacing({ assetId: item.id })
    }
    const up = () => {
      cleanup()
      placeAtCentre({ assetId: item.id })
    }
    const cleanup = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  return (
    <div className="group relative cursor-grab select-none" onPointerDown={onPointerDown} title={`${item.name} — drag into the room or click to add`}>
      <Thumb id={item.id} />
      <button
        type="button"
        aria-label={favourite ? 'Remove from favourites' : 'Add to favourites'}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onFavourite}
        className={`absolute top-1 right-1 rounded-full p-1 ${favourite ? 'text-amber-500' : 'text-muted opacity-0 group-hover:opacity-100'} bg-surface/80 hover:text-amber-500`}
      >
        <Star size={13} fill={favourite ? 'currentColor' : 'none'} />
      </button>
      <div className="mt-1 truncate text-xs text-ink">{item.name}</div>
      <div className="text-[10px] text-muted tabular-nums">
        {cm(item.dims.w)} × {cm(item.dims.d)} × {cm(item.dims.h)}
      </div>
    </div>
  )
}

function Grid({ ids, favourites, toggle, extra }: { ids: string[]; favourites: Set<string>; toggle: (id: string) => void; extra?: React.ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-x-2 gap-y-3">
      {ids.map((id) => {
        const item = getAsset(id)
        return item ? <Card key={id} item={item} favourite={favourites.has(id)} onFavourite={() => toggle(id)} /> : null
      })}
      {extra}
    </div>
  )
}

/**
 * "Create": a labelled stand-in block for anything the catalog does not have yet (PLAN.md §7.1),
 * at its real size. Custom-designed and AI-made models will start from here later.
 */
function CreatePanel({ initialName, onClose }: { initialName: string; onClose: () => void }) {
  const [name, setName] = useState(initialName)
  const [shape, setShape] = useState<'box' | 'cylinder'>('box')
  const [placement, setPlacement] = useState<Placement>('floor')
  const [size, setSize] = useState({ w: '50', d: '50', h: '85' })
  const [colour, setColour] = useState(PLACEHOLDER_COLOURS[0]!)
  const m = (v: string, fallback: number) => {
    const n = parseFloat(v.replace(',', '.'))
    return Number.isFinite(n) && n > 0 ? Math.min(600, n) / 100 : fallback
  }
  const create = () => {
    placeAtCentre({
      assetId: placeholderId(shape, placement),
      params: { w: m(size.w, 0.5), d: m(size.d, 0.5), h: m(size.h, 0.5) },
      label: name.trim() || 'Placeholder',
      materialOverrides: { body: colour },
    })
    onClose()
  }
  const seg = (active: boolean) => `flex-1 rounded-md py-1 ${active ? 'bg-surface text-ink shadow-sm' : 'text-muted'}`
  const field = 'w-full rounded-md border border-line bg-surface px-1.5 py-1 text-right text-ink outline-none tabular-nums focus:border-accent'
  return (
    <div className="space-y-2.5 rounded-xl bg-sunken p-3 text-xs">
      <div className="flex items-center justify-between">
        <h3 className="font-medium text-ink">Create your own</h3>
        <button type="button" aria-label="Close" onClick={onClose} className="text-muted hover:text-ink">
          <X size={14} />
        </button>
      </div>
      <p className="text-muted">Start from its real size: a labelled placeholder block, or design it from parts.</p>
      <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.stopPropagation()} placeholder="Name, e.g. Mini fridge" className="w-full rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-ink outline-none focus:border-accent" />
      <div className="grid grid-cols-3 gap-1.5">
        {(['w', 'd', 'h'] as const).map((k) => (
          <label key={k} className="text-muted">
            {k === 'w' ? 'Width' : k === 'd' ? 'Depth' : 'Height'} cm
            <input value={size[k]} inputMode="decimal" onChange={(e) => setSize({ ...size, [k]: e.target.value })} onKeyDown={(e) => e.stopPropagation()} className={field} />
          </label>
        ))}
      </div>
      <div className="flex rounded-lg bg-surface/60 p-0.5">
        {(['box', 'cylinder'] as const).map((sh) => (
          <button key={sh} type="button" className={seg(shape === sh)} onClick={() => setShape(sh)}>
            {sh === 'box' ? 'Box' : 'Cylinder'}
          </button>
        ))}
      </div>
      <div className="flex rounded-lg bg-surface/60 p-0.5">
        {(
          [
            ['floor', 'Floor'],
            ['wall', 'Wall'],
            ['surface', 'On top'],
            ['ceiling', 'Ceiling'],
          ] as const
        ).map(([p, label]) => (
          <button key={p} type="button" className={seg(placement === p)} onClick={() => setPlacement(p)}>
            {label}
          </button>
        ))}
      </div>
      <div className="flex gap-1.5">
        {PLACEHOLDER_COLOURS.map((c) => (
          <Swatch key={c} id={c} size="sm" active={colour === c} onClick={() => setColour(c)} title="Colour" />
        ))}
      </div>
      <div className="flex gap-1.5">
        <button type="button" onClick={create} className="flex-1 rounded-lg bg-surface py-1.5 text-sm text-ink ring-1 ring-line hover:ring-accent" title="A plain labelled block">
          Placeholder
        </button>
        <button
          type="button"
          onClick={() => {
            designNew({ name: name.trim() || 'My item', size: [m(size.w, 0.5), m(size.h, 0.5), m(size.d, 0.5)], placement })
            onClose()
          }}
          className="flex-1 rounded-lg bg-accent py-1.5 text-sm text-white hover:brightness-110"
          title="Build it from parts in the designer"
        >
          Design it in 3D
        </button>
      </div>
      <button
        type="button"
        onClick={() => {
          pickModelFiles()
          onClose()
        }}
        className="flex w-full items-center justify-center gap-1.5 rounded-lg py-1 text-muted hover:text-ink"
        title="GLB, glTF, OBJ, FBX or STL, or a .zip with its textures. You can also drop files onto the window."
      >
        <Upload size={13} /> Import a model file…
      </button>
    </div>
  )
}

function CreateCard({ query, onClick }: { query: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="group text-left" title="Create a labelled placeholder block">
      <div className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-line text-muted group-hover:border-accent group-hover:text-accent">
        <Plus size={22} />
        <span className="text-[11px]">Create model</span>
      </div>
      <div className="mt-1 truncate text-xs text-ink">{query ? `“${query}”` : 'Placeholder'}</div>
      <div className="text-[10px] text-muted">Any size</div>
    </button>
  )
}

/** Opens one of the user's designs in the designer, to change it everywhere it is used. */
function editDesign(a: AssetDef) {
  if (!a.design) return
  useDesigner.getState().start({
    target: { kind: 'edit', assetId: a.id },
    name: a.name,
    category: a.category,
    placement: a.placement,
    surface: a.surfaceHeight !== undefined,
    parts: a.design.parts,
    slots: a.materialSlots.map((m) => ({ slot: m.slot, label: m.label, finish: m.default })),
  })
}

const ROOMS = Object.keys(ROOM_LABELS) as RoomTag[]
const CATEGORIES = Object.keys(CATEGORY_LABELS) as Category[]

export function FurnishDrawer() {
  const [query, setQuery] = useState('')
  const [room, setRoom] = useState<RoomTag | undefined>()
  const [category, setCategory] = useState<Category | undefined>()
  const [fit, setFit] = useState('')
  const [results, setResults] = useState<string[]>(() => CATALOG.map((a) => a.id))
  const [favourites, setFavourites] = useState<Set<string>>(new Set())
  const [recents, setRecents] = useState<string[]>([])
  const [creating, setCreating] = useState(false)
  const mine = useMine((s) => s.items)
  const placing = useViewStore((s) => s.placing)
  const items = useLevel().items
  const inProject = useMemo(() => [...new Set(Object.values(items).map((i) => i.assetId))].filter((id) => !!getAsset(id)), [items])

  const filters: CatalogFilters = useMemo(() => {
    const f: CatalogFilters = { room, category }
    const w = parseFloat(fit)
    if (Number.isFinite(w) && w > 0) f.fitW = w > 10 ? w / 100 : w
    return f
  }, [room, category, fit])

  useEffect(() => {
    let live = true
    void library.search(query, filters).then((r) => live && setResults(r))
    return () => {
      live = false
    }
    // My items changing (a new design) changes what matches.
  }, [query, filters, mine])

  useEffect(() => {
    void library.favourites().then((f) => setFavourites(new Set(f)))
    void library.recents().then(setRecents)
  }, [placing])

  const toggle = (id: string) => {
    const on = !favourites.has(id)
    const next = new Set(favourites)
    if (on) next.add(id)
    else next.delete(id)
    setFavourites(next)
    void library.setFavourite(id, on)
  }

  const browsing = !query && !room && !category && !fit
  const chip = (active: boolean) => `rounded-full px-2.5 py-0.5 text-xs whitespace-nowrap ring-1 ${active ? 'bg-ink text-white ring-ink' : 'text-muted ring-line hover:text-ink'}`

  return (
    <div className="panel pointer-events-auto absolute top-0 left-[4.5rem] flex h-[calc(100vh-7.5rem)] w-80 flex-col p-3 text-sm">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-medium text-ink">Furnish</h2>
        <button type="button" className="rounded-md p-1 text-muted hover:bg-sunken hover:text-ink" aria-label="Close" onClick={() => useViewStore.getState().setMode(null)}>
          <X size={16} />
        </button>
      </div>
      <label className="flex items-center gap-2 rounded-lg border border-line bg-surface px-2 py-1.5 focus-within:border-accent">
        <Search size={15} className="text-muted" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
          placeholder="Search sofas, lamps, plants…"
          className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-muted"
        />
        {query && (
          <button type="button" aria-label="Clear" onClick={() => setQuery('')} className="text-muted hover:text-ink">
            <X size={14} />
          </button>
        )}
      </label>
      <div className="-mx-1 mt-2 flex gap-1 overflow-x-auto px-1 pb-1">
        {ROOMS.map((r) => (
          <button key={r} type="button" className={chip(room === r)} onClick={() => setRoom(room === r ? undefined : r)}>
            {ROOM_LABELS[r]}
          </button>
        ))}
      </div>
      <div className="mt-1 flex items-center gap-2">
        <select
          value={category ?? ''}
          onChange={(e) => setCategory((e.target.value || undefined) as Category | undefined)}
          className="min-w-0 flex-1 rounded-md border border-line bg-surface px-1.5 py-1 text-xs text-ink outline-none"
          aria-label="Category"
        >
          <option value="">All types</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1 text-xs text-muted" title="Only show items at most this wide">
          Fits in
          <input
            value={fit}
            onChange={(e) => setFit(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            inputMode="decimal"
            placeholder="—"
            className="w-12 rounded-md border border-line bg-surface px-1.5 py-1 text-right text-ink outline-none tabular-nums focus:border-accent"
          />
          cm
        </label>
      </div>

      <div className="-mx-3 mt-3 min-h-0 flex-1 overflow-y-auto px-3">
        {browsing && (
          <section className="mb-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-medium text-muted">My items</h3>
              <button
                type="button"
                onClick={() => pickModelFiles()}
                className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted hover:bg-sunken hover:text-ink"
                title="GLB, glTF, OBJ, FBX or STL, or a .zip with its textures. You can also drop files onto the window."
              >
                <Upload size={12} /> Import
              </button>
            </div>
            {!mine.length && <p className="text-[11px] text-muted">Your designs and imported models appear here. Drop a model file onto the window, or use Create below.</p>}
            <div className="grid grid-cols-3 gap-x-2 gap-y-3">
              {mine.map((a) => (
                <div key={a.id} className="group relative">
                  <Card item={a} favourite={favourites.has(a.id)} onFavourite={() => toggle(a.id)} />
                  <div className="absolute top-1 left-1 flex gap-0.5 opacity-0 group-hover:opacity-100">
                    {a.design && (
                      <button
                        type="button"
                        title="Edit design"
                        aria-label="Edit design"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => editDesign(a)}
                        className="rounded-full bg-surface/90 p-1 text-muted hover:text-ink"
                      >
                        <Pencil size={12} />
                      </button>
                    )}
                    <button
                      type="button"
                      title="Remove from My items (projects that use it keep it)"
                      aria-label="Remove from My items"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => void useMine.getState().remove(a.id)}
                      className="rounded-full bg-surface/90 p-1 text-muted hover:text-rose-600"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
        {browsing && recents.length > 0 && (
          <section className="mb-4">
            <h3 className="mb-2 text-xs font-medium text-muted">Recent</h3>
            <Grid ids={recents.slice(0, 6)} favourites={favourites} toggle={toggle} />
          </section>
        )}
        {browsing && favourites.size > 0 && (
          <section className="mb-4">
            <h3 className="mb-2 text-xs font-medium text-muted">Favourites</h3>
            <Grid ids={[...favourites]} favourites={favourites} toggle={toggle} />
          </section>
        )}
        {browsing && inProject.length > 0 && (
          <section className="mb-4">
            <h3 className="mb-2 text-xs font-medium text-muted">In this project</h3>
            <Grid ids={inProject.slice(0, 9)} favourites={favourites} toggle={toggle} />
          </section>
        )}
        {creating && (
          <section className="mb-4">
            <CreatePanel initialName={query ? query.charAt(0).toUpperCase() + query.slice(1) : ''} onClose={() => setCreating(false)} />
          </section>
        )}
        <section>
          {browsing && <h3 className="mb-2 text-xs font-medium text-muted">Everything ({results.length})</h3>}
          {!results.length && !creating && <p className="pt-2 pb-3 text-center text-xs text-muted">Nothing matches. Try another word, or create a placeholder for it.</p>}
          <Grid ids={browsing ? results.filter((id) => getAsset(id)?.source !== 'user') : results} favourites={favourites} toggle={toggle} extra={!creating && <CreateCard query={query} onClick={() => setCreating(true)} />} />
        </section>
      </div>
    </div>
  )
}
