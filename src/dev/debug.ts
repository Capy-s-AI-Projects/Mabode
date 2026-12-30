/**
 * Development only: a handle on the running app for scripts that drive it (`window.mabode`). Importing
 * modules from the console instead can give a second copy of them, with stores of its own.
 */
import { useDocStore, activeLevel } from '../state/documentStore'
import { useNavStore } from '../state/navStore'
import { useViewStore } from '../state/viewStore'
import { derivedFor } from '../scene/derived'
import { EXPOSURE } from '../scene/light/exposure'
import { LIT } from '../scene/light/shading'
import { stats } from '../scene/light/baker'
import { scene } from '../scene/sceneAccess'
import { walkFrom } from '../scene/WalkControls'
import { useWalk } from '../state/walkStore'
import { useWalkDoors } from '../state/walkDoors'

declare global {
  interface Window {
    mabode?: unknown
  }
}

window.mabode = { useDocStore, activeLevel, useNavStore, useViewStore, derivedFor, EXPOSURE, LIT, stats, walkFrom, useWalk, useWalkDoors, scene }
