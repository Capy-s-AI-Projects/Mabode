import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, MoveHorizontal, Pencil, PencilRuler, Plus, Search, Star, Trash2, Upload, X } from 'lucide-react'
import { pickModelFiles } from '../state/importer'
import { useMine } from '../state/mine'
import { designNew, editInDesigner } from '../state/designer'
import { CATEGORY_LABELS, PLACEHOLDER_COLOURS, placeholderId, ROOM_LABELS, type CatalogItem } from '../catalog/manifest'
import { getAsset } from '../catalog/assets'
import { roomTagOf, type CatalogFilters } from '../catalog/search'
import type { Category, Placement, RoomTag } from '../catalog/types'
import { Swatch } from './StyleDrawer'
import { cachedThumbnail, madePicture, thumbnail } from '../scene/thumbnails'
import { activeLevel, currentUnits, useDocStore, useUnits } from '../state/documentStore'
import { fieldText, formatDims, parseLength } from '../kernel/units'
import { useViewStore } from '../state/viewStore'
import { library } from '../storage/library'

/** The two sizes that decide whether it fits: the floor it takes, or the wall. All three are in the tooltip. */
function shortDims({ dims, placement }: CatalogItem) {
  const b = placement === 'wall' ? dims.h : dims.d
  const units = currentUnits()
  return units === 'imperial' ? `${fieldText(dims.w, units, 'cm')} × ${fieldText(b, units, 'cm')}` : `${fieldText(dims.w, units, 'cm')} × ${fieldText(b, units, 'cm')} cm`
}

function Thumb({ id }: { id: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [url, setUrl] = useState(() => madePicture(id) ?? cachedThumbnail(id) ?? '')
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
      {url ? <img src={url} alt="" draggable={false} loading="lazy" decoding="async" onError={() => void thumbnail(id).then(setUrl)} className="h-full w-full object-cover" /> : <div className="h-full w-full animate-pulse bg-sunken" />}
    </div>
  )
}

function Card({ item, favourite, onFavourite }: { item: CatalogItem; favourite: boolean; onFavourite: () => void }) {
  const carrying = useViewStore((s) => s.placing?.via === 'click' && s.placing.assetId === item.id)
  // Drag into the scene to place; a click picks it up so the next click in the room puts it down
  // (docs/DESIGN.md §5.6 rule 7). Clicking the card again puts it back.
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    const start = { x: e.clientX, y: e.clientY }
    const move = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) return
      cleanup()
      useViewStore.getState().setPlacing({ assetId: item.id, via: 'drag' })
    }
    const up = () => {
      cleanup()
      const v = useViewStore.getState()
      v.setPlacing(carrying ? null : { assetId: item.id, via: 'click' })
    }
    const cleanup = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  return (
    <div
      className="group relative cursor-grab rounded-lg select-none"
      onPointerDown={onPointerDown}
      role="button"
      tabIndex={0}
      aria-label={`${item.name}, ${formatDims(item.dims, currentUnits())}`}
      onKeyDown={(e) => {
        // From the keyboard there is no pointer to carry it: it goes in the middle of the view.
        if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
        e.preventDefault()
        e.stopPropagation()
        void import('../scene/Placer').then(({ placeAtCentre }) => placeAtCentre({ via: 'click', assetId: item.id }))
      }}
      title={`${item.name}, ${formatDims(item.dims, currentUnits())} (width, depth, height). Click to pick it up, or drag it into the room.`}
    >
      <div className={`rounded-lg ${carrying ? 'ring-2 ring-accent' : ''}`}>
        <Thumb id={item.id} />
      </div>
      <button
        type="button"
        aria-label={favourite ? 'Remove from favourites' : 'Add to favourites'}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onFavourite}
        className={`absolute top-1 right-1 rounded-full p-1 ${favourite ? 'text-amber-500' : 'text-muted opacity-0 group-hover:opacity-100 focus-visible:opacity-100'} bg-surface/80 hover:text-amber-500`}
      >
        <Star size={13} fill={favourite ? 'currentColor' : 'none'} />
      </button>
      <div className="mt-1 line-clamp-2 text-xs leading-tight text-ink" title={item.name}>
        {item.name}
      </div>
      <div className="truncate text-[10px] whitespace-nowrap text-muted tabular-nums">{shortDims(item)}</div>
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
 * "Create": a labelled stand-in block for anything the catalog does not have yet (docs/DESIGN.md §7.1),
 * at its real size. Custom-designed and AI-made models will start from here later.
 */
function CreatePanel({ initialName, onClose }: { initialName: string; onClose: () => void }) {
  const [name, setName] = useState(initialName)
  const [shape, setShape] = useState<'box' | 'cylinder'>('box')
  const [placement, setPlacement] = useState<Placement>('floor')
  const units = useUnits()
  const [size, setSize] = useState(() => (units === 'imperial' ? { w: '20', d: '20', h: '34' } : { w: '50', d: '50', h: '85' }))
  const [colour, setColour] = useState(PLACEHOLDER_COLOURS[0]!)
  const m = (v: string, fallback: number) => {
    const n = parseLength(v, units, 'cm')
    return n !== null && n > 0 ? Math.min(6, n) : fallback
  }
  const create = () => {
    useViewStore.getState().setPlacing({
      via: 'click',
      assetId: placeholderId(shape, placement),
      params: { w: m(size.w, 0.5), d: m(size.d, 0.5), h: m(size.h, 0.5) },
      label: name.trim() || 'Placeholder',
      materialOverrides: { body: colour },
    })
    onClose()
  }
  const seg = (active: boolean) => `flex-1 rounded-md py-1 ${active ? 'bg-raised text-ink shadow-sm' : 'text-muted'}`
  const field = 'w-full rounded-md border border-line bg-surface px-1.5 py-1 text-right text-ink outline-none tabular-nums focus:border-accent'
  return (
    <div className="space-y-2.5 rounded-xl bg-sunken p-3 text-xs">
      <div className="flex items-center justify-between">
        <h3 className="font-medium text-ink">Create your own</h3>
        <button type="button" aria-label="Close" onClick={onClose} className="text-muted hover:text-ink">
          <X size={14} />
        </button>
      </div>
      <p className="text-muted">Design it in 3D from shapes and parts, or put in a labelled block of its real size for now.</p>
      <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.stopPropagation()} placeholder="Name, e.g. Mini fridge" className="w-full rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-ink outline-none focus:border-accent" />
      <div className="grid grid-cols-3 gap-1.5">
        {(['w', 'd', 'h'] as const).map((k) => (
          <label key={k} className="text-muted">
            {k === 'w' ? 'Width' : k === 'd' ? 'Depth' : 'Height'} {units === 'imperial' ? 'in' : 'cm'}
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
    <button type="button" onClick={onClick} className="group text-left" title="Design it yourself, or put in a labelled block of its size">
      <div className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-line text-muted group-hover:border-accent group-hover:text-accent">
        <Plus size={22} />
        <span className="text-[11px]">Make your own</span>
      </div>
      <div className="mt-1 truncate text-xs text-ink">{query ? `“${query}”` : 'Something else'}</div>
      <div className="text-[10px] text-muted">Any size</div>
    </button>
  )
}

const ROOMS = Object.keys(ROOM_LABELS) as RoomTag[]
const CATEGORIES = Object.keys(CATEGORY_LABELS) as Category[]
/** What a room is mostly about, most important first. */
const LEADS: Record<RoomTag, Category[]> = {
  living: ['seating', 'tables', 'electronics', 'rugs', 'lighting', 'storage', 'plants', 'decor', 'curtains'],
  dining: ['tables', 'seating', 'lighting', 'rugs', 'storage'],
  kitchen: ['kitchen', 'appliances', 'seating', 'lighting'],
  bedroom: ['beds', 'storage', 'lighting', 'rugs', 'curtains'],
  bathroom: ['bathroom', 'storage', 'rugs', 'lighting'],
  office: ['tables', 'seating', 'electronics', 'storage', 'lighting'],
  kids: ['beds', 'storage', 'tables', 'seating', 'rugs'],
  hallway: ['storage', 'tables', 'lighting', 'rugs', 'decor'],
  outdoor: ['outdoor', 'ground', 'plants', 'building'],
}
const leads = (room: RoomTag, c: Category) => {
  const i = LEADS[room].indexOf(c)
  return i < 0 ? 0 : 20 - i
}


/** A type of furniture: a few of it, and a way to see the rest. */
function Shelf({ title, ids, show, onAll, favourites, toggle }: { title: string; ids: string[]; show: number; onAll?: () => void; favourites: Set<string>; toggle: (id: string) => void }) {
  if (!ids.length) return null
  const more = ids.length > show
  return (
    <section className="mb-4">
      <div className="mb-1.5 flex items-center justify-between">
        <h3 className="text-xs font-medium text-ink">{title}</h3>
        {more && onAll && (
          <button type="button" onClick={onAll} className="flex items-center rounded-md py-0.5 pr-0.5 pl-1.5 text-xs text-muted hover:bg-sunken hover:text-ink" aria-label={`All ${ids.length} in ${title}`}>
            All {ids.length} <ChevronRight size={13} />
          </button>
        )}
      </div>
      <Grid ids={ids.slice(0, show)} favourites={favourites} toggle={toggle} />
    </section>
  )
}

/** The room the camera is over, as a filter: the drawer opens on what suits it. */
function roomInView(): RoomTag | undefined {
  const { focusedRoomKey } = useViewStore.getState()
  const name = focusedRoomKey ? activeLevel(useDocStore.getState().project).roomMeta[focusedRoomKey]?.name : undefined
  return name ? roomTagOf(name) : undefined
}

export function FurnishDrawer() {
  const units = useUnits()
  const [query, setQuery] = useState('')
  const [room, setRoom] = useState<RoomTag | undefined>(roomInView)
  const [category, setCategory] = useState<Category | undefined>()
  const [fit, setFit] = useState('')
  const [results, setResults] = useState<string[] | null>(null)
  const [favourites, setFavourites] = useState<Set<string>>(new Set())
  const [recents, setRecents] = useState<string[]>([])
  const [creating, setCreating] = useState(false)
  const mine = useMine((s) => s.items)
  const placing = useViewStore((s) => s.placing)
  const list = useRef<HTMLDivElement>(null)
  const chips = useRef<HTMLDivElement>(null)
  // A joined string stays equal while furniture is only moved, so dragging does not redraw the catalog.
  const used = useDocStore((s) => [...new Set(Object.values(activeLevel(s.project).items).map((i) => i.assetId))].sort().join('\n'))
  const inProject = useMemo(() => used.split('\n').filter((id) => !!id && !!getAsset(id)), [used])

  const filters: CatalogFilters = useMemo(() => {
    const f: CatalogFilters = { room, category }
    // Bare numbers are centimetres (feet in feet and inches); any unit can be typed.
    const w = parseLength(fit, units, 'cm')
    if (w !== null && w > 0) f.fitW = w
    return f
  }, [room, category, fit, units])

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

  // Another type or room starts at the top of its list, with the chosen room's button in sight.
  // (In braces: newer browsers return a promise from scrolling, which an effect must not.)
  useEffect(() => {
    list.current?.scrollTo({ top: 0 })
  }, [room, category, query])
  useEffect(() => {
    chips.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [room])

  const toggle = (id: string) => {
    const on = !favourites.has(id)
    const next = new Set(favourites)
    if (on) next.add(id)
    else next.delete(id)
    setFavourites(next)
    void library.setFavourite(id, on)
  }

  // Shelves by type while looking round; one list once you search or open a type.
  const shelves = !query && !category
  const browsing = shelves && !room && !fit
  const groups = useMemo(() => {
    const by = new Map<Category, string[]>()
    for (const id of results ?? []) {
      const a = getAsset(id)
      if (!a || a.source === 'user') continue
      const g = by.get(a.category)
      if (g) g.push(id)
      else by.set(a.category, [id])
    }
    // For a room, what it has most of comes first: beds and bedside tables lead in a bedroom.
    const order = [...by]
    if (room) order.sort((a, b) => leads(room, b[0]) - leads(room, a[0]) || b[1].length - a[1].length)
    else order.sort((a, b) => CATEGORIES.indexOf(a[0]) - CATEGORIES.indexOf(b[0]))
    return order
  }, [results, room])
  const chip = (active: boolean) => `rounded-full px-2.5 py-0.5 text-xs whitespace-nowrap ring-1 ring-inset ${active ? 'bg-ink text-surface ring-ink' : 'text-muted ring-line hover:text-ink'}`
  const named = (q: string) => (q ? q.charAt(0).toUpperCase() + q.slice(1) : '')

  return (
    <div data-covers="left" className="panel pointer-events-auto absolute top-0 left-[4.5rem] flex h-[calc(100vh-9.25rem)] w-80 flex-col p-3 text-sm">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-medium text-ink">Furnish</h2>
        <button type="button" className="rounded-md p-1 text-muted hover:bg-sunken hover:text-ink" aria-label="Close" onClick={() => useViewStore.getState().setMode(null)}>
          <X size={16} />
        </button>
      </div>
      <div className="flex items-center gap-1.5">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-2 py-1.5 focus-within:border-accent">
          <Search size={15} className="shrink-0 text-muted" />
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
        <label className="flex items-center gap-1 rounded-lg border border-line bg-surface py-1.5 pr-2 pl-1.5 text-xs text-muted focus-within:border-accent" title="Only show items at most this wide">
          <MoveHorizontal size={14} aria-hidden />
          <span className="sr-only">Fits in</span>
          <input value={fit} onChange={(e) => setFit(e.target.value)} onKeyDown={(e) => e.stopPropagation()} inputMode="decimal" placeholder="any" className="w-8 bg-transparent text-right leading-5 text-ink outline-none tabular-nums placeholder:text-muted" />
          {units === 'imperial' ? 'ft' : 'cm'}
        </label>
      </div>
      <div ref={chips} className="-mx-3 mt-2 flex gap-1 overflow-x-auto px-3 pb-1.5 [scrollbar-width:none]" role="group" aria-label="Room">
        {ROOMS.map((r) => (
          <button key={r} type="button" aria-pressed={room === r} className={chip(room === r)} onClick={() => setRoom(room === r ? undefined : r)}>
            {ROOM_LABELS[r]}
          </button>
        ))}
      </div>
      {category && (
        <button type="button" onClick={() => setCategory(undefined)} className="mt-1 -ml-1 flex items-center gap-1 self-start rounded-md py-1 pr-2 pl-0.5 text-sm text-ink hover:bg-sunken" title="Back to every type">
          <ChevronLeft size={16} className="text-muted" />
          {CATEGORY_LABELS[category]}
          {results && <span className="text-xs text-muted">{results.length}</span>}
        </button>
      )}

      <div ref={list} className="-mx-3 mt-2 min-h-0 flex-1 overflow-y-auto px-3">
        {creating && (
          <section className="mb-4">
            <CreatePanel initialName={named(query)} onClose={() => setCreating(false)} />
          </section>
        )}
        {browsing && (
          <>
            <section className="mb-4">
              <div className="mb-1.5 flex items-center justify-between">
                <h3 className="text-xs font-medium text-ink">My items</h3>
                <span className="flex items-center gap-0.5">
                  <button type="button" onClick={() => designNew({ name: 'My item' })} className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-accent hover:bg-sunken" title="Make your own piece of furniture from shapes and parts">
                    <PencilRuler size={12} /> Design
                  </button>
                  <button
                    type="button"
                    onClick={() => pickModelFiles()}
                    className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted hover:bg-sunken hover:text-ink"
                    title="GLB, glTF, OBJ, FBX or STL, or a .zip with its textures. You can also drop files onto the window."
                  >
                    <Upload size={12} /> Import
                  </button>
                </span>
              </div>
              {!mine.length && <p className="text-[11px] text-muted">What you design or import is kept here.</p>}
              <div className="grid grid-cols-3 gap-x-2 gap-y-3">
                {mine.map((a) => (
                  <div key={a.id} className="group relative">
                    <Card item={a} favourite={favourites.has(a.id)} onFavourite={() => toggle(a.id)} />
                    <div className="absolute top-1 left-1 flex gap-0.5 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
                      {(a.design || a.glb) && (
                        <button
                          type="button"
                          title={a.design ? 'Edit design (every copy changes)' : 'Take it apart in the designer (every copy changes)'}
                          aria-label={a.design ? 'Edit design' : 'Edit in the designer'}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => void editInDesigner(a)}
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
                        className="rounded-full bg-surface/90 p-1 text-muted hover:text-rose-500"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
            <Shelf title="Favourites" ids={[...favourites]} show={favourites.size} favourites={favourites} toggle={toggle} />
            <Shelf title="Recent" ids={recents.slice(0, 3)} show={3} favourites={favourites} toggle={toggle} />
          </>
        )}
        {shelves && groups.map(([c, ids]) => <Shelf key={c} title={CATEGORY_LABELS[c]} ids={ids} show={room && ids.length <= 6 ? 6 : 3} onAll={() => setCategory(c)} favourites={favourites} toggle={toggle} />)}
        {browsing && <Shelf title="Already in this home" ids={inProject} show={inProject.length} favourites={favourites} toggle={toggle} />}
        {results && !results.length && !creating && <p className="pt-2 pb-3 text-center text-xs text-muted">Nothing matches. Try another word, or make it yourself.</p>}
        {shelves ? (
          !creating && (
            <div className="grid grid-cols-3 gap-x-2 pb-2">
              <CreateCard query="" onClick={() => setCreating(true)} />
            </div>
          )
        ) : (
          <Grid ids={results ?? []} favourites={favourites} toggle={toggle} extra={!creating && <CreateCard query={query} onClick={() => setCreating(true)} />} />
        )}
      </div>
    </div>
  )
}
