import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Offices } from '../hooks/useOffices'
import {
  LIST_STATES,
  RIGHT_NAMES,
  rights,
  ROW_STATES,
  said,
  type Home,
  type OfficeList,
  type State,
} from '../lib/offices'

const TONE = { PROPOSED: C.amber, APPROVED: C.green, REFUSED: C.red, REPLACED: C.sec, TAKEN_BACK: C.red }
const faint = { color: C.faint, fontSize: 12 }
const rowTone = (s: State) => (s === 'NEW' || s === 'CHANGED' ? C.blue : s === 'SAME' ? C.green : C.orange)

function Steps({ m, l, decides }: { m: Offices; l: OfficeList; decides: boolean }) {
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <Btn small variant="ghost" onClick={() => m.setOpen(m.open === l.id ? '' : l.id)}>
        {m.open === l.id ? 'CLOSE' : 'ROWS'}
      </Btn>
      {decides && l.status === 'PROPOSED' && (
        <>
          {l.mine ? (
            <Hint>Another person has to approve this: you brought it in</Hint>
          ) : (
            <Btn small disabled={m.busy} onClick={() => void m.step(l.id, 'APPROVE')}>
              APPROVE
            </Btn>
          )}
          <ReasonButton busy={m.busy} label="REFUSE" run={note => m.step(l.id, 'REFUSE', note)} />
        </>
      )}
      {decides && l.status === 'APPROVED' && (
        <ReasonButton busy={m.busy} label="TAKE BACK" run={note => m.step(l.id, 'TAKE_BACK', note)} />
      )}
    </div>
  )
}

function Row({ m, l, decides }: { m: Offices; l: OfficeList; decides: boolean }) {
  return (
    <tr>
      <Td>
        <Value>{l.version}</Value>
      </Td>
      <Td>
        {l.url ? (
          <a href={l.url} target="_blank" rel="noreferrer noopener" style={{ color: C.blue }}>
            <Value>{l.title}</Value>
          </a>
        ) : (
          <Value>{l.title}</Value>
        )}
        <div style={faint}>
          <Typed>{[l.authority, l.paper_ref, l.file_name, l.note].filter(Boolean).join(' · ')}</Typed>
        </div>
      </Td>
      <Td style={nowrap}>
        <Value>{l.published_on}</Value>
      </Td>
      <Td>
        {(Object.entries(l.states) as [State, number][]).map(([s, n]) => (
          <div key={s} style={{ color: rowTone(s), fontSize: 12 }}>
            <Word>{ROW_STATES[s]}</Word>: <Value>{n}</Value>
          </div>
        ))}
      </Td>
      <Td>
        <Badge color={TONE[l.status]}>{LIST_STATES[l.status]}</Badge>
        <div style={faint}>
          <Typed>{[l.by, l.decider, l.decided_why].filter(Boolean).join(' · ')}</Typed>
        </div>
      </Td>
      <Td>
        <Steps m={m} l={l} decides={decides} />
      </Td>
    </tr>
  )
}

function Rows({ home }: { home: Home }) {
  return (
    <Card title="ROWS OF THE LIST">
      <Table
        list="customs-office-rows"
        heads={[
          'NO.',
          'PLACE',
          'CODE OF THE CUSTOMS OFFICE',
          ...rights.map(r => RIGHT_NAMES[r]),
          'COMPARED WITH THE APP',
        ]}
      >
        {home.rows.map(r => (
          <tr key={r.nr}>
            <Td>
              <Value>{r.nr}</Value>
            </Td>
            <Td>
              <Value>{r.place_code}</Value>
              <div style={faint}>
                <Value>{r.known_as ?? r.name}</Value>
              </div>
            </Td>
            <Td>
              <Value>{[r.office_code, r.office_type].filter(Boolean).join(' · ') || '—'}</Value>
            </Td>
            {rights.map(x => (
              <Td key={x}>
                <Word>{said(r[x])}</Word>
              </Td>
            ))}
            <Td style={{ color: rowTone(r.state) }}>
              <Word>{ROW_STATES[r.state]}</Word>
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

/** The lists of the country, the newest first, and the rows of the opened one */
export function Lists({ m, home }: { m: Offices; home: Home }) {
  return (
    <>
      <Card
        title="PUBLISHED LISTS"
        right={
          <Btn small onClick={m.begin}>
            + BRING A LIST IN
          </Btn>
        }
      >
        {home.lists.length ? (
          <Table
            list="customs-office-lists"
            heads={['VERSION', 'LIST AND ITS SOURCE', 'PUBLISHED ON', 'ROWS', 'STATUS', '']}
          >
            {home.lists.map(l => (
              <Row key={l.id} m={m} l={l} decides={home.decides} />
            ))}
          </Table>
        ) : (
          <Empty>No list was brought in for this country yet.</Empty>
        )}
      </Card>
      {m.open && home.rows.length > 0 && <Rows home={home} />}
    </>
  )
}
