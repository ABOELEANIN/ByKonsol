import { LoadSign } from '@/shared/ui/LoadSign'

/** The load types as pictures; a click shows only that one, a second click shows all again */
export function LoadPicks({
  value,
  set,
  list,
}: {
  value: string
  set: (v: string) => void
  /** Code and name of the load types on the map */
  list: [string, string][]
}) {
  const chosen = list.find(([code]) => code === value)
  return (
    <div role="group" aria-label="Load type" style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
      <span style={{ fontSize: 11, color: 'var(--byk-sub)', fontWeight: 600 }}>Load type</span>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {list.map(([code, name]) => (
          <button
            key={code}
            type="button"
            title={name}
            aria-label={name}
            aria-pressed={value === code}
            onClick={() => set(value === code ? '' : code)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: 2,
              borderRadius: 6,
              cursor: 'pointer',
              background: value === code ? 'rgba(14,165,233,.18)' : 'var(--byk-bg)',
              border: `1px solid ${value === code ? '#0EA5E9' : 'var(--byk-border)'}`,
            }}
          >
            <LoadSign load={code} size={26} />
          </button>
        ))}
      </div>
      {chosen && <span style={{ fontSize: 11, color: 'var(--byk-text)' }}>{chosen[1]}</span>}
    </div>
  )
}
