import type { CSSProperties } from 'react'
import type { IconName } from './iconMap'

export const ICON_FOLDER = '/icons/v1'

export type SignName = Exclude<IconName, `map-${string}`>

/** A small picture in a line of text or before a button's words. Only for icons whose file has the icon's own name (not the
 *  redrawn My MAP ones): it leaves the lists of iconMap.ts out, so a page does not load them for one small sign. */
export function Sign({ name, size = 16 }: { name: SignName; size?: number }) {
  const style = {
    width: size,
    height: size,
    verticalAlign: '-3px',
    '--icon-dark': `url(${ICON_FOLDER}/dark/${name}.webp)`,
    '--icon-light': `url(${ICON_FOLDER}/light/${name}.webp)`,
  } as CSSProperties
  return <span aria-hidden="true" className="byk-icon" data-icon={name} style={style} />
}
