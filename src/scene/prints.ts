/** The parts of an item that can show a picture. */
export const PICTURE_SLOT = 'art'
/** A ready-made print is flat shapes in several inks, side by side: your own picture takes the place of them all. */
export const isPrint = (slot: string) => slot === PICTURE_SLOT || slot.startsWith('print-')
