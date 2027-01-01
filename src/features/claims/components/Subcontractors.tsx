import { useState } from 'react'
import { Fields, PartySearch, type Values } from '@/features/customs/fields'
import { labelIn, qty } from '@/features/industrial/parts'
import { Btn, C, Empty, Field, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Settlement as M } from '../hooks/useSettlement'
import { CAME_AS, moveFields, newMove, type Move, type Outside, type SettlementHome } from '../lib/settlement'
import { FormWindow } from './parts'

const OutsideRow = ({ o, today }: { o: Outside; today: string }) => (
  <tr>
    <Td style={{ color: C.text }}>
      <Value>{`${o.item_code} · ${o.lot_no}`}</Value>
    </Td>
    <Td>
      <Value>{o.subcontractor}</Value>
    </Td>
    <Td style={num}>
      <Value>{`${qty(o.outside)} ${o.uom ?? ''}`}</Value>
    </Td>
    <Td style={{ ...nowrap, color: o.due_on && o.due_on < today ? C.red : undefined }}>
      <Value>{o.due_on ?? '—'}</Value>
    </Td>
  </tr>
)

function MoveRow({ x, m, may }: { x: Move; m: M; may: boolean }) {
  return (
    <tr style={{ opacity: x.undone_why ? 0.6 : 1 }}>
      <Td style={nowrap}>
        <Value>{x.moved_on}</Value>
      </Td>
      <Td>
        <Word>{x.kind === 'OUT' ? 'Went out' : 'Came back'}</Word>
        {x.came_as && (
          <div style={{ color: C.faint }}>
            <Word>{labelIn(CAME_AS, x.came_as)}</Word>
          </div>
        )}
      </Td>
      <Td>
        <Value>{`${x.item_code} · ${x.lot_no}`}</Value>
      </Td>
      <Td>
        <Value>{x.subcontractor}</Value>
      </Td>
      <Td style={num}>
        <Value>{qty(x.qty)}</Value>
      </Td>
      <Td>
        <Value>{x.paper_no}</Value> <Typed>{x.undone_why ?? x.note}</Typed>
      </Td>
      <Td>
        <Value>{x.by}</Value>
      </Td>
      <Td>
        {may && !x.undone_why && <ReasonButton busy={m.busy} label="TAKE BACK" run={why => m.undoMove(x.id, why)} />}
      </Td>
    </tr>
  )
}

function MoveWindow({ m, h }: { m: M; h: SettlementHome }) {
  const [name, setName] = useState('')
  const v = m.move.row
  if (!v) return null
  const out = v.kind === 'OUT'
  const set = (part: Values) => m.move.change(x => ({ ...x, ...part }))
  return (
    <FormWindow
      title={out ? 'GOODS GO TO A SUBCONTRACTOR' : 'GOODS COME BACK'}
      busy={m.busy}
      close={m.move.close}
      save={() => m.saveMove(v)}
    >
      {out && (
        <Field label="SUBCONTRACTOR" required>
          <PartySearch
            value={name}
            placeholder="Name"
            pick={(uid, picked) => {
              setName(picked)
              set({ subcontractor_uid: uid })
            }}
          />
        </Field>
      )}
      {!out && <Hint>Enter the quantity of the material, also when it comes back worked into goods.</Hint>}
      <Fields specs={moveFields(h, v.kind)} values={v} set={set} />
    </FormWindow>
  )
}

/** Material that is worked on outside stays in the customs balance */
export function Subcontractors({ m, h }: { m: M; h: SettlementHome }) {
  const open = (kind: Move['kind']) => m.move.open(newMove(kind))
  return (
    <Card
      title="GOODS WITH A SUBCONTRACTOR"
      right={
        h.may && (
          <div style={{ display: 'flex', gap: 8 }}>
            <Btn small disabled={!h.lots.length} onClick={() => open('OUT')}>
              GOODS GO OUT
            </Btn>
            <Btn small variant="ghost" disabled={!h.outside.length} onClick={() => open('BACK')}>
              GOODS COME BACK
            </Btn>
          </div>
        )
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Material that goes to a subcontractor stays in the customs balance. OPEN STEPS shows it before the day by
          which it has to be back.
        </Hint>
      </div>
      {h.outside.length > 0 && (
        <Table list="tad-outside" heads={['GOODS', 'SUBCONTRACTOR', 'QUANTITY', 'BACK BY']}>
          {h.outside.map(o => (
            <OutsideRow key={[o.item_code, o.lot_no, o.subcontractor_uid].join()} o={o} today={h.today} />
          ))}
        </Table>
      )}
      {h.moves.length ? (
        <Table list="tad-moves" heads={['DAY', 'MOVEMENT', 'GOODS', 'SUBCONTRACTOR', 'QUANTITY', 'PAPER', 'BY', '']}>
          {h.moves.map(x => (
            <MoveRow key={x.id} x={x} m={m} may={h.may} />
          ))}
        </Table>
      ) : (
        <Empty>No goods with a subcontractor yet.</Empty>
      )}
      <MoveWindow key={m.move.row ? 'open' : 'closed'} m={m} h={h} />
    </Card>
  )
}
