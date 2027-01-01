import { PickGoods } from '@/features/customs/goods'
import { Btn, C, Field, Input, Select } from '@/shared/ui/kit'
import { grid, Hint } from '@/shared/ui/register'
import type { QizPage } from '../hooks/useQiz'
import { CONTENTS, withExport, type EntryForm, type Home } from '../lib/qiz'
import { FormWindow } from './parts'

type Texts = Exclude<keyof EntryForm, 'kind' | 'period_id' | 'id'>
type Boxes = { f: EntryForm; set: (part: Partial<EntryForm>) => void }

function Text({
  f,
  set,
  of,
  label,
  max = 200,
  required,
}: Boxes & { of: Texts; label: string; max?: number; required?: boolean }) {
  return (
    <Field label={label} required={required}>
      <Input value={f[of]} maxLength={max} onChange={e => set({ [of]: e.target.value })} />
    </Field>
  )
}

/** What an export needs beside its value: who bought it, how it was sold and that it went there directly */
function ExportPart({ f, set, home, factory }: Boxes & { home: Home; factory: string }) {
  return (
    <>
      <Field label="EXPORT DECLARATION">
        <Select
          value={f.declaration_line_id}
          onChange={id =>
            set(
              withExport(
                f,
                home.exports.find(x => x.id === id),
              ),
            )
          }
          options={[
            { value: '', label: 'None' },
            ...(f.declaration_line_id && !home.exports.some(x => x.id === f.declaration_line_id)
              ? [{ value: f.declaration_line_id, label: f.document_ref }]
              : []),
            ...home.exports.map(x => ({
              value: x.id,
              label: `${x.declaration_no ?? '—'} · ${x.item_code ?? '—'} · ${x.amount} ${x.currency ?? ''}`,
            })),
          ]}
        />
      </Field>
      <Field label="PRODUCT">
        <PickGoods value={f.item_code} set={item_code => set({ item_code })} />
      </Field>
      <Field label="MADE AT">
        <Select
          value={f.address_id}
          onChange={address_id => set({ address_id })}
          placeholder="Choose an approved address"
          options={home.addresses.filter(a => a.facility_id === factory).map(a => ({ value: a.id, label: a.address }))}
        />
      </Field>
      <Text f={f} set={set} of="maker_ref" label="DECLARATION OF THE MANUFACTURER" />
      <Field label="DAY OF THIS DECLARATION">
        <Input type="date" value={f.maker_on} onChange={e => set({ maker_on: e.target.value })} />
      </Field>
      <Text f={f} set={set} of="partner" label="BUYER" required />
      <Text f={f} set={set} of="importer" label="IMPORTER" />
      <Text f={f} set={set} of="consignee" label="CONSIGNEE" />
      <Text f={f} set={set} of="broker" label="CUSTOMS BROKER" />
      <Text f={f} set={set} of="intermediary" label="COMPANY IN BETWEEN" />
      <Text f={f} set={set} of="sale_ref" label="EVIDENCE OF THE SALE" />
      <Text f={f} set={set} of="transport_ref" label="TRANSPORT DOCUMENT" />
    </>
  )
}

/** An export of the period, or content that was bought or worked in */
export function EntryWindow({ m, home }: { m: QizPage; home: Home }) {
  const { row: f, change, close } = m.entry
  const p = m.at
  if (!f || !p) return null
  const set = (part: Partial<EntryForm>) => change(x => ({ ...x, ...part }))
  const sold = f.kind === 'EXPORT'
  return (
    <FormWindow
      title={sold ? 'EXPORT' : 'CONTENT'}
      busy={m.busy}
      close={close}
      save={() => m.saveEntry(f)}
      extra={
        f.id && (
          <Btn variant="ghost" color={C.red} disabled={m.busy} onClick={() => m.removeEntry(f.id)}>
            REMOVE
          </Btn>
        )
      }
    >
      <div style={grid}>
        {sold ? (
          <ExportPart f={f} set={set} home={home} factory={p.facility_id} />
        ) : (
          <>
            <Field label="WHICH CONTENT" required>
              <Select
                value={f.content}
                placeholder="Choose"
                onChange={content => set({ content })}
                options={CONTENTS}
              />
            </Field>
            <Text f={f} set={set} of="partner" label="SUPPLIER" required />
          </>
        )}
        <Text f={f} set={set} of="document_ref" label="INVOICE" required />
        <Field label="DAY" required>
          <Input
            type="date"
            min={p.first_day}
            max={p.last_day}
            value={f.day}
            onChange={e => set({ day: e.target.value })}
          />
        </Field>
        <Field label="AMOUNT" required>
          <Input type="number" step="any" value={f.amount} onChange={e => set({ amount: e.target.value })} />
        </Field>
        <Field label="CURRENCY" required>
          <Input value={f.currency} maxLength={3} onChange={e => set({ currency: e.target.value.toUpperCase() })} />
        </Field>
        {f.currency !== p.currency && (
          <Field label="EXCHANGE RATE" required>
            <Input type="number" step="any" value={f.fx_rate} onChange={e => set({ fx_rate: e.target.value })} />
          </Field>
        )}
        <Text f={f} set={set} of="description" label="DESCRIPTION" max={500} />
        <Text f={f} set={set} of="evidence_ref" label="EVIDENCE" />
        <Field label="EVIDENCE VALID UNTIL">
          <Input type="date" value={f.evidence_until} onChange={e => set({ evidence_until: e.target.value })} />
        </Field>
      </div>
      {sold ? (
        <label style={{ display: 'flex', gap: 8, color: C.sec, fontSize: 13, marginTop: 10 }}>
          <input
            type="checkbox"
            checked={f.direct_shipment === 'true'}
            onChange={e => set({ direct_shipment: e.target.checked ? 'true' : '' })}
          />
          <span>The goods went to the United States directly</span>
        </label>
      ) : (
        <Hint>
          Without evidence, or when the evidence ended before the day of the invoice, the content does not count.
        </Hint>
      )}
    </FormWindow>
  )
}
