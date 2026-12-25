import { useState } from 'react'
import { todayIso } from '@/shared/lib/format'
import { Badge, Btn, C, Empty, Select, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, num, Table, Value, Word } from '@/shared/ui/register'
import type { Home, Ica } from '../hooks/useIca'
import { labelIn, LAYERS, newFigures, qty, type Figures, type Layer } from '../lib/ica'
import { Named } from './parts'

const COLOR: Record<Figures['status'], string> = {
  DRAFT: C.amber,
  APPROVED: C.green,
  SENT: C.blue,
  ANSWERED: C.sec,
  REFUSED: C.red,
  REPLACED: C.faint,
  WITHDRAWN: C.faint,
}
export const StatusBadge = ({ f }: { f: Pick<Figures, 'status'> }) => <Badge color={COLOR[f.status]}>{f.status}</Badge>
const LAYER_KEYS: Layer[] = ['STANDARD', 'SUBMITTED', 'ACCEPTED']
const BUTTONS: Record<Layer, string> = {
  STANDARD: '+ NEW STANDARD',
  SUBMITTED: '+ NEW SUBMISSION',
  ACCEPTED: '+ ACCEPTED FIGURES',
}

function Row({ f, open }: { f: Figures; open: () => void }) {
  return (
    <tr>
      <Td style={{ ...nowrap, color: C.text }}>
        <Value>
          {f.norm_no} · v{f.version}
        </Value>
      </Td>
      <Td>
        <Word>{labelIn(LAYERS, f.layer)}</Word>
      </Td>
      <Named code={f.item_code} below={f.description} />
      <Td>{f.site_code ? <Value>{f.site_code}</Value> : <Word>All factories</Word>}</Td>
      <Td>
        <StatusBadge f={f} />
      </Td>
      <Td>
        {f.lines.map(l => (
          <div key={l.line_no} style={nowrap}>
            <Value>
              {l.item_code}: {qty(l.gross_qty)} {l.uom}
            </Value>
          </div>
        ))}
      </Td>
      <Td style={num}>
        <Value>{qty(f.basis_qty)}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>
          {f.valid_from || f.submitted_on || '…'} – {f.valid_to || '…'}
        </Value>
      </Td>
      <Td>
        <Btn small variant="ghost" onClick={open}>
          SHOW
        </Btn>
      </Td>
    </tr>
  )
}

/** Standard, submission and answer of every product. A change of approved figures is a new version. */
export function FiguresList({ m, home }: { m: Ica; home: Home }) {
  const [layer, setLayer] = useState('')
  const rows = home.norms.filter(f => !layer || f.layer === layer)
  return (
    <Card
      title="CONSUMPTION FIGURES"
      right={
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <Select aria-label="Layer" value={layer} onChange={setLayer} placeholder="All layers" options={LAYERS} />
          {LAYER_KEYS.map(l => (
            <Btn
              key={l}
              small
              variant={l === 'STANDARD' ? undefined : 'ghost'}
              onClick={() => m.edit.open(newFigures(l, todayIso()))}
            >
              {BUTTONS[l]}
            </Btn>
          ))}
        </div>
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          An answer of the authority never changes your own standard. Accepted figures need the document of the
          authority before they count.
        </Hint>
      </div>
      {rows.length === 0 ? (
        <Empty>No consumption figures yet.</Empty>
      ) : (
        <Table
          list="consumption-figures"
          heads={['NUMBER', 'LAYER', 'PRODUCT', 'FACTORY', 'STATUS', 'GROSS MATERIAL', 'FOR UNITS', 'VALID', '']}
        >
          {rows.map(f => (
            <Row key={f.id} f={f} open={() => m.showFigures(f.id)} />
          ))}
        </Table>
      )}
    </Card>
  )
}
