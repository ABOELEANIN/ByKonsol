import { Fields } from '@/features/customs/fields'
import { labelIn, Named, PAPER_KINDS } from '@/features/industrial/parts'
import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { PaperList } from '@/shared/ui/PaperList'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, Table, Tick, Typed, Value, Word } from '@/shared/ui/register'
import { useExceptions, type Exceptions } from '../hooks/useExceptions'
import type { Loaded } from '../hooks/useSettlements'
import { ABOUT, DONE, exceptionFields, newException, tickKey, type Exception } from '../lib/exceptions'
import { ANSWER_STATES } from '../lib/settlements'
import { FormWindow } from './parts'

function State({ e }: { e: Exception }) {
  if (e.status === 'APPROVED' && e.ended)
    return (
      <Badge color={C.red}>
        <Word>Ended</Word>
      </Badge>
    )
  const color = e.status === 'APPROVED' ? C.green : e.status === 'PROPOSED' ? C.amber : C.red
  return <Badge color={color}>{labelIn(ANSWER_STATES, e.status)}</Badge>
}

/** The settlements, claims and certificates that cannot go out yet */
function Unconfirmed({ x }: { x: Exceptions }) {
  const open = x.home.waiting.filter(w => !w.covered)
  return (
    <Card
      title="WAITS FOR AN EXCEPTION"
      right={
        open.length > 0 && (
          <Btn small onClick={() => x.form.open(newException())}>
            + NEW EXCEPTION
          </Btn>
        )
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          No official source confirms the rule behind these records yet. They go to the authority only with an exception
          that names them: with a legal basis, evidence, a last day, and the approval of another person. The rule stays
          unconfirmed.
        </Hint>
      </div>
      {!open.length ? (
        <Empty>Nothing waits for an exception.</Empty>
      ) : (
        <Table list="unconfirmed-records" heads={['RECORD', 'KIND', 'RULE BEHIND IT', '']}>
          {open.map(w => (
            <tr key={w.about_id}>
              <Named code={w.label} />
              <Td>
                <Word>{labelIn(ABOUT, w.about)}</Word>
              </Td>
              <Td>
                <span>{w.rule_name ?? '—'}</span>
              </Td>
              <Td>
                <Btn small variant="ghost" onClick={() => x.form.open(newException([w.about_id]))}>
                  WRITE AN EXCEPTION
                </Btn>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

function Steps({ x, e }: { x: Exceptions; e: Exception }) {
  if (e.status === 'APPROVED')
    return <ReasonButton busy={x.busy} label="TAKE BACK" run={note => x.step(e.id, 'TAKE_BACK', note)} />
  if (e.status !== 'PROPOSED') return null
  return (
    <>
      {e.mine ? (
        <Hint>You prepared this: another person has to approve it</Hint>
      ) : (
        <Btn small disabled={x.busy} onClick={() => void x.step(e.id, 'APPROVE')}>
          APPROVE
        </Btn>
      )}
      <ReasonButton busy={x.busy} label="REFUSE" run={note => x.step(e.id, 'REFUSE', note)} />
    </>
  )
}

function One({ x, e }: { x: Exceptions; e: Exception }) {
  return (
    <section aria-label={e.exception_no} style={{ borderTop: `1px solid ${C.line}`, padding: '12px 14px' }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <b style={{ color: C.text }}>
          <Value>{e.exception_no}</Value>
        </b>
        <State e={e} />
        <Word>Last day</Word> <Value>{e.valid_until}</Value>
      </div>
      <p style={{ margin: '6px 0' }}>
        <span>{e.legal_basis}</span> · <span>{e.reason}</span>
      </p>
      {e.items.map((i, n) => (
        <div key={n} style={{ fontSize: 13 }}>
          <Word>{labelIn(ABOUT, i.about)}</Word> <Value>{i.label}</Value>
        </div>
      ))}
      <PaperList
        papers={e.papers}
        kinds={PAPER_KINDS}
        work={x.papers('RULE_EXCEPTION', e.id)}
        label="Evidence of this exception"
        empty="No papers yet."
      />
      <Table heads={['DAY', 'STEP', 'REFERENCE', 'BY']}>
        {e.events.map(h => (
          <tr key={h.id}>
            <Td style={nowrap}>
              <Value>{h.day}</Value>
            </Td>
            <Td>
              <Word>{labelIn(DONE, h.action)}</Word>
            </Td>
            <Td>
              <Typed>{h.note ?? ''}</Typed>
            </Td>
            <Td>
              <Value>{h.by ?? ''}</Value>
            </Td>
          </tr>
        ))}
      </Table>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
        <Steps x={x} e={e} />
      </div>
    </section>
  )
}

function ExceptionForm({ x }: { x: Exceptions }) {
  const f = x.form.row
  if (!f) return null
  const set = (part: typeof f) => x.form.change(v => ({ ...v, ...part }))
  return (
    <FormWindow title="NEW EXCEPTION" busy={x.busy} close={x.form.close} save={() => x.save(f)}>
      <Hint>After it is saved, add the evidence. Then another person approves it.</Hint>
      <Fields specs={exceptionFields} values={f} set={set} />
      <div role="group" aria-label="Records it is for" style={{ marginTop: 12 }}>
        {x.home.waiting
          .filter(w => !w.covered)
          .map(w => (
            <Tick key={w.about_id} on={f[tickKey(w)] === 'true'} set={on => set({ [tickKey(w)]: String(on) })}>
              {w.label}
            </Tick>
          ))}
      </div>
    </FormWindow>
  )
}

function Read({ x }: { x: Exceptions }) {
  return (
    <>
      <NoAnswer why={x.why} again={x.load} />
      <Unconfirmed x={x} />
      <div style={{ height: 14 }} />
      <Card title="EXCEPTIONS">
        {x.home.exceptions.length ? (
          x.home.exceptions.map(e => <One key={e.id} x={x} e={e} />)
        ) : (
          <Empty>No exceptions yet.</Empty>
        )}
      </Card>
      <ExceptionForm x={x} />
    </>
  )
}

/** What may go to an authority on a rule that nobody confirmed: named records, for a time, approved by another person */
export function ExceptionsTab({ m }: { m: Loaded }) {
  const x = useExceptions(m)
  const { home } = x
  return home ? <Read x={{ ...x, home }} /> : <Waiting why={x.why} again={x.load} />
}
