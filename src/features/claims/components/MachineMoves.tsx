import { Fields } from '@/features/customs/fields'
import { C, Td } from '@/shared/ui/kit'
import { Hint, nowrap, num, Table, Value, Word } from '@/shared/ui/register'
import type { Machines } from '../hooks/useMachines'
import { moveFields, moveOf, type Machine, type MachineBalance } from '../lib/machines'
import { FormWindow } from './parts'

/** Every place, count and loss of a piece. What is written down stays; a later line corrects an earlier one. */
export function Moves({ x }: { x: Machine }) {
  if (!x.moves.length) return <Hint>Nobody has written down yet where this machine is.</Hint>
  return (
    <Table heads={['DAY', 'WHAT HAPPENED', 'PLACE', 'PAPER', 'NOTE', 'BY']}>
      {x.moves.map(v => (
        <tr key={v.id}>
          <Td style={nowrap}>
            <Value>{v.happened_on}</Value>
          </Td>
          <Td style={{ color: v.kind === 'MISSING' ? C.red : C.text }}>
            <Word>{moveOf(v.kind)}</Word>
          </Td>
          {[v.place, v.paper_no, v.note, v.by].map((text, i) => (
            <Td key={i}>
              <Value>{text ?? ''}</Value>
            </Td>
          ))}
        </tr>
      ))}
    </Table>
  )
}

export function MoveWindow({ m }: { m: Machines }) {
  const { row: f, change, close } = m.move
  if (!f) return null
  const x = m.home?.machines.find(y => y.id === f.machine_id)
  return (
    <FormWindow title="WHERE IT IS" busy={m.busy} close={close} save={() => m.saveMove(f)}>
      <Fields specs={moveFields(!!x?.missing)} values={f} set={part => change(v => ({ ...v, ...part }))} />
      <Hint>A missing machine cannot leave, and its duty stays owed, until it is found or released with its duty.</Hint>
    </FormWindow>
  )
}

const WAYS = ['declared', 'listed', 'here', 'missing', 're_exported', 'released', 'disposed'] as const

/** Each import line adds up: what was declared is here, missing, or has left in one of three ways */
export function Balance({ list }: { list: MachineBalance[] }) {
  if (!list.length) return null
  return (
    <Table
      list="machinery-balance"
      heads={[
        ...['IMPORT', 'DECLARED', 'IN THE LIST', 'HERE', 'MISSING'],
        ...['EXPORTED AGAIN', 'RELEASED FOR GOOD', 'DISPOSED OF'],
      ]}
    >
      {list.map(b => (
        <tr key={`${b.declaration_no} ${b.line_no}`}>
          <Td style={nowrap}>
            <Value>{`${b.declaration_no ?? '—'} / ${b.line_no}`}</Value>
          </Td>
          {WAYS.map(k => (
            <Td key={k} style={{ ...num, color: k === 'missing' && b.missing > 0 ? C.red : undefined }}>
              <Value>{`${b[k]} ${b.uom ?? ''}`}</Value>
            </Td>
          ))}
        </tr>
      ))}
    </Table>
  )
}
