import { useState } from 'react'
import { todayIso } from '@/shared/lib/format'
import { Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { grid, Hint, nowrap, RecordWindow, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Origin } from '../hooks/useOrigin'
import type { Proof } from '../lib/origin'
import {
  ANSWERS,
  CHECK_ANSWERS,
  checkForm,
  complete,
  noAnswer,
  openCheck,
  replyForm,
  TOPICS,
  wordIn,
  type Check,
  type CheckForm,
  type ReplyForm,
} from '../lib/questions'

const COLOR: Record<string, string> = {
  ...{ YES: C.green, NO: C.red, OPEN: C.amber, CONFIRMED: C.green, NOT_CONFIRMED: C.red },
}
const ended = (p: Proof) => p.status === 'REVOKED' || p.status === 'REPLACED'

/** One question: its newest answer with the paper behind it, and a new answer */
function Question({ m, p, topic }: { m: Origin; p: Proof; topic: (typeof TOPICS)[number] }) {
  const [f, setF] = useState(noAnswer)
  const now = p.answers.find(a => a.topic === topic.value)
  async function save() {
    if (await m.saveAnswer({ proof_id: p.id, topic: topic.value, ...f })) setF(noAnswer)
  }
  return (
    <section style={{ borderTop: `1px solid ${C.border}`, padding: '12px 0' }}>
      <div style={{ color: C.text, fontSize: 14 }}>{topic.label}</div>
      <div style={{ color: now ? COLOR[now.answer] : C.faint, fontSize: 13, margin: '4px 0' }}>
        <Word>{now ? wordIn(ANSWERS, now.answer) : 'No answer yet'}</Word>
        {now && (
          <div style={{ color: C.sec }}>
            <Typed>{[now.paper, now.note, now.by_name, now.answered_on].filter(Boolean).join(' · ')}</Typed>
          </div>
        )}
      </div>
      {!ended(p) && (
        <div style={{ ...grid, alignItems: 'end' }}>
          <Field label="ANSWER">
            <Select
              value={f.answer}
              onChange={answer => setF({ ...f, answer })}
              options={ANSWERS}
              placeholder="Choose"
            />
          </Field>
          <Field label="PAPER" required={f.answer === 'YES'}>
            <Input value={f.paper} maxLength={200} onChange={e => setF({ ...f, paper: e.target.value })} />
          </Field>
          <Field label="REASON" required={f.answer === 'NO' || f.answer === 'OPEN'}>
            <Input value={f.note} maxLength={1000} onChange={e => setF({ ...f, note: e.target.value })} />
          </Field>
          <Btn small disabled={m.busy || !complete(f)} onClick={() => void save()}>
            SAVE ANSWER
          </Btn>
        </div>
      )}
    </section>
  )
}

function CheckRow({ m, p, c }: { m: Origin; p: Proof; c: Check }) {
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Value>{c.asked_by}</Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Value>{c.reference}</Value>
        </div>
      </Td>
      <Td style={nowrap}>
        <Value>
          {c.asked_on} – {c.last_day || '…'}
        </Value>
      </Td>
      <Td>
        {c.answer ? (
          <span style={{ color: COLOR[c.answer] }}>
            <Word>{wordIn(CHECK_ANSWERS, c.answer)}</Word>
            <div style={{ color: C.sec, fontSize: 12 }}>
              <Typed>{[c.answer_ref, c.answered_on, c.answer_note].filter(Boolean).join(' · ')}</Typed>
            </div>
          </span>
        ) : (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <Btn small onClick={() => m.reply.open(replyForm(c.id, todayIso()))}>
              ENTER THE ANSWER
            </Btn>
            <Btn small variant="ghost" onClick={() => m.check.open(checkForm(p.id, todayIso(), c))}>
              EDIT
            </Btn>
          </div>
        )}
      </Td>
    </tr>
  )
}

/** An authority can ask about a proof after it was used; the last day of its letter is a last day at customs */
function Checks({ m, p }: { m: Origin; p: Proof }) {
  const may = (p.status === 'CONFIRMED' || p.status === 'SUSPENDED') && !openCheck(p.checks)
  return (
    <section style={{ borderTop: `1px solid ${C.border}`, padding: '12px 0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 8 }}>
        <strong style={{ color: C.text, fontSize: 13 }}>CHECKS BY AN AUTHORITY</strong>
        {may && (
          <Btn small variant="ghost" onClick={() => m.check.open(checkForm(p.id, todayIso()))}>
            + NEW CHECK
          </Btn>
        )}
      </div>
      {p.checks.length === 0 ? (
        <Empty>No authority has asked about this proof.</Empty>
      ) : (
        <Table heads={['WHO ASKED', 'ASKED AND LAST DAY', 'ANSWER']}>
          {p.checks.map(c => (
            <CheckRow key={c.id} m={m} p={p} c={c} />
          ))}
        </Table>
      )}
    </section>
  )
}

function CheckWindow({ m }: { m: Origin }) {
  const { row: f, change, close } = m.check
  if (!f) return null
  const box = (k: keyof CheckForm, type?: string, max = 200) => (
    <Input
      type={type}
      value={f[k]}
      maxLength={type ? undefined : max}
      onChange={e => change(x => ({ ...x, [k]: e.target.value }))}
    />
  )
  return (
    <RecordWindow
      kicker="PROOF OF ORIGIN"
      title={f.id ? 'EDIT CHECK' : 'NEW CHECK'}
      busy={m.busy}
      close={close}
      save={() => m.saveCheck(f)}
    >
      <div style={grid}>
        <Field label="WHO ASKED" required>
          {box('asked_by')}
        </Field>
        <Field label="NUMBER OF THE LETTER" required>
          {box('reference')}
        </Field>
        <Field label="DAY OF THE LETTER" required>
          {box('asked_on', 'date')}
        </Field>
        <Field label="LAST DAY FOR THE ANSWER">{box('last_day', 'date')}</Field>
        <Field label="NOTE">{box('note', undefined, 2000)}</Field>
      </div>
    </RecordWindow>
  )
}

function ReplyWindow({ m }: { m: Origin }) {
  const { row: f, change, close } = m.reply
  if (!f) return null
  const set = (part: Partial<ReplyForm>) => change(x => ({ ...x, ...part }))
  return (
    <RecordWindow
      kicker="PROOF OF ORIGIN"
      title="ANSWER OF THE AUTHORITY"
      busy={m.busy}
      close={close}
      save={() => m.answerCheck(f)}
    >
      <div style={grid}>
        <Field label="ANSWER" required>
          <Select value={f.answer} onChange={answer => set({ answer })} options={CHECK_ANSWERS} placeholder="Choose" />
        </Field>
        <Field label="REFERENCE OF THE ANSWER" required>
          <Input value={f.answer_ref} maxLength={200} onChange={e => set({ answer_ref: e.target.value })} />
        </Field>
        <Field label="DAY OF THE ANSWER" required>
          <Input type="date" value={f.answered_on} onChange={e => set({ answered_on: e.target.value })} />
        </Field>
        <Field label="REASON" required={f.answer === 'NOT_CONFIRMED'}>
          <Input value={f.answer_note} maxLength={2000} onChange={e => set({ answer_note: e.target.value })} />
        </Field>
      </div>
      <Hint>A proof that the authority does not confirm is suspended at once.</Hint>
    </RecordWindow>
  )
}

/** What the app cannot see in the goods: four questions that a person answers, and the checks of an authority */
export function ProofQuestions({ m }: { m: Origin }) {
  const p = m.about
  if (!p) return null
  return (
    <>
      <RecordWindow
        kicker="PROOF OF ORIGIN"
        title={`QUESTIONS · ${p.proof_no}`}
        busy={m.busy}
        close={() => m.setAbout('')}
      >
        <Hint>
          Goods that are wholly obtained need no other rule. A question answered with no stops the proof, and one that
          is not clear yet gives it a condition.
        </Hint>
        {TOPICS.map(topic => (
          <Question key={topic.value} m={m} p={p} topic={topic} />
        ))}
        <Checks m={m} p={p} />
      </RecordWindow>
      <CheckWindow m={m} />
      <ReplyWindow m={m} />
    </>
  )
}
