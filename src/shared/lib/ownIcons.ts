/** Pictures the Portal Super Admin uploaded in ICON LIBRARY (public.app_icons). They take the place of the built-in
 *  picture through one style sheet in the page head, so they show for everybody without a release. */
import { isGraphic } from './mapPictures'

export type OwnIcon = { name: string; updated_at: string }

export const ICON_NAME = /^[a-z][a-z0-9-]{1,59}$/
export const OWN_ICONS_STYLE = 'byk-own-icons'

/** Address of an uploaded picture. The time in it changes with every upload, so the browser may keep the picture. */
const ownIconUrl = (i: OwnIcon, theme: 'dark' | 'light') =>
  `/icons/own/${i.name}/${theme}/${Date.parse(i.updated_at) || 0}`

/** Without quotes and signs such as > and &, which React writes in another form inside a style element. */
export function ownIconsCss(icons: OwnIcon[]): string {
  return icons
    .filter(i => ICON_NAME.test(i.name))
    .map(i => {
      const dark = `url(${ownIconUrl(i, 'dark')})`,
        light = `url(${ownIconUrl(i, 'light')})`
      if (isGraphic(i.name)) return `:root{--${i.name}:${dark}}`
      const at = `.byk-icon[data-icon=${i.name}]`
      return (
        `${at}{display:inline-block;--icon-dark:${dark}!important;--icon-light:${light}!important}` +
        `${at}[data-on=dark]{--icon-light:${dark}!important}${at}[data-on=light]{--icon-dark:${light}!important}` +
        `${at} *{display:none}`
      )
    })
    .join('')
}
