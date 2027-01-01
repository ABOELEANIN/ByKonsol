'use client'
import { useT } from '@/infra/i18n/client'
import { PlusBox } from '@/shared/ui/Collapse'
import type { SideMenu } from '../../hooks/useSideMenu'

/** A block of the menu that opens and closes as a whole. Closed at first; what a person opens stays open, as with the groups. */
export function useSideBlock(m: SideMenu, name: 'modules' | 'person') {
  const key = '@' + name // no group of the menu has such a key
  const isOpen = m.openGroups[key] ?? false
  return { isOpen, toggle: () => m.toggleGroup(key, isOpen) }
}

/** The line that stays when the block is closed */
export function BlockHead({
  isOpen,
  toggle,
  children,
}: ReturnType<typeof useSideBlock> & { children: React.ReactNode }) {
  const t = useT()
  return (
    <button
      type="button"
      className="byk-side-block"
      onClick={toggle}
      aria-expanded={isOpen}
      title={isOpen ? t('Collapse') : t('Expand')}
    >
      <PlusBox open={isOpen} color="var(--byk-dim2)" size={14} />
      {children}
    </button>
  )
}
