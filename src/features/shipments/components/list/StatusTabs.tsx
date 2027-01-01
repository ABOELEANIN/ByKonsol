import { useEffect, useRef } from 'react'
import type { Tab } from '../../lib/board'
import { font } from '../detail/look'
import { LATE } from './look'

const count: React.CSSProperties = {
  ...{ borderRadius: 9, padding: '1px 7px', fontSize: 11, fontWeight: 700, background: 'var(--byk-muted)' },
}

type Props = { tabs: (Omit<Tab, 'n'> & { n?: number })[]; at: string; go: (tab: string) => void }
/** One tab for each status, with how many shipments are in it and how many of them are late */
export function StatusTabs({ tabs, at, go }: Props) {
  const chosen = useRef<HTMLButtonElement>(null)
  // on a phone the row is wider than the screen: the chosen tab comes into view
  // (a new browser answers with a promise here, which must not become what an effect gives back)
  useEffect(() => {
    chosen.current?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
  }, [at])
  return (
    <div
      className="byk-tabs"
      role="group"
      aria-label="STATUS"
      style={{
        display: 'flex',
        gap: 4,
        flexWrap: 'wrap',
        borderBottom: '1px solid var(--byk-border)',
        marginBottom: 14,
      }}
    >
      {tabs.map(t => {
        const on = t.key === at
        return (
          <button
            key={t.key}
            ref={on ? chosen : undefined}
            type="button"
            aria-pressed={on}
            onClick={() => go(t.key)}
            style={{
              ...{ background: 'none', border: 'none', borderBottom: `3px solid ${on ? '#129AF1' : 'transparent'}` },
              ...{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 12px', cursor: 'pointer' },
              ...{ fontFamily: font, fontSize: 13, fontWeight: on ? 700 : 400, letterSpacing: '0.03em' },
              color: on ? 'var(--byk-text)' : 'var(--byk-sub)',
            }}
          >
            <span style={{ textTransform: 'uppercase' }}>
              {t.nr !== undefined && <span translate="no">{`${t.nr}_`}</span>}
              <span>{t.label}</span>
            </span>
            {t.n !== undefined && (
              <span translate="no" style={{ ...count, color: 'var(--byk-text)' }}>
                {t.n}
              </span>
            )}
            {t.late > 0 && <span style={{ fontSize: 11, fontWeight: 700, color: LATE }}>{`${t.late} LATE`}</span>}
          </button>
        )
      })}
    </div>
  )
}
