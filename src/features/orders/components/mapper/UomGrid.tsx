'use client'
import { C, exo, mono } from '@/shared/ui/kit'
import type { ImportMapping } from '../../hooks/useImportMapping'
import { sel } from '../orderStyles'

/** The units of the file and the unit of the portal for each */
export function UomGrid({ m, uomCodes }: { m: ImportMapping; uomCodes: string[] }) {
  const { map, setMap, uomValues } = m
  return (
    <div>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em', margin: '4px 0 6px' }}>
        UOM IN THE FILE → PORTAL UOM
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 8 }}>
        {uomValues.map(u => (
          <label
            key={u.value}
            style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: exo, fontSize: 13, color: C.sec }}
          >
            <span style={{ flex: 1, color: map.uom[u.value] ? C.text : C.red }}>
              {u.value} <span style={{ color: C.faint, fontSize: 12 }}>({u.count.toLocaleString()})</span>
            </span>
            <select
              aria-label={`Portal UOM for ${u.value}`}
              value={map.uom[u.value] || ''}
              onChange={e => setMap(m => ({ ...m, uom: { ...m.uom, [u.value]: e.target.value } }))}
              style={{ ...sel, width: 90, padding: '6px 8px' }}
            >
              <option value="">—</option>
              {uomCodes.map(c => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </div>
  )
}
