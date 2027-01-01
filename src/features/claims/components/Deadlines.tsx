import { useState } from 'react'
import { Badge, Btn, C, Empty, Field, Input, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import type { Claims } from '../hooks/useClaims'
import { colorOf, DEADLINES, daysOf, labelIn, levelOf, type Home } from '../lib/claims'

/** On which days before a last day the managers get a message: the choice of the organization */
function NoticeDays({ m, days }: { m: Claims; days: number[] }) {
  const [typed, setTyped] = useState(days.join(', '))
  const wanted = daysOf(typed)
  return (
    <div className="byk-pad" style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'end', flexWrap: 'wrap' }}>
        <div style={{ width: 240 }}>
          <Field label="SEND A MESSAGE THIS MANY DAYS BEFORE">
            <Input value={typed} dir="ltr" onChange={e => setTyped(e.target.value)} />
          </Field>
        </div>
        <Btn
          disabled={m.busy || !wanted || typed === days.join(', ')}
          onClick={() => void m.setNoticeDays(wanted ?? [])}
        >
          SAVE
        </Btn>
      </div>
      {!wanted && <div role="alert">Enter days from 0 to 365</div>}
      <Hint>
        Every morning the Logistics Manager and the Logistics Director get one message on My Portal with the last days
        that come up, up to 6 messages for each day. While a last day has passed, it is told again every week until it
        is closed. A reminder never moves the last day itself. Leave it empty for no messages.
      </Hint>
    </div>
  )
}

export function Deadlines({ m, home }: { m: Claims; home: Home }) {
  return (
    <Card title="DEADLINES">
      {home.deadlines.length === 0 ? (
        <Empty>No deadlines.</Empty>
      ) : (
        <Table list="deadlines" heads={['WHAT', 'FOR', 'DAY', 'DAYS LEFT', 'PERIOD', 'MESSAGE SENT']}>
          {home.deadlines.map(d => (
            <tr key={d.kind + d.what + d.due}>
              <Td>
                <Word>{labelIn(DEADLINES, d.kind)}</Word>
              </Td>
              <Td>
                <Value>{d.what}</Value>
              </Td>
              <Td style={nowrap}>
                <Value>{d.due}</Value>
              </Td>
              <Td>
                <Badge color={C[colorOf(d.days_left)]}>{d.days_left < 0 ? 'OVERDUE' : String(d.days_left)}</Badge>
              </Td>
              <Td>
                <Word>{levelOf(d.days_left)}</Word>
              </Td>
              <Td style={nowrap}>
                <Value>{d.told_on ?? ''}</Value>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      {home.on.CST && <NoticeDays key={home.notice_days.join()} m={m} days={home.notice_days} />}
    </Card>
  )
}
