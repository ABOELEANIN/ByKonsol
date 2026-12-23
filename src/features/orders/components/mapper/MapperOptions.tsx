'use client'
import { C, Input, exo, mono } from '@/shared/ui/kit'
import type { ImportMapping } from '../../hooks/useImportMapping'

function Check({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <label
      style={{
        display: 'flex',
        gap: 8,
        alignItems: 'center',
        fontFamily: exo,
        fontSize: 13,
        color: C.sec,
        cursor: 'pointer',
      }}
    >
      <input type="checkbox" checked={on} onChange={e => onChange(e.target.checked)} /> {label}
    </label>
  )
}

/** How the file is read, and the name of the mapping */
export function MapperOptions({ m }: { m: ImportMapping }) {
  const { map, setMap, profile, setProfile } = m
  return (
    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
      <Check
        on={map.headerRow}
        onChange={headerRow => setMap(m => ({ ...m, headerRow }))}
        label="First row is column titles"
      />
      <Check
        on={map.skipNoItemCode}
        onChange={skipNoItemCode => setMap(m => ({ ...m, skipNoItemCode }))}
        label="Skip lines without a goods/service code"
      />
      <span style={{ flex: 1 }} />
      <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>MAPPING NAME</span>
      <div style={{ width: 220 }}>
        <Input value={profile?.name || ''} onChange={e => setProfile(p => ({ ...(p || {}), name: e.target.value }))} />
      </div>
      {profile?.id && <span style={{ fontFamily: mono, fontSize: 12, color: C.green }}>SAVED MAPPING LOADED</span>}
    </div>
  )
}
