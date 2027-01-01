import { Badge, Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, grid, Hint, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import { useExtensions, type Extensions as M } from '../hooks/useExtensions'
import { labelIn } from '../lib/claims'
import { KINDS, lotIn, newExtension, paperOf, type Extension, type ExtensionsHome } from '../lib/extensions'
import { lotKey } from '../lib/returns'
import { FormWindow } from './parts'

function Row({ e, m }: { e: Extension; m: M }) {
  return (
    <tr style={{ opacity: e.undone ? 0.6 : 1 }}>
      <Td style={{ color: C.text }}>
        <Value>
          {e.item_code} · {e.lot_no}
        </Value>
      </Td>
      <Td>
        <Word>{labelIn(KINDS, e.kind)}</Word>
      </Td>
      <Td style={num}>
        <Value>{e.months}</Value>
      </Td>
      <Td>
        <Word>{paperOf(e.kind)}</Word>
        <div>
          <Value>
            {e.reference} · {e.approved_on}
          </Value>
        </div>
      </Td>
      <Td>
        {e.undone ? (
          <>
            <Badge color={C.faint}>Taken back</Badge> <Typed>{e.why}</Typed>
          </>
        ) : (
          <ReasonButton busy={m.busy} label="TAKE BACK" run={note => m.undo(e.id, note)} />
        )}
      </Td>
    </tr>
  )
}

function ExtensionWindow({ m, h }: { m: M; h: ExtensionsHome }) {
  const { row: f, change, close } = m.form
  if (!f) return null
  const lot = lotIn(h, f.lot)
  const set = (part: Partial<typeof f>) => change(x => ({ ...x, ...part }))
  return (
    <FormWindow title="EXTRA MONTHS" busy={m.busy} close={close} save={() => m.save(f, h)}>
      <div style={grid}>
        <Field label="LOT" required>
          <Select
            value={f.lot}
            onChange={key => set({ lot: key })}
            placeholder="Choose"
            options={h.lots
              .filter(l => l.left > 0)
              .map(l => ({ value: lotKey(l), label: `${l.item_code} · ${l.lot_no} · ${l.last_day}` }))}
          />
        </Field>
        <Field label="MONTHS" required>
          <Input
            type="number"
            min={1}
            step={1}
            max={lot?.left}
            value={f.months}
            onChange={e => set({ months: e.target.value })}
          />
          {lot && <Hint>{`The law allows ${lot.left} more months`}</Hint>}
        </Field>
        <Field label={paperOf(lot?.kind)} required>
          <Input value={f.reference} maxLength={200} onChange={e => set({ reference: e.target.value })} />
        </Field>
        <Field label="DAY OF THE PAPER" required>
          <Input type="date" value={f.approved_on} onChange={e => set({ approved_on: e.target.value })} />
        </Field>
      </div>
    </FormWindow>
  )
}

/** Extra months for a lot: the last day moves only with the paper that allows it */
export function Extensions(p: { flash: (msg: string, ok?: boolean) => void; after: () => void }) {
  const m = useExtensions(p.flash, p.after)
  const h = m.home
  if (!h) return <Waiting why={m.why} again={m.load} />
  return (
    <Card
      title="EXTRA MONTHS"
      right={
        <Btn small disabled={!h.lots.some(l => l.left > 0)} onClick={() => m.form.open(newExtension)}>
          + EXTRA MONTHS
        </Btn>
      }
    >
      <NoAnswer why={m.why} again={m.load} />
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          The last day of a lot moves only with its paper: for drawback a decree of the Minister of Finance, for
          temporary admission the approval of customs.
        </Hint>
      </div>
      {h.extensions.length === 0 ? (
        <Empty>No extra months yet.</Empty>
      ) : (
        <Table list="extensions" heads={['GOODS', 'REGIME', 'MONTHS', 'PAPER', '']}>
          {h.extensions.map(e => (
            <Row key={e.id} e={e} m={m} />
          ))}
        </Table>
      )}
      <ExtensionWindow m={m} h={h} />
    </Card>
  )
}
