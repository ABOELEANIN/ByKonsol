import type { CSSProperties } from 'react'
import { vehicleFile } from '@/shared/lib/vehiclePictures'
import type { IconName } from './iconMap'

export const ICON_FOLDER = '/icons/v1'

export type SignName = Exclude<IconName, `map-${string}`>

/** A small picture in a line of text or before a button's words. Only for icons whose file has the icon's own name (not the
 *  redrawn My MAP ones): it leaves the lists of iconMap.ts out, so a page does not load them for one small sign. Pass `on` where the surface
 *  behind it is always dark or always light. */
export function Sign({ name, size = 16, on }: { name: SignName; size?: number; on?: 'dark' | 'light' }) {
  const file = vehicleFile(name.replace('truck-', '')) ?? name
  const style = {
    width: size,
    height: size,
    verticalAlign: `${5 - size / 2}px`, // the middle of the picture beside the middle of the words
    '--icon-dark': `url(${ICON_FOLDER}/${on ?? 'dark'}/${file}.webp)`,
    '--icon-light': `url(${ICON_FOLDER}/${on ?? 'light'}/${file}.webp)`,
  } as CSSProperties
  return <span aria-hidden="true" className="byk-icon" data-icon={name} data-on={on} style={style} />
}
