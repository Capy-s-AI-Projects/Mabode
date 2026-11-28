/**
 * The import dialog (PLAN.md §7.2), the app's one modal: a preview next to a person for scale, the
 * size (guessed from the file, linked so the model keeps its proportions), which way is up and
 * front, how it is placed, and what will happen to heavy models.
 */
import { useEffect, useMemo } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { CameraControls, CameraControlsImpl, Grid } from '@react-three/drei'
import { AlertTriangle, Loader2, RotateCcw, RotateCw, Upload, X } from 'lucide-react'
import { MeshStandardMaterial, Vector3, type PerspectiveCamera } from 'three'
import { CATEGORY_LABELS } from '../catalog/manifest'
import type { Category, Placement } from '../catalog/types'
import { Environment } from '../designer/DesignerScene'
import { TextSprite } from '../scene/TextSprite'
import { beginImport, finishImport, useImporter } from '../state/importer'
import { NumberField } from '../ui/fields'
import { MAX_TRIANGLES, UNIT_LABELS, UNIT_SCALE, unitsFor, type Units } from './normalise'
import { poseMatrix } from './prepare'

export const MODEL_ACCEPT = '.glb,.gltf,.bin,.obj,.mtl,.fbx,.stl,.zip,.png,.jpg,.jpeg,.webp,.tga,.bmp'

/** Opens the system file picker for model files. */
export function pickModelFiles(target?: Parameters<typeof beginImport>[1]) {
  const input = document.createElement('input')
  input.type = 'file'
  input.multiple = true
  input.accept = MODEL_ACCEPT
  input.onchange = () => {
    if (input.files?.length) void beginImport([...input.files], target)
  }
  input.click()
}

const personMat = new MeshStandardMaterial({ color: '#b9b4ac', roughness: 0.9 })

/** A plain 175 cm figure standing next to the model, for scale. */
function Person({ x }: { x: number }) {
  return (
    <group position={[x, 0, 0]}>
      {[-0.09, 0.09].map((dx) => (
        <mesh key={dx} position={[dx, 0.42, 0]} material={personMat}>
          <capsuleGeometry args={[0.065, 0.72, 4, 12]} />
        </mesh>
      ))}
      <mesh position={[0, 1.16, 0]} material={personMat}>
        <capsuleGeometry args={[0.17, 0.42, 4, 16]} />
      </mesh>
      {[-0.24, 0.24].map((dx) => (
        <mesh key={dx} position={[dx, 1.12, 0]} material={personMat}>
          <capsuleGeometry args={[0.045, 0.56, 4, 10]} />
        </mesh>
      ))}
      <mesh position={[0, 1.64, 0]} material={personMat}>
        <sphereGeometry args={[0.105, 24, 16]} />
      </mesh>
      <TextSprite text="175 cm" position={[0, 1.86, 0]} />
    </group>
  )
}

/** Frames the model and the person together from a three-quarter front view. */
function Frame({ left, right, top, depth }: { left: number; right: number; top: number; depth: number }) {
  const controls = useThree((s) => s.controls) as unknown as CameraControlsImpl | null
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height))
  useEffect(() => {
    if (!controls) return
    const cx = (left + right) / 2
    const cy = top / 2
    // Distance that fits the wider of the width and height in view, with some margin.
    const halfV = Math.tan((camera.fov * Math.PI) / 360)
    const need = Math.max((right - left) / 2 / (halfV * aspect), top / 2 / halfV) * 1.35 + depth / 2
    const dir = new Vector3(0.45, 0.32, 1).normalize().multiplyScalar(need)
    void controls.setLookAt(cx + dir.x, cy + dir.y, dir.z, cx, cy * 0.85, 0, false)
  }, [controls, camera, aspect, left, right, top, depth])
  return null
}

function Preview() {
  const root = useImporter((s) => s.root)
  const up = useImporter((s) => s.up)
  const turns = useImporter((s) => s.turns)
  const scale = useImporter((s) => s.scale)
  const posed = useMemo(() => (root ? poseMatrix(root, { up, turns, scale }) : null), [root, up, turns, scale])
  const size = posed?.size
  const largest = size ? Math.max(size.x, size.y, size.z, 1.75) : 2
  const personX = size ? size.x / 2 + 0.45 : 1

  if (!posed || !root) return null
  return (
    <Canvas shadows dpr={[1, 2]} camera={{ position: [2, 1.6, 3], fov: 35, near: 0.01, far: 200 }}>
      <color attach="background" args={['#eeece8']} />
      <Environment />
      <directionalLight position={[-2, 4, 3]} intensity={1.6} castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0004}>
        <orthographicCamera attach="shadow-camera" args={[-largest * 1.5, largest * 1.5, largest * 1.5, -largest * 1.5, 0.1, 30]} />
      </directionalLight>
      <Grid infiniteGrid cellSize={0.1} cellThickness={0.6} sectionSize={1} sectionThickness={1} cellColor="#d5d1ca" sectionColor="#b9b3aa" fadeDistance={30} position={[0, -0.0005, 0]} />
      <mesh rotation-x={-Math.PI / 2} position-y={-0.001} receiveShadow>
        <planeGeometry args={[60, 60]} />
        <shadowMaterial opacity={0.18} />
      </mesh>
      <group matrix={posed.matrix} matrixAutoUpdate={false}>
        <primitive object={root} />
      </group>
      <Person x={personX} />
      {/* Front marker: an arrow on the floor in front of the model. */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.002, posed.size.z / 2 + 0.12]}>
        <circleGeometry args={[Math.max(0.08, largest * 0.06), 3, -Math.PI / 2]} />
        <meshBasicMaterial color="#3b82f6" />
      </mesh>
      <TextSprite text="Front" position={[0, 0.02, posed.size.z / 2 + 0.12 + Math.max(0.16, largest * 0.12)]} color="#ffffff" background="rgba(59,130,246,0.95)" />
      <CameraControls makeDefault smoothTime={0.15} minDistance={0.2} maxDistance={60} />
      <Frame left={-posed.size.x / 2} right={personX + 0.3} top={Math.max(posed.size.y, 1.9)} depth={posed.size.z} />
    </Canvas>
  )
}

const PLACEMENTS: [Placement, string][] = [
  ['floor', 'Floor'],
  ['wall', 'Wall'],
  ['surface', 'On top'],
  ['ceiling', 'Ceiling'],
]

function Settings() {
  const s = useImporter()
  const posed = useMemo(() => (s.root ? poseMatrix(s.root, { up: s.up, turns: s.turns, scale: s.scale }) : null), [s.root, s.up, s.turns, s.scale])
  if (!posed) return null
  const size = posed.size
  const units = unitsFor(s.scale)
  const seg = (active: boolean) => `flex-1 rounded-md py-1 text-xs ${active ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`
  // Typing one side scales the whole model, keeping its proportions.
  const setSide = (current: number) => (v: number) => current > 0 && s.set({ scale: s.scale * (v / current) })
  const heavy = s.triangles > MAX_TRIANGLES
  return (
    <div className="flex min-h-0 flex-col gap-4 overflow-y-auto p-4 text-sm">
      <label className="block space-y-1">
        <span className="text-xs text-muted">Name</span>
        <input
          value={s.name}
          onChange={(e) => s.set({ name: e.target.value })}
          onKeyDown={(e) => e.stopPropagation()}
          className="w-full rounded-md border border-line bg-surface px-2 py-1.5 text-ink outline-none focus:border-accent"
        />
      </label>

      <section className="space-y-2">
        <h3 className="text-xs font-medium text-muted">Size</h3>
        <NumberField label="Width" unit="cm" value={size.x} min={0.005} max={20} onCommit={setSide(size.x)} />
        <NumberField label="Depth" unit="cm" value={size.z} min={0.005} max={20} onCommit={setSide(size.z)} />
        <NumberField label="Height" unit="cm" value={size.y} min={0.005} max={20} onCommit={setSide(size.y)} />
        <label className="flex items-center justify-between gap-3">
          <span className="text-muted" title="Model files rarely say which units they use; this was guessed from the size">
            File units
          </span>
          <select
            value={units ?? 'custom'}
            onChange={(e) => e.target.value !== 'custom' && s.set({ scale: UNIT_SCALE[e.target.value as Units] })}
            className="rounded-md border border-line bg-surface px-1.5 py-1 text-ink outline-none focus:border-accent"
          >
            {(Object.keys(UNIT_LABELS) as Units[]).map((u) => (
              <option key={u} value={u}>
                {UNIT_LABELS[u]}
              </option>
            ))}
            {!units && <option value="custom">Custom size</option>}
          </select>
        </label>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-medium text-muted">Orientation</h3>
        <div className="flex items-center justify-between gap-3">
          <span className="text-muted">Up is</span>
          <div className="flex w-36 rounded-lg bg-sunken p-0.5">
            <button type="button" className={seg(s.up === 'y')} onClick={() => s.set({ up: 'y' })} title="Most glTF, FBX and OBJ files">
              Y axis
            </button>
            <button type="button" className={seg(s.up === 'z')} onClick={() => s.set({ up: 'z' })} title="Most CAD and 3D printing files (STL)">
              Z axis
            </button>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-muted">Turn the front</span>
          <div className="flex gap-1">
            <button type="button" aria-label="Turn left" title="Turn 90° left" onClick={() => s.set({ turns: s.turns - 1 })} className="rounded-md bg-sunken p-1.5 text-ink hover:bg-line/60">
              <RotateCcw size={14} />
            </button>
            <button type="button" aria-label="Turn right" title="Turn 90° right" onClick={() => s.set({ turns: s.turns + 1 })} className="rounded-md bg-sunken p-1.5 text-ink hover:bg-line/60">
              <RotateCw size={14} />
            </button>
          </div>
        </div>
        <p className="text-[11px] text-muted">The blue arrow marks the front: the side that faces into the room.</p>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-medium text-muted">Placement</h3>
        <div className="flex rounded-lg bg-sunken p-0.5">
          {PLACEMENTS.map(([p, label]) => (
            <button key={p} type="button" className={seg(s.placement === p)} onClick={() => s.set({ placement: p })}>
              {label}
            </button>
          ))}
        </div>
        <label className="flex items-center justify-between gap-3">
          <span className="text-muted">Category</span>
          <select value={s.category} onChange={(e) => s.set({ category: e.target.value as Category })} className="rounded-md border border-line bg-surface px-1.5 py-1 text-ink outline-none focus:border-accent">
            {(Object.keys(CATEGORY_LABELS) as Category[]).map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-muted">
          <input type="checkbox" checked={s.surface} onChange={(e) => s.set({ surface: e.target.checked })} className="accent-accent" />
          Things can stand on top of it
        </label>
      </section>

      <section className="space-y-1.5 text-xs text-muted">
        <p>
          {s.format?.toUpperCase()} · {s.triangles.toLocaleString()} triangles
        </p>
        {heavy && (
          <p className="flex gap-1.5 text-amber-700">
            <AlertTriangle size={13} className="mt-px shrink-0" />
            This is a heavy model. It will be simplified to about {MAX_TRIANGLES.toLocaleString()} triangles so your home stays smooth.
          </p>
        )}
        {s.warnings.map((w) => (
          <p key={w} className="flex gap-1.5 text-amber-700">
            <AlertTriangle size={13} className="mt-px shrink-0" />
            {w}
          </p>
        ))}
      </section>
    </div>
  )
}

export function ImportDialog() {
  const open = useImporter((s) => s.open)
  const stage = useImporter((s) => s.stage)
  const error = useImporter((s) => s.error)
  const progress = useImporter((s) => s.progress)
  const target = useImporter((s) => s.target)
  const close = useImporter((s) => s.close)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && useImporter.getState().stage !== 'saving') close()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, close])

  if (!open) return null
  const busy = stage === 'saving'
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-6" role="dialog" aria-modal="true" aria-label="Import a model">
      <div className="panel flex h-[min(640px,100%)] w-[min(980px,100%)] flex-col overflow-hidden !bg-surface">
        <header className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <h2 className="text-sm font-medium text-ink">Import a model</h2>
          <button type="button" aria-label="Close" disabled={busy} onClick={close} className="rounded-md p-1 text-muted hover:text-ink disabled:opacity-40">
            <X size={16} />
          </button>
        </header>

        {stage === 'reading' && (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-sm text-muted">
            <Loader2 size={22} className="animate-spin" />
            Reading the model…
          </div>
        )}

        {stage === 'error' && (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-10 text-center text-sm">
            <AlertTriangle size={22} className="text-rose-600" />
            <p className="max-w-md text-ink">{error}</p>
            <button type="button" onClick={() => pickModelFiles(target)} className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-white hover:brightness-110">
              <Upload size={14} /> Choose another file
            </button>
          </div>
        )}

        {(stage === 'ready' || stage === 'saving') && (
          <div className="grid min-h-0 flex-1 grid-cols-[1fr_300px]">
            <div className="relative min-h-0">
              <Preview />
              <p className="pointer-events-none absolute bottom-2 left-3 text-[11px] text-muted">Drag to look around · scroll to zoom</p>
            </div>
            <div className="flex min-h-0 flex-col border-l border-line">
              <Settings />
              {error && <p className="mx-4 mb-2 rounded-md bg-rose-50 px-2 py-1.5 text-xs text-rose-700">{error}</p>}
              <footer className="mt-auto flex gap-2 border-t border-line p-3">
                {target.kind === 'new' && (
                  <button type="button" disabled={busy} onClick={() => void finishImport(false)} className="flex-1 rounded-lg bg-sunken py-1.5 text-ink hover:bg-line/60 disabled:opacity-50">
                    Add to My items
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void finishImport(true)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent py-1.5 text-white hover:brightness-110 disabled:opacity-70"
                >
                  {busy ? (
                    <>
                      <Loader2 size={14} className="animate-spin" /> {progress}…
                    </>
                  ) : target.kind === 'replace' ? (
                    'Use for this item'
                  ) : (
                    'Add and place'
                  )}
                </button>
              </footer>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
