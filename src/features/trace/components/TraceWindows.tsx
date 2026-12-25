import { ReportFiles } from '@/features/documents/print'
import { Named } from '@/features/industrial/parts'
import { Money } from '@/features/obligations/parts'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, num, RecordWindow, Table, Value, Word } from '@/shared/ui/register'
import type { Trace } from '../hooks/useTrace'
import { byRegime, exportReport, lotReport, regimeName, REPORT_TITLE, stepName } from '../lib/trace'
import type { ExportTrace, LotTrace, Material, Step } from '../lib/trace'
import { Amount } from './Lists'

function Materials({ m, list }: { m: Trace; list: Material[] }) {
  return (
    <Card title="MADE OF">
      <Table heads={['MATERIAL', 'LOT', 'CUSTOMS REGIME', 'DECLARATION', 'QUANTITY', '']}>
        {list.map(x => (
          <tr key={`${x.item_code}\n${x.lot_no}`}>
            <Named code={x.item_code} below={x.name} />
            <Td style={nowrap}>
              <Value>{x.lot_no}</Value>
            </Td>
            <Td>
              <Word>{regimeName(x.regime)}</Word>
            </Td>
            <Td style={nowrap}>
              <Value>{x.declaration_no ?? '—'}</Value>
            </Td>
            <Amount n={x.qty} unit={x.uom} />
            <Td>
              <Btn small variant="ghost" disabled={m.busy} onClick={() => void m.showLot(x.item_code, x.lot_no)}>
                SHOW
              </Btn>
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

/** Which part of an export can lead to a drawback and which one discharges a temporary admission */
function Regimes({ list }: { list: Material[] }) {
  return (
    <Card title="WHAT THE REGIMES ALLOW">
      <Table heads={['CUSTOMS REGIME', 'LOTS', 'QUANTITY', 'AT MOST FOR DRAWBACK', 'AT MOST FOR DISCHARGE']}>
        {byRegime(list).map(r => (
          <tr key={r.regime}>
            <Td style={{ color: C.text }}>
              <Word>{regimeName(r.regime)}</Word>
            </Td>
            <Td style={num}>
              <Value>{r.lots}</Value>
            </Td>
            <Amount n={r.qty} />
            <Amount n={r.drawback} />
            <Amount n={r.discharge} />
          </tr>
        ))}
      </Table>
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          The quantity is a limit, not an approval: papers, last days and duty really paid are checked in the claim or
          the discharge. Goods imported for home use get no drawback when they are exported.
        </Hint>
      </div>
    </Card>
  )
}

function Steps({ steps }: { steps: Step[] }) {
  if (!steps.length) return <Empty>No steps recorded yet.</Empty>
  return (
    <Table heads={['DAY', 'STEP', 'REFERENCE', 'QUANTITY', 'BY']}>
      {steps.map((s, i) => (
        <tr key={i}>
          <Td style={nowrap}>
            <Value>{s.day ?? '—'}</Value>
          </Td>
          <Td style={{ color: C.text }}>
            <Word>{stepName(s.kind)}</Word>
          </Td>
          <Named code={s.reference ?? '—'} below={s.detail} />
          <Amount n={s.qty} unit={s.uom} />
          <Td>
            <Value>{s.by ?? ''}</Value>
          </Td>
        </tr>
      ))}
    </Table>
  )
}

const PLACES = [
  ...(['raw_qty', 'wip_qty', 'made_qty', 'sold_qty', 'exported_qty', 'scrapped_qty', 'other_qty'] as const),
]
function Places({ places, unit }: { places: LotTrace['places']; unit: string | null }) {
  if (!places) return null
  return (
    <Card title="WHERE IT IS NOW">
      <Table heads={['IN STOCK', 'IN WORK', 'IN FINISHED GOODS', 'SOLD', 'EXPORTED', 'LOST', 'OTHER']}>
        <tr>
          {PLACES.map(k => (
            <Amount key={k} n={places[k]} unit={unit} />
          ))}
        </tr>
      </Table>
    </Card>
  )
}

export function LotWindow({ m, t }: { m: Trace; t: LotTrace }) {
  const { lot, cost } = t
  return (
    <RecordWindow kicker="MATERIAL TRACE" title={`${lot.item_code} · ${lot.lot_no}`} busy={m.busy} close={m.close}>
      <ReportFiles title={REPORT_TITLE} parts={lotReport(t)} file={`trace-${lot.lot_no}`} flash={m.flash} />
      <Table heads={['CUSTOMS REGIME', 'RECEIVED', 'IN CUSTODY', ...(cost ? ['LANDED COST', 'PER UNIT'] : [])]}>
        <tr>
          <Td style={{ color: C.text }}>
            <Word>{regimeName(lot.regime)}</Word>
          </Td>
          <Amount n={lot.qty} unit={lot.uom} />
          <Amount n={lot.left_qty} unit={lot.uom} />
          {cost && (
            <>
              <Money n={cost.total} />
              <Money n={cost.per_unit} />
            </>
          )}
        </tr>
      </Table>
      <Places places={t.places} unit={lot.uom} />
      <Card title="STEPS">
        <Steps steps={t.steps} />
      </Card>
      {t.materials.length > 0 && <Materials m={m} list={t.materials} />}
    </RecordWindow>
  )
}

export function ExportWindow({ m, x }: { m: Trace; x: ExportTrace }) {
  const name = x.declaration_no ?? x.lot_no ?? ''
  return (
    <RecordWindow kicker="MATERIAL TRACE" title={`${x.item_code} · ${name}`} busy={m.busy} close={m.close}>
      <ReportFiles title={REPORT_TITLE} parts={exportReport(x)} file={`trace-${name}`} flash={m.flash} />
      <Table heads={['DAY', 'QUANTITY', 'RECIPE']}>
        <tr>
          <Td style={nowrap}>
            <Value>{x.as_of}</Value>
          </Td>
          <Amount n={x.qty} unit={x.uom} />
          <Td>
            <Value>{x.recipe ?? '—'}</Value>
          </Td>
        </tr>
      </Table>
      <Regimes list={x.materials} />
      <Materials m={m} list={x.materials} />
    </RecordWindow>
  )
}
