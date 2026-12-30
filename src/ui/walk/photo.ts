import { exportImage } from '../../export/exporters'
import { releaseLook } from '../../scene/walk/look'
import { useSession } from '../../state/session'
import { useViewStore } from '../../state/viewStore'
import { useWalk } from '../../state/walkStore'

/** Saves what you see as a picture, the way Export → Image does. Nothing drawn for guidance is in it. */
export async function takePhoto() {
  if (useWalk.getState().posing || useViewStore.getState().view !== 'walk') return
  useWalk.setState({ posing: true })
  // Choosing where to save it needs the cursor.
  releaseLook()
  try {
    await exportImage()
  } catch (e) {
    console.error('Saving the picture:', e)
    useSession.getState().notify('The picture could not be saved.')
  } finally {
    useWalk.setState({ posing: false })
  }
}
