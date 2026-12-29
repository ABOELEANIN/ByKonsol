import { font } from '../../lib/mapLib'
import type { MyMap } from '../useMyMap'
import { truckLabel } from '@/shared/lib/loadTypes'
import { LoadPicks } from './LoadPicks'
import { StatusChips } from './StatusChips'

const same = (names: string[]) => names.map((n): [string, string] => [n, n])

export function FilterPanel({ m }: { m: MyMap }) {
  const { narrow, opts } = m
  const {
    fLoad,
    setFLoad,
    fEquipment,
    setFEquipment,
    fModule,
    setFModule,
    fPartner,
    setFPartner,
    fLsp,
    setFLsp,
    fPort,
    setFPort,
  } = m
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: narrow ? 'repeat(2, minmax(0, 1fr))' : 'repeat(6, minmax(0, 1fr))',
        gap: 8,
        padding: 10,
        borderRadius: 9,
        border: '1px solid var(--byk-border)',
        background: 'var(--byk-surface)',
      }}
    >
      {narrow && (
        <div style={{ gridColumn: '1 / -1', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <StatusChips m={m} />
        </div>
      )}
      <Choose label="Module" value={fModule} set={setFModule} list={same(opts.mods)} />
      <LoadPicks value={fLoad} set={setFLoad} list={opts.loads} />
      <Choose
        label="Equipment"
        value={fEquipment}
        set={setFEquipment}
        list={opts.equipment.map(({ code }) => [code, truckLabel(code) || code])}
        none={opts.equipment.filter(e => !e.here).map(e => e.code)}
      />
      <Choose label="External organization" value={fPartner} set={setFPartner} list={same(opts.parts)} />
      <Choose label="Carrier / LSP" value={fLsp} set={setFLsp} list={same(opts.lsps)} />
      <Choose label="Port or customs" value={fPort} set={setFPort} list={opts.ports} />
    </div>
  )
}

function Choose({
  label,
  value: v,
  set,
  list,
  none = [],
}: {
  label: string
  value: string
  set: (v: string) => void
  list: [string, string][]
  /** Choices no shipment has now */
  none?: string[]
}) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
      <span style={{ fontSize: 11, color: 'var(--byk-sub)', fontWeight: 600 }}>{label}</span>
      <select
        value={v}
        onChange={e => set(e.target.value)}
        style={{
          background: 'var(--byk-bg)',
          color: 'var(--byk-text)',
          border: `1px solid ${v ? '#0EA5E9' : 'var(--byk-border)'}`,
          borderRadius: 6,
          padding: '6px 8px',
          fontFamily: font,
          fontSize: 12,
          minWidth: 0,
        }}
      >
        <option value="">All</option>
        {list.map(([k, l]) => (
          <option key={k} value={k} translate="no" disabled={k !== v && none.includes(k)}>
            {l === k || l.startsWith(`${k}-`) ? l : `${l} (${k})`}
          </option>
        ))}
      </select>
    </label>
  )
}
