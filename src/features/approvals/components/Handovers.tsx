import { useState } from 'react'
import { todayIso } from '@/shared/lib/format'
import { Badge, Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, nowrap, RecordWindow, Table, Typed, Value } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useApprovals'
import { handoverForm, STATE, type Handover, type HandoverForm } from '../lib/approvals'

const TONE = { good: C.green, open: C.orange, gone: C.faint }

function Row({ m, h }: { m: Loaded; h: Handover }) {
  const state = STATE[h.state]
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Value>{h.from}</Value>
      </Td>
      <Td>
        <Value>{h.to}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{`${h.first_day} – ${h.last_day}`}</Value>
      </Td>
      <Td>
        <Typed>{h.note ?? '—'}</Typed>
      </Td>
      <Td>
        <Badge color={TONE[state.tone]}>{state.label}</Badge>
      </Td>
      <Td>
        {m.home.manager && state.tone !== 'gone' && (
          <Btn small variant="ghost" color={C.red} disabled={m.busy} onClick={() => void m.endHandover(h.id)}>
            END NOW
          </Btn>
        )}
      </Td>
    </tr>
  )
}

/** After how many days somebody is told that an approval waits */
function Reminders({ m }: { m: Loaded }) {
  const [remind, setRemind] = useState(String(m.home.setting.remind))
  const [late, setLate] = useState(String(m.home.setting.late))
  const same = remind === String(m.home.setting.remind) && late === String(m.home.setting.late)
  return (
    <Card title="WHAT WAITS TOO LONG">
      <div style={{ padding: 16 }}>
        <div style={{ ...grid, alignItems: 'end' }}>
          <Field label="REMIND THE MANAGERS AFTER DAYS">
            <Input type="number" min={1} max={60} value={remind} onChange={e => setRemind(e.target.value)} />
          </Field>
          <Field label="TELL THE LOGISTICS DIRECTOR AFTER DAYS">
            <Input type="number" min={2} max={90} value={late} onChange={e => setLate(e.target.value)} />
          </Field>
          <div>
            <Btn small disabled={m.busy || same} onClick={() => void m.saveSetting(remind, late)}>
              SAVE
            </Btn>
          </div>
        </div>
        <Hint>
          Checked once a day, each approval is told once. Without a Logistics Director the managers hear it again.
        </Hint>
      </div>
    </Card>
  )
}

export function Handovers({ m }: { m: Loaded }) {
  const { home } = m
  return (
    <>
      <Card
        title="WHO APPROVES DURING AN ABSENCE"
        right={
          home.manager && (
            <Btn small onClick={() => m.handover.open(handoverForm(home, todayIso()))}>
              + HAND OVER
            </Btn>
          )
        }
      >
        <div style={{ padding: '10px 16px' }}>
          <Hint>
            The other person approves on this page only, in the own name and for the manager who is away. What this
            manager prepared, another manager has to approve. The right ends by itself after the last day.
          </Hint>
        </div>
        {home.handovers.length === 0 ? (
          <Empty>Nothing was handed over yet.</Empty>
        ) : (
          <Table list="approval-handovers" heads={['WHO IS AWAY', 'WHO APPROVES', 'DAYS', 'NOTE', 'STATUS', '']}>
            {home.handovers.map(h => (
              <Row key={h.id} m={m} h={h} />
            ))}
          </Table>
        )}
      </Card>
      {home.manager && (
        <div style={{ marginTop: 14 }}>
          <Reminders key={`${home.setting.remind} ${home.setting.late}`} m={m} />
        </div>
      )}
    </>
  )
}

export function HandoverWindow({ m }: { m: Loaded }) {
  const { row: f, change, close } = m.handover
  if (!f) return null
  const set = (part: Partial<HandoverForm>) => change(x => ({ ...x, ...part }))
  const people = (manager: boolean) =>
    m.home.people.filter(p => p.manager === manager).map(p => ({ value: p.id, label: p.name }))
  return (
    <RecordWindow kicker="APPROVALS" title="HAND OVER" busy={m.busy} close={close} save={() => m.saveHandover(f)}>
      <div style={grid}>
        <Field label="WHO IS AWAY" required>
          <Select
            value={f.from_user}
            placeholder="Choose a person"
            onChange={from_user => set({ from_user })}
            options={people(true)}
          />
        </Field>
        <Field label="WHO APPROVES" required>
          <Select
            value={f.to_user}
            placeholder="Choose a person"
            onChange={to_user => set({ to_user })}
            options={people(false)}
          />
        </Field>
        <Field label="FIRST DAY" required>
          <Input type="date" value={f.first_day} onChange={e => set({ first_day: e.target.value })} />
        </Field>
        <Field label="LAST DAY" required>
          <Input type="date" value={f.last_day} onChange={e => set({ last_day: e.target.value })} />
        </Field>
        <Field label="NOTE">
          <Input value={f.note} maxLength={500} onChange={e => set({ note: e.target.value })} />
        </Field>
      </div>
    </RecordWindow>
  )
}
