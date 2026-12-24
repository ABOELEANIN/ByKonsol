import { ICON_FOLDER } from './PageIcon'
import { pictureOf, type IconName } from './iconMap'

/** The same picture as AppIcon, for the few places that build their elements outside React. */
export function iconNode(name: IconName, size: number): HTMLElement {
  const node = document.createElement('span')
  const file = pictureOf(name)
  node.className = 'byk-icon'
  node.dataset.icon = name
  node.setAttribute('aria-hidden', 'true')
  node.style.width = node.style.height = `${size}px`
  if (file)
    for (const theme of ['dark', 'light'])
      node.style.setProperty(`--icon-${theme}`, `url(${ICON_FOLDER}/${theme}/${file}.webp)`)
  return node
}
