import { useState } from 'react'
import { btn } from './look'
import type { Layouts } from './useLayouts'

/** The Portal Super Admin sets the default layout, or takes everybody back to it. */
export function ForEveryone({ h, layouts }: { h: string; layouts: Layouts }) {
  const [confirmReset, setConfirmReset] = useState(false)
  return (
    <div
      style={{
        marginTop: 10,
        paddingTop: 10,
        borderTop: '1px solid var(--byk-border)',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      }}
    >
      <div style={{ fontSize: 12, color: 'var(--byk-dim)', letterSpacing: '0.03em' }}>
        DEFAULT LAYOUT FOR ALL ORGANIZATIONS
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button
          type="button"
          style={{ ...btn, color: '#129AF1', borderColor: '#129AF1' }}
          onClick={() => layouts.setDefault(h, layouts.prefs[h] || {})}
          title="Everyone who has not changed this table sees it laid out as it is now"
        >
          SET AS DEFAULT
        </button>
        {layouts.defaults[h] && (
          <button type="button" style={btn} onClick={() => layouts.setDefault(h, null)}>
            CLEAR DEFAULT
          </button>
        )}
      </div>
      {!confirmReset ? (
        <button
          type="button"
          style={{ ...btn, color: '#F87171', borderColor: '#F87171' }}
          onClick={() => setConfirmReset(true)}
          title="Removes every person's saved layouts, on every table, so everyone sees the defaults"
        >
          RESET ALL USERS TO DEFAULT
        </button>
      ) : (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, color: '#F87171' }}>Every user, every table. Sure?</span>
          <button
            type="button"
            style={{ ...btn, color: '#fff', background: '#DC2626', borderColor: '#DC2626' }}
            onClick={async () => {
              await layouts.resetEveryone()
              setConfirmReset(false)
            }}
          >
            YES, RESET ALL
          </button>
          <button type="button" style={btn} onClick={() => setConfirmReset(false)}>
            CANCEL
          </button>
        </div>
      )}
    </div>
  )
}
