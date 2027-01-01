'use client'
import { useEffect } from 'react'
import { useT } from '@/infra/i18n/client'
import type { SideMenu } from '../../hooks/useSideMenu'
import { modules } from '../sidebarNav'
import { ModuleBadge } from '../SidebarParts'
import { BlockHead, useSideBlock } from './SideBlock'

/** The modules of the organization. The badges stay on the page while the block is closed: lib/moduleBadges.ts of the company
 *  sorts them into their groups there, and they show at once. */
export function Modules({ m }: { m: SideMenu }) {
  const t = useT()
  const block = useSideBlock(m, 'modules')
  useEffect(() => {
    if (block.isOpen) window.dispatchEvent(new Event('byk-badges-shown'))
  }, [block.isOpen])
  return (
    <div style={{ flexShrink: 0, padding: '8px 16px', borderBottom: '1px solid var(--byk-border)' }}>
      <BlockHead {...block}>
        <span style={{ textTransform: 'uppercase', letterSpacing: '0.03em' }}>{t('Modules')}</span>
      </BlockHead>
      <div style={{ display: block.isOpen ? 'block' : 'none', paddingBlock: 4 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {modules.map(x => (
            <ModuleBadge key={x.code} code={x.code} color={x.color} />
          ))}
        </div>
      </div>
    </div>
  )
}
