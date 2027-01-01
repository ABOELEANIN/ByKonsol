import { useState } from 'react'
import { Fields, type Values } from '@/features/customs/fields'
import { ChoiceField, labelIn, Named, NumberField, Part, qty } from '@/features/industrial/parts'
import { todayIso } from '@/shared/lib/format'
import { Calculation } from '@/shared/ui/Calculation'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, grid, Hint, nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useIda'
import { takeFields } from '../lib/forms'
import { importLabel, onDeclaration, STAGES, TAKE_STEPS, type Need, type NeedLine, type Take } from '../lib/ida'
import { freeSteps } from '../lib/steps'
import { Amount, FormWindow, Status } from './parts'

type Row = { n: Need; l: NeedLine }

/** Every approved material with what is used, on its way and still free */
export function Approvals({ m }: { m: Loaded }) {
  const rows: Row[] = m.home.needs
    .filter(n => n.layer === 'APPROVED' && n.status === 'APPROVED')
    .flatMap(n => n.lines.map(l => ({ n, l })))
  return (
    <Card title="IMPORT APPROVALS IN USE">
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          {m.home.customs
            ? 'A quantity goes from the purchase over the shipment to the import declaration, and is used once customs has released it. It stands in one place at a time, so no approval is used twice.'
            : 'A quantity goes from the purchase over the shipment to the lot that came in with a GRN. It stands in one place at a time, so no approval is used twice.'}
        </Hint>
      </div>
      {!rows.length ? (
        <Empty>No approval holds yet.</Empty>
      ) : (
        <Table
          list="import-approvals"
          heads={['APPROVAL', 'MATERIAL', 'UNTIL', 'APPROVED', 'USED', 'ON ITS WAY', 'STILL FREE', '']}
        >
          {rows.map(({ n, l }) => (
            <tr key={l.id}>
              <Td style={{ ...nowrap, color: C.text }}>
                <Value>{[n.need_no, n.document_no].filter(Boolean).join(' · ')}</Value>
              </Td>
              <Named code={l.item_code} below={l.description} />
              <Td style={nowrap}>
                <Value>{n.last_day}</Value>
              </Td>
              <Amount n={l.qty} uom={l.uom} />
              <Amount n={l.used} uom={l.uom} />
              <Amount n={l.reserved} uom={l.uom} />
              <Td style={{ ...nowrap, textAlign: 'end', color: (l.free ?? 0) <= 0 ? C.red : C.text }}>
                <Value>
                  {qty(l.free)} {l.uom}
                </Value>
              </Td>
              <Td>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <Btn small onClick={() => m.take.open({ need: n, line: l, values: { day: todayIso() } })}>
                    RESERVE
                  </Btn>
                  <Btn small variant="ghost" onClick={() => m.show(`line ${l.id}`)}>
                    SHOW
                  </Btn>
                  <Calculation steps={freeSteps(l)} />
                </div>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

export function TakeForm({ m }: { m: Loaded }) {
  const f = m.take.row
  if (!f) return null
  const { line, need, values } = f
  return (
    <FormWindow
      title={`${need.need_no} · ${line.item_code}`}
      busy={m.busy}
      close={m.take.close}
      save={() => m.saveTake(line.id, values)}
    >
      <p style={{ color: C.sec, fontSize: 13 }}>
        <Word>Still free:</Word> <Value>{`${qty(line.free)} ${line.uom}`}</Value>
      </p>
      <Fields
        specs={takeFields(need.invoice_no)}
        values={values}
        set={part => m.take.change(x => ({ ...x, values: { ...x.values, ...part } }))}
      />
    </FormWindow>
  )
}

/** One step on: the whole quantity or a part of it. The rest stays where it was. */
function Next({ m, l, t }: { m: Loaded; l: NeedLine; t: Take }) {
  const [f, setF] = useState<Values>({ qty: String(t.qty), declaration_line_id: '' })
  const steps = TAKE_STEPS[t.stage]
  if (!steps.length) return null
  const imports = m.home.imports.filter(i => i.item_code === l.item_code)
  const { customs } = m.home
  const declares = steps.some(([action]) => action === 'DECLARE')
  return (
    <div style={{ ...grid, alignItems: 'end', marginTop: 8 }}>
      <NumberField label={`QUANTITY (${l.uom})`} value={f.qty} set={q => setF({ ...f, qty: q })} />
      {declares && (
        <ChoiceField
          label={customs ? 'LINE OF THE IMPORT DECLARATION' : 'LOT OF THE IMPORT'}
          value={f.declaration_line_id}
          set={id => setF({ ...f, declaration_line_id: id })}
          none={customs ? 'Choose the declaration' : 'Choose the lot'}
          options={imports.map(i => ({
            value: i.id,
            label: [importLabel(i), `${qty(i.qty)} ${i.uom ?? ''}`, ...(i.lot ? [] : [i.status])].join(' · '),
          }))}
        />
      )}
      <div style={{ display: 'flex', gap: 6 }}>
        {steps.map(([action, label]) => (
          <Btn
            key={action}
            small
            disabled={m.busy || (action === 'DECLARE' && !f.declaration_line_id)}
            onClick={() => void m.takeStep({ id: t.id, action, ...f })}
          >
            {action === 'DECLARE' ? onDeclaration(customs).action : label}
          </Btn>
        ))}
      </div>
    </div>
  )
}

function TakeCard({ m, l, t }: { m: Loaded; l: NeedLine; t: Take }) {
  const step = (action: string) => (note: string) => m.takeStep({ id: t.id, action, note })
  const declared = onDeclaration(m.home.customs || !!t.declaration_no)
  const moving = t.stage !== 'USED' && t.stage !== 'RELEASED'
  return (
    <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: 12, marginBottom: 10 }}>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', color: C.text }}>
        <Status of={t.stage} text={t.stage === 'DECLARED' ? declared.action : undefined} />
        <Value>
          {t.reference} · {qty(t.qty)} {l.uom}
          {t.declaration_no ? ` · ${t.declaration_no}` : ''}
        </Value>
        {moving && <ReasonButton busy={m.busy} label="RELEASE" run={step('RELEASE')} />}
        {t.stage !== 'RESERVED' && t.stage !== 'RELEASED' && (
          <ReasonButton busy={m.busy} label="ONE STEP BACK" run={step('BACK')} />
        )}
      </div>
      <Next key={t.stage + t.qty} m={m} l={l} t={t} />
      <Table heads={['DAY', 'STAGE', 'QUANTITY', 'REFERENCE', 'BY']}>
        {t.moves.map(x => (
          <tr key={x.id}>
            <Td style={nowrap}>
              <Value>{x.happened_on}</Value>
            </Td>
            <Td>
              <Word>{x.to_stage === 'DECLARED' ? declared.stage : labelIn(STAGES, x.to_stage)}</Word>
            </Td>
            <Amount n={x.qty} uom={l.uom} />
            <Td>
              <Typed>{[x.reference, x.note].filter(Boolean).join(' · ')}</Typed>
            </Td>
            <Td>
              <Value>{x.by || ''}</Value>
            </Td>
          </tr>
        ))}
      </Table>
    </div>
  )
}

export function TakesWindow({ m, l }: { m: Loaded; l: NeedLine }) {
  return (
    <FormWindow title={`USE OF THE APPROVAL · ${l.item_code}`} busy={m.busy} close={() => m.show('')}>
      <Part title="QUANTITIES TAKEN">
        {!l.takes?.length && <Empty>Nothing is taken from this approval yet.</Empty>}
        {l.takes?.map(t => (
          <TakeCard key={t.id} m={m} l={l} t={t} />
        ))}
      </Part>
    </FormWindow>
  )
}
