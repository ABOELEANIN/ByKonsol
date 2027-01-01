import { Fields, type Values } from '@/features/customs/fields'
import { Input, Td } from '@/shared/ui/kit'
import { Hint, nowrap, num, Table, Value } from '@/shared/ui/register'
import type { Settlement as M } from '../hooks/useSettlement'
import { isLess, RELEASE_FIELDS, SUBMIT_FIELDS, type Application, type ApplicationLine } from '../lib/settlement'
import { FormWindow } from './parts'

type Props = { v: Values; set: (part: Values) => void }

function ReleasedRow({ l, v, set }: Props & { l: ApplicationLine }) {
  const [q, r] = [`q${l.id}`, `r${l.id}`]
  return (
    <tr>
      <Td style={nowrap}>
        <Value>{l.export_no}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{`${l.import_no ?? '—'} / ${l.line_no}`}</Value>
      </Td>
      <Td>
        <Value>{`${l.item_code} · ${l.lot_no}`}</Value>
      </Td>
      <Td style={num}>
        <Value>{l.qty}</Value>
      </Td>
      <Td>
        <Input
          aria-label="Released by customs"
          type="number"
          step="any"
          min={0}
          max={l.qty}
          value={v[q] ?? ''}
          onChange={e => set({ [q]: e.target.value })}
        />
      </Td>
      <Td>
        {isLess(l, v) && (
          <Input
            aria-label="Why customs released less"
            value={v[r] ?? ''}
            maxLength={2000}
            onChange={e => set({ [r]: e.target.value })}
          />
        )}
      </Td>
    </tr>
  )
}

/** What customs released of each line; less than asked needs its reason */
const Released = ({ a, v, set }: Props & { a: Application }) => (
  <div style={{ marginTop: 14 }}>
    <Hint>Change a quantity only when customs released less than you asked, and enter why.</Hint>
    <Table heads={['EXPORT', 'IMPORT LINE', 'MATERIAL', 'SUBMITTED', 'RELEASED BY CUSTOMS', 'REASON']}>
      {a.lines.map(l => (
        <ReleasedRow key={l.id} {...{ l, v, set }} />
      ))}
    </Table>
  </div>
)

/** The application went to customs, or customs released it */
export function StepWindow({ m }: { m: M }) {
  const row = m.step.row
  if (!row) return null
  const { a, v } = row
  const sends = v.action === 'SUBMIT'
  const set = (part: Values) => m.step.change(x => ({ ...x, v: { ...x.v, ...part } }))
  return (
    <FormWindow
      title={sends ? 'SENT TO CUSTOMS' : 'CUSTOMS RELEASED IT'}
      busy={m.busy}
      close={m.step.close}
      save={() => m.saveStep(row)}
    >
      {!sends && !a.papers.some(p => !p.removed_why) && <Hint>Add the paper of customs to the application first.</Hint>}
      <Fields specs={sends ? SUBMIT_FIELDS : RELEASE_FIELDS} values={v} set={set} />
      {!sends && <Released {...{ a, v, set }} />}
    </FormWindow>
  )
}
