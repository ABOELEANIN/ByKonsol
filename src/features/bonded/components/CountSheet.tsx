import { qty } from '@/features/industrial/parts'
import { Btn, C, Input, Select, Td } from '@/shared/ui/kit'
import { Hint, num, Table, Typed, Value } from '@/shared/ui/register'
import type { Bonded } from '../hooks/useBonded'
import { gapOf, newExtra, type CountLine, type Extra, type Home, type Sheet, type Typed as Entry } from '../lib/bonded'
import { FormWindow } from './parts'

type BoxProps = { value: string; label: string; set: (value: string) => void }
const Found = ({ value, label, set }: BoxProps) => (
  <Input type="number" min={0} step="any" aria-label={label} value={value} onChange={e => set(e.target.value)} />
)
const Words = ({ value, label, set, max }: BoxProps & { max: number }) => (
  <Input aria-label={label} placeholder={label} value={value} maxLength={max} onChange={e => set(e.target.value)} />
)

function Line({ n, t, set }: { n: CountLine; t: Entry; set: (part: Partial<Entry>) => void }) {
  const gap = gapOf(n.book, t.found)
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Typed>{n.description}</Typed>
        <div style={{ color: C.faint }}>
          <Value>{[n.shipment, n.item_code].filter(Boolean).join(' · ')}</Value>
        </div>
      </Td>
      <Td style={num}>
        <Value>{`${qty(n.book ?? 0)} ${n.uom}`}</Value>
      </Td>
      <Td>
        <Found label={`Found of ${n.description}`} value={t.found} set={found => set({ found })} />
      </Td>
      <Td>{!!gap && <Words label="Reason" max={1000} value={t.reason} set={reason => set({ reason })} />}</Td>
    </tr>
  )
}

/** Goods that lie there although no customs file names them */
function ExtraLine({ x, h, set, drop }: { x: Extra; h: Home; set: (part: Partial<Extra>) => void; drop: () => void }) {
  return (
    <tr>
      <Td>
        <Words label="Description" max={300} value={x.description} set={description => set({ description })} />
      </Td>
      <Td>
        <Select
          aria-label="Unit"
          value={x.uom}
          onChange={uom => set({ uom })}
          placeholder="Unit"
          options={h.units.map(value => ({ value, label: value }))}
        />
      </Td>
      <Td>
        <Found label="Found" value={x.found} set={found => set({ found })} />
      </Td>
      <Td>
        <div style={{ display: 'flex', gap: 6 }}>
          <Words label="Reason" max={1000} value={x.reason} set={reason => set({ reason })} />
          <Btn small variant="ghost" onClick={drop}>
            REMOVE
          </Btn>
        </div>
      </Td>
    </tr>
  )
}

function Lines({ m, h, s }: { m: Bonded; h: Home; s: Sheet }) {
  const put = (id: number, part: Partial<Entry>) =>
    m.sheet.change(x => ({ ...x, typed: { ...x.typed, [id]: { ...(x.typed[id] ?? newExtra), ...part } } }))
  const more = (to: (list: Extra[]) => Extra[]) => m.sheet.change(x => ({ ...x, extra: to(x.extra) }))
  return (
    <>
      <Table heads={['GOODS', 'IN THE BOOKS', 'FOUND', 'REASON']}>
        {s.count.lines
          .filter(n => n.lot_id)
          .map(n => (
            <Line key={n.id} n={n} t={s.typed[n.id] ?? newExtra} set={part => put(n.id, part)} />
          ))}
        {s.extra.map((x, i) => (
          <ExtraLine
            key={i}
            {...{ x, h }}
            set={part => more(list => list.map((e, at) => (at === i ? { ...e, ...part } : e)))}
            drop={() => more(list => list.filter((_, at) => at !== i))}
          />
        ))}
      </Table>
      <div style={{ marginTop: 10 }}>
        <Btn small variant="ghost" onClick={() => more(list => [...list, newExtra])}>
          + GOODS THAT ARE NOT IN THE BOOKS
        </Btn>
      </div>
    </>
  )
}

/** The sheet of an open count. SAVE keeps it open; CLOSE THE COUNT compares it with the books for good. */
export function CountSheet({ m, h }: { m: Bonded; h: Home }) {
  const s = m.sheet.row
  if (!s) return null
  return (
    <FormWindow
      title="WHAT WAS FOUND"
      busy={m.busy}
      close={m.sheet.close}
      save={() => m.saveSheet(s, 'SAVE')}
      extra={
        <Btn disabled={m.busy} onClick={() => m.saveSheet(s, 'CLOSE')}>
          CLOSE THE COUNT
        </Btn>
      }
    >
      <Hint>Enter a quantity for every line, also 0. Where it differs from the books, enter why.</Hint>
      <Lines {...{ m, h, s }} />
    </FormWindow>
  )
}
