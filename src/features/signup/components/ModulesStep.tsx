'use client'
// Third step of the registration form: the modules the organization needs, in the four groups of the app.
import { plainBtn } from './AuthShell'
import { MODULE_GROUPS, addedTo, type Levels } from '../lib/rules'

const FITS = {
  ...{ CORE: 'Belongs to a company like yours', CONDITIONAL: 'Fits when you need it' },
  OUTSIDE: 'Not usual for a company like yours',
}
type Props = { chosen: string[]; levels: Levels; onChange: (chosen: string[]) => void }
export default function ModulesStep({ chosen, levels, onChange }: Props) {
  const added = addedTo(chosen)
  const on = (c: string) => chosen.includes(c) || added.includes(c)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <p style={{ margin: 0, fontSize: 14, color: 'var(--byk-sub)' }}>
        Which modules does your organization need? Choose all that apply. You can switch them on and off later in the
        settings.
      </p>
      {added.length > 0 && (
        <p role="status" style={{ margin: 0, fontSize: 14, color: '#F59E0B' }}>
          {`Added: ${added.join(', ')}. Customs, compliance and finance modules need all four logistics modules, and the customs modules also need Customs.`}
        </p>
      )}
      {chosen.length > 0 && (
        <button
          type="button"
          style={{ ...plainBtn, width: 'auto', alignSelf: 'flex-start', padding: '0 14px' }}
          onClick={() => onChange([])}
        >
          Clear all
        </button>
      )}
      {MODULE_GROUPS.map(g => (
        <fieldset key={g.title} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
          <legend style={{ fontSize: 15, fontWeight: 600, color: 'var(--byk-text)', marginBottom: 10, padding: 0 }}>
            {g.title}
          </legend>
          <div
            style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))', gap: 10 }}
          >
            {g.modules.map(([c, n]) => (
              <label
                key={c}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  minHeight: 44,
                  boxSizing: 'border-box',
                  border: `1px solid ${on(c) ? '#129AF1' : 'var(--byk-border)'}`,
                  borderRadius: 6,
                  padding: '8px 12px',
                  fontSize: 14,
                  color: 'var(--byk-text)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={on(c)}
                  disabled={added.includes(c)}
                  onChange={() => onChange(chosen.includes(c) ? chosen.filter(x => x !== c) : [...chosen, c])}
                  style={{ flexShrink: 0 }}
                />
                <span translate="no" style={{ fontWeight: 600, minWidth: 38, flexShrink: 0 }}>
                  {c}
                </span>
                <span>
                  <span>{n}</span>
                  {levels[c] && (
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--byk-dim)' }}>{FITS[levels[c]]}</span>
                  )}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  )
}
