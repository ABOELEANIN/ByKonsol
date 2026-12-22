'use client'
// Third step of the registration form: what the organization works with.
import { WORK } from '../lib/rules'

export default function WorkStep({ work, onChange }: { work: string[]; onChange: (work: string[]) => void }) {
  return (
    <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
      <legend style={{ fontSize: 14, color: 'var(--byk-sub)', marginBottom: 12, padding: 0 }}>
        What does your organization work with? Choose all that apply.
      </legend>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
        {WORK.map(([c, n]) => (
          <label
            key={c}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              minHeight: 44,
              boxSizing: 'border-box',
              border: `1px solid ${work.includes(c) ? '#38BDF8' : 'var(--byk-border)'}`,
              borderRadius: 6,
              padding: '8px 12px',
              fontSize: 14,
              color: 'var(--byk-text)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={work.includes(c)}
              onChange={() => onChange(work.includes(c) ? work.filter(x => x !== c) : [...work, c])}
            />
            <span>{n}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
