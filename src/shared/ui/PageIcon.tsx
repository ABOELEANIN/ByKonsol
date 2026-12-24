import type { CSSProperties, ReactNode } from 'react'
import { PAGE_ICONS, pictureOf, type IconName } from './iconMap'

export const ICON_FOLDER = '/icons/v1'

/** One picture of the icon set. It follows the dark or light theme by itself (only that picture is loaded); pass `on`
 *  where the surface behind it is always dark or always light. The label beside it or the button's name says what it is.
 *  A picture the Portal Super Admin uploaded in ICON LIBRARY takes its place (shared/lib/ownIcons.ts). `children` is the
 *  drawn sign shown while an icon of NEEDED_ICONS has no picture. */
export function AppIcon({
  name,
  size = 24,
  on,
  style,
  children,
}: {
  name: IconName
  size?: number
  on?: 'dark' | 'light'
  style?: CSSProperties
  children?: ReactNode
}) {
  const file = pictureOf(name)
  const pictures = file && {
    '--icon-dark': `url(${ICON_FOLDER}/${on ?? 'dark'}/${file}.webp)`,
    '--icon-light': `url(${ICON_FOLDER}/${on ?? 'light'}/${file}.webp)`,
  }
  return (
    <span
      aria-hidden="true"
      className="byk-icon"
      data-icon={name}
      data-on={on}
      style={{ width: size, height: size, ...pictures, ...style } as CSSProperties}
    >
      {children}
    </span>
  )
}

/** A small picture in a line of text or before a button's words. */
export function Sign({ name, size = 16 }: { name: IconName; size?: number }) {
  return <AppIcon name={name} size={size} style={{ verticalAlign: '-3px' }} />
}

/** The icon of a page, by its address. `glyph` stands in for a page without a picture. */
export function PageIcon({ href, glyph = '•', size = 24 }: { href: string; glyph?: string; size?: number }) {
  const name = PAGE_ICONS[href]
  if (name) return <AppIcon name={name} size={size} />
  return (
    <span
      aria-hidden="true"
      style={{ width: size, flexShrink: 0, textAlign: 'center', fontSize: size * 0.7, lineHeight: 1, color: '#38BDF8' }}
    >
      {glyph}
    </span>
  )
}
