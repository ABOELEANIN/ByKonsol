'use client'
import { C, exo, mono } from '@/shared/ui/kit'
import type { ImportMapping } from '../../hooks/useImportMapping'
import { FIELDS, colName } from '../../lib/ordersMapping'
import { sel } from '../orderStyles'

const wide: React.CSSProperties = { ...sel, width: '100%', padding: '6px 8px' }
const th: React.CSSProperties = {
  padding: '6px 10px',
  textAlign: 'start',
  fontFamily: mono,
  fontSize: 11,
  color: C.faint,
  letterSpacing: '0.03em',
  fontWeight: 400,
  borderBottom: '1px solid var(--byk-border)',
}
const td: React.CSSProperties = {
  padding: '6px 10px',
  fontFamily: exo,
  fontSize: 13,
  color: C.sec,
  borderBottom: '1px solid var(--byk-border)',
  verticalAlign: 'middle',
}

function FieldRow({ m, f, columns }: { m: ImportMapping; f: (typeof FIELDS)[number]; columns: string[] }) {
  const s = m.map.fields[f.key]
  const v = s ? (s.fixed !== undefined ? 'fixed' : String(s.col)) : ''
  return (
    <tr>
      <td style={{ ...td, color: C.text, width: 230 }}>
        {f.label}
        {f.required && <span style={{ color: C.red }}> *</span>}
        {f.hint && <div style={{ fontSize: 12, color: C.faint }}>{f.hint}</div>}
      </td>
      <td style={{ ...td, width: 300 }}>
        <select
          aria-label={`Source for ${f.label}`}
          value={v}
          onChange={e => m.setField(f.key, e.target.value)}
          style={wide}
        >
          <option value="">— not in the file —</option>
          <option value="fixed">Same value for every row…</option>
          {columns.map((title, i) => (
            <option key={i} value={i}>
              {colName(i)} · {title}
            </option>
          ))}
        </select>
        {s?.fixed !== undefined && (
          <input
            aria-label={`Value for ${f.label}`}
            value={s.fixed}
            placeholder="Value for every row"
            onChange={e => m.setFixed(f.key, e.target.value)}
            style={{ ...wide, marginTop: 4 }}
          />
        )}
      </td>
      <td style={{ ...td, fontSize: 13 }}>
        {s?.col != null
          ? m.sample(s.col).map(x => (
              <div
                key={x}
                dir="auto"
                style={{
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: 320,
                }}
              >
                {x}
              </div>
            ))
          : null}
      </td>
    </tr>
  )
}

/** One row for each field of an order: where it comes from, with examples */
export function FieldTable({ m }: { m: ImportMapping }) {
  const columns = Array.from({ length: m.ncols }, (_, i) => m.title(i).slice(0, 40))
  return (
    <div style={{ border: '1px solid var(--byk-border)', borderRadius: 8, overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 760 }}>
        <thead>
          <tr>
            {['PORTAL FIELD', 'TAKE IT FROM', 'EXAMPLES FROM THE FILE'].map(h => (
              <th key={h} style={th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {FIELDS.map(f => (
            <FieldRow key={f.key} m={m} f={f} columns={columns} />
          ))}
        </tbody>
      </table>
    </div>
  )
}
