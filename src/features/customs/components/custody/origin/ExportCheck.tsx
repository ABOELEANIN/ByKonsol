'use client'
import type { useOrigin } from '../../../hooks/useOrigin'
import type { CustodyM } from '../../../hooks/useCustody'
import { Badge, Btn, Field, Input, Select } from '@/shared/ui/kit'
import { type Row, dt, qty } from '../../../lib/custody'
import { Heading, contentTable, monoTd, note, rulesTable } from '../custody-tables'

function CheckResult({ res }: { res: Row }) {
  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
        <Badge color={res.qualifies ? '#22C55E' : '#EF4444'}>{res.qualifies ? 'QUALIFIES' : 'DOES NOT QUALIFY'}</Badge>
        <span style={monoTd}>
          {res.scheme_code} · {res.item_code}
          {res.hs_code ? ` · HS ${res.hs_code}` : ''} · {qty(res.qty)} {res.uom} · {dt(res.as_of)}
          {res.determination_id ? ` · SAVED AS #${res.determination_id}` : ''}
        </span>
      </div>
      {rulesTable(res.rules || [])}
      <Heading>ORIGIN SHARE</Heading>
      {contentTable(res.content || [])}
    </div>
  )
}

/** PER SAVED EXPORT: does it qualify for an agreement? */
export function ExportCheck({ m, o }: { m: CustodyM; o: ReturnType<typeof useOrigin> }) {
  const { homeV: home, canEdit } = m
  const { busy, agreements } = o
  const { form: oc, change, reference, setReference, res: ores, check: checkOrigin } = o.exported
  return (
    <div>
      {note(
        'Checks whether a saved export qualifies for a preferential agreement: the inputs come from the export consumption (lots taken from custody, with their origin), the local and member-country share is compared with each rule of the agreement. Input not in custody counts as non-originating.',
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 12 }}>
        <Field label="EXPORT" required>
          <Select
            value={String(oc.consumption_id)}
            onChange={(v: string) => change({ consumption_id: v })}
            options={[
              { value: '', label: '—' },
              ...(home.consumptions || [])
                .filter((c: Row) => c.kind !== 'REVERSAL' && !c.reversed)
                .map((c: Row) => ({
                  value: String(c.consumption_id),
                  label: `#${c.consumption_id} · ${c.output_item} · ${qty(c.qty)} ${c.uom} · ${dt(c.as_of)}`,
                })),
            ]}
          />
        </Field>
        <Field label="AGREEMENT" required>
          <Select
            value={oc.scheme_code}
            onChange={(v: string) => change({ scheme_code: v })}
            options={[{ value: '', label: '—' }, ...agreements]}
          />
        </Field>
        <Field label="EX-WORKS VALUE">
          <Input
            value={oc.ex_works}
            placeholder="Total, in organization currency"
            onChange={e => change({ ex_works: e.target.value })}
          />
        </Field>
        <Field label="REFERENCE">
          <Input
            value={reference}
            placeholder="Certificate or declaration no"
            onChange={e => setReference(e.target.value)}
          />
        </Field>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <Btn variant="ghost" disabled={busy} onClick={() => checkOrigin(false)}>
            {busy ? 'WORKING…' : 'CHECK'}
          </Btn>
          {canEdit && (
            <Btn disabled={busy || !ores || !!ores.determination_id} onClick={() => checkOrigin(true)}>
              SAVE RESULT
            </Btn>
          )}
        </div>
      </div>

      {ores && <CheckResult res={ores} />}
    </div>
  )
}
