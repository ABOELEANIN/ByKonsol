'use client'
import { Field, Input, Select } from '@/shared/ui/kit'
import { NEXT_STATUS, s, typeName, type ItemRow, type Meta } from '../../lib/itemForm'
import { lab } from '../itemStyles'

export interface ItemForm {
  f: ItemRow
  row: ItemRow | null
  meta: Meta
  /** May this person change it */
  w: boolean
  up: (p: Partial<ItemRow>) => void
}

/** The code, the name, and the type and unit, which are fixed once it is approved. A type that was never chosen can still be chosen. */
export function ItemNames({ f, row, meta, w, up }: ItemForm) {
  const frozen = !!row && row.status !== 'DRAFT'
  const typeFixed = frozen && row.type_code !== 'UNSORTED'
  return (
    <>
      {!row && (
        <Field label="GOODS/SERVICE CODE" required>
          <Input
            value={f.item_code}
            onChange={e => up({ item_code: e.target.value.toUpperCase() })}
            placeholder="e.g. RMFBRBRS010"
          />
        </Field>
      )}
      <Field label="DESCRIPTION" required>
        <Input value={s(f.description)} disabled={!w} onChange={e => up({ description: e.target.value })} />
      </Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label={typeFixed ? 'TYPE · FIXED AFTER APPROVAL' : 'TYPE'} required>
          {typeFixed || !w ? (
            <Input value={typeName(meta, f.type_code)} disabled />
          ) : (
            <Select
              value={f.type_code}
              onChange={(v: string) => up({ type_code: v })}
              options={meta.types.map(t => ({ value: t.code, label: t.name }))}
            />
          )}
        </Field>
        <Field label={frozen ? 'BASE UNIT · FIXED AFTER APPROVAL' : 'BASE UNIT'} required>
          {frozen || !w ? (
            <Input value={f.base_uom} disabled />
          ) : (
            <Select
              value={f.base_uom}
              onChange={(v: string) => up({ base_uom: v })}
              options={meta.uoms.map(u => ({
                value: u.code,
                label: u.name ? `${u.code} · ${u.name}` : u.code,
                group: u.class,
              }))}
            />
          )}
        </Field>
      </div>
    </>
  )
}

const WEIGHTS = [
  ['net_weight_kg', 'NET WEIGHT KG'],
  ['gross_weight_kg', 'GROSS WEIGHT KG'],
  ['volume_m3', 'VOLUME M³'],
] as const
const USES = [
  ['is_purchasable', 'BOUGHT'],
  ['is_sellable', 'SOLD'],
  ['is_manufacturable', 'MADE IN-HOUSE'],
] as const

/** Weights, barcode, what it is used for, and its status */
export function ItemFacts({ f, row, w, up }: ItemForm) {
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
        {WEIGHTS.map(([k, label]) => (
          <Field key={k} label={label}>
            <Input value={s(f[k])} disabled={!w} inputMode="decimal" onChange={e => up({ [k]: e.target.value })} />
          </Field>
        ))}
      </div>
      <Field label="BARCODE">
        <Input value={s(f.barcode)} disabled={!w} onChange={e => up({ barcode: e.target.value })} />
      </Field>
      <div style={{ display: 'flex', gap: 18, margin: '4px 0 12px', flexWrap: 'wrap' }}>
        {USES.map(([k, l]) => (
          <label
            key={k}
            style={{ ...lab, display: 'flex', gap: 6, alignItems: 'center', cursor: w ? 'pointer' : 'default' }}
          >
            <input type="checkbox" checked={!!f[k]} disabled={!w} onChange={e => up({ [k]: e.target.checked })} />
            {l}
          </label>
        ))}
      </div>
      <Field label="STATUS">
        {!w ? (
          <Input value={s(f.status)} disabled />
        ) : (
          <Select
            value={f.status}
            onChange={(v: string) => up({ status: v })}
            options={(!row ? ['ACTIVE', 'DRAFT'] : NEXT_STATUS[row.status] || [row.status]).map(k => ({
              value: k,
              label: k.replace('_', ' '),
            }))}
          />
        )}
      </Field>
    </>
  )
}
