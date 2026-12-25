import type { CSSProperties } from 'react'
import { ICON_FOLDER } from './Sign'

/** The ByKonsol mark: the owner's picture, for the dark or the light theme. It is a picture and not drawn text, because
 *  drawn letters move out of the frame on pages that read from right to left. Pass `on` where the surface behind it is
 *  always dark. */
export function BykMark({ size = 32, on }: { size?: number; on?: 'dark' }) {
  const style = {
    width: size,
    height: size,
    '--icon-dark': `url(${ICON_FOLDER}/dark/bykonsol.webp)`,
    '--icon-light': `url(${ICON_FOLDER}/${on ?? 'light'}/bykonsol.webp)`,
  } as CSSProperties
  return <span aria-hidden="true" className="byk-icon" data-icon="bykonsol" data-on={on} style={style} />
}
