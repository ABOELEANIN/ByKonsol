'use client'
import { useT } from '@/infra/i18n/client'
import CacheSize from '@/shared/ui/CacheSize'
import { AppIcon } from '@/shared/ui/PageIcon'
import type { SideMenu } from '../../hooks/useSideMenu'
import { BykMark } from '../SidebarParts'

/** The name on top of the menu, with the pin (computer) or the cross that closes it (phone). */
export function Brand({ m }: { m: SideMenu }) {
  const t = useT()
  const { open, mobile, pinned } = m
  return (
    <div
      style={{
        padding: open ? '20px 12px 20px 16px' : '20px 0',
        borderBottom: '1px solid var(--byk-border)',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        justifyContent: open ? 'flex-start' : 'center',
      }}
    >
      <BykMark size={open ? 36 : 30} />
      {open && (
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontFamily: 'Orbitron,sans-serif',
              fontWeight: 900,
              fontSize: 16,
              color: 'var(--byk-text)',
              letterSpacing: '0.08em',
            }}
            translate="no"
          >
            KONSOL
          </div>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontSize: 10,
              color: 'var(--byk-dim)',
              letterSpacing: '0.02em',
              marginTop: 1,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {t('Logistics orchestration')}
          </div>
          <CacheSize />
        </div>
      )}
      {mobile && (
        <button
          type="button"
          ref={m.closer}
          onClick={m.closeMenu}
          aria-label="Close menu"
          style={{
            marginLeft: 'auto',
            width: 44,
            height: 44,
            background: 'transparent',
            border: 'none',
            color: 'var(--byk-sub)',
            fontSize: 22,
            cursor: 'pointer',
          }}
        >
          ×
        </button>
      )}
      {open && !mobile && (
        <button
          type="button"
          className="byk-side-pin"
          onClick={m.togglePin}
          title={pinned ? 'Unpin — collapse to icons, open on hover' : 'Pin the sidebar open'}
          aria-pressed={pinned}
          style={{
            alignSelf: 'flex-start',
            background: pinned ? 'rgba(56,189,248,0.1)' : 'transparent',
            border: `1px solid ${pinned ? '#38BDF8' : 'var(--byk-muted)'}`,
            color: pinned ? '#38BDF8' : 'var(--byk-sub)',
            borderRadius: 4,
            cursor: 'pointer',
            fontFamily: "'Poppins',sans-serif",
            fontSize: 13,
            lineHeight: 1,
            padding: '3px 5px',
            flexShrink: 0,
          }}
        >
          <AppIcon name="sidebar" size={20} style={{ display: 'block' }} />
        </button>
      )}
    </div>
  )
}
