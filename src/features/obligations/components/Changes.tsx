import { Fields } from '@/features/customs/fields'
import { labelIn } from '@/features/industrial/parts'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useObligations'
import { changeFields, newChange, reversalFields, reversalOf } from '../lib/forms'
import { CHANGES, CHARGES, REVERSAL, type Change } from '../lib/obligations'
import { money } from '../lib/steps'
import { FormWindow, Status } from './parts'

function Decide({ m, c }: { m: Loaded; c: Change }) {
  if (c.status === 'DRAFT')
    return (
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <Btn small disabled={m.busy} onClick={() => void m.changeStep({ id: c.id, action: 'APPROVE' })}>
          APPROVE
        </Btn>
        <ReasonButton busy={m.busy} label="REFUSE" run={note => m.changeStep({ id: c.id, action: 'REFUSE', note })} />
      </div>
    )
  if (c.status !== 'APPROVED' || c.kind === 'REVERSAL' || c.reversed) return null
  return (
    <Btn small variant="ghost" onClick={() => m.change.open(reversalOf(c))}>
      REVERSE
    </Btn>
  )
}

function Row({ m, c }: { m: Loaded; c: Change }) {
  return (
    <tr style={{ opacity: c.reversed || c.status === 'REFUSED' ? 0.6 : 1 }}>
      <Td style={nowrap}>
        <Value>{c.happened_on}</Value>
      </Td>
      <Td style={{ ...nowrap, color: C.text }}>
        <Value>
          {c.declaration_no ?? '—'} / {c.line_no}
        </Value>
      </Td>
      <Td>
        <Word>{labelIn(CHARGES, c.component)}</Word>
      </Td>
      <Td>
        <Word>{labelIn([...CHANGES, REVERSAL], c.kind)}</Word>
        {c.until_day && (
          <div>
            <Value>→ {c.until_day}</Value>
          </div>
        )}
      </Td>
      <Td style={{ ...nowrap, textAlign: 'end' }}>
        <Value>
          {money(c.amount)} {c.currency}
        </Value>
      </Td>
      <Td>
        <Typed>{[c.reference, c.rule, c.note].filter(Boolean).join(' · ')}</Typed>
      </Td>
      <Td>
        <Status of={c.status} />
        {c.decided_why && (
          <div>
            <Typed>{c.decided_why}</Typed>
          </div>
        )}
      </Td>
      <Td>
        <Value>{[c.by, c.decider].filter(Boolean).join(' → ')}</Value>
      </Td>
      <Td>
        <Decide m={m} c={c} />
      </Td>
    </tr>
  )
}

/** The ledger: every change of what is owed. Nothing in it is overwritten; a mistake is reversed. */
export function Changes({ m }: { m: Loaded }) {
  return (
    <Card
      title="CHANGES OF WHAT IS OWED"
      right={
        <Btn small onClick={() => m.change.open(newChange(''))}>
          + WRITE DOWN
        </Btn>
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          A change counts once a second person has approved it. It is never overwritten: a mistake is reversed, and both
          stay in the list.
        </Hint>
      </div>
      {!m.home.moves.length ? (
        <Empty>No changes yet.</Empty>
      ) : (
        <Table
          list="obligation-changes"
          heads={['DAY', 'DECLARATION', 'CHARGE', 'WHAT CHANGES', 'AMOUNT', 'REFERENCE', 'STATUS', 'BY', '']}
        >
          {m.home.moves.map(c => (
            <Row key={c.id} m={m} c={c} />
          ))}
        </Table>
      )}
    </Card>
  )
}

export function ChangeForm({ m }: { m: Loaded }) {
  const f = m.change.row
  if (!f) return null
  const back = !!f.reverses_id
  return (
    <FormWindow
      title={back ? 'REVERSE A CHANGE' : 'CHANGE OF WHAT IS OWED'}
      busy={m.busy}
      close={m.change.close}
      save={() => m.saveChange(f)}
    >
      <Fields
        specs={back ? reversalFields : changeFields(m.home.lines)}
        values={f}
        set={part => m.change.change(x => ({ ...x, ...part }))}
      />
    </FormWindow>
  )
}
