import { useState } from 'react'
import { Btn, C, Field, Input, Select } from '@/shared/ui/kit'
import { grid, Hint, Typed, Value, Word } from '@/shared/ui/register'
import type { QizPage } from '../hooks/useQiz'
import { ANSWERS, answerTo, labelIn, TOPICS, type Entry } from '../lib/qiz'
import { FormWindow } from './parts'

const COLOR: Record<string, string> = { YES: C.green, NO: C.red, OPEN: C.amber }

/** One question: its newest answer with what it stands on, and a new answer */
function Question({ m, e, topic, open }: { m: QizPage; e: Entry; topic: (typeof TOPICS)[number]; open: boolean }) {
  const [answer, setAnswer] = useState('')
  const [basis, setBasis] = useState('')
  const now = answerTo(e, topic.value)
  async function save() {
    if (!(await m.saveCheck({ entry_id: e.id, topic: topic.value, answer, basis }))) return
    setAnswer('')
    setBasis('')
  }
  return (
    <section style={{ borderTop: `1px solid ${C.border}`, padding: '12px 0' }}>
      <div style={{ color: C.text, fontSize: 14 }}>{topic.label}</div>
      <div style={{ color: now ? COLOR[now.answer] : C.faint, fontSize: 13, margin: '4px 0' }}>
        <Word>{now ? labelIn(ANSWERS, now.answer) : 'No answer yet'}</Word>
        {now && (
          <div style={{ color: C.sec }}>
            <Typed>{[now.basis, now.by, now.answered_on].filter(Boolean).join(' · ')}</Typed>
          </div>
        )}
      </div>
      {open && (
        <div style={{ ...grid, alignItems: 'end' }}>
          <Field label="ANSWER">
            <Select value={answer} onChange={setAnswer} options={ANSWERS} placeholder="Choose" />
          </Field>
          <Field label="WHAT IT STANDS ON">
            <Input value={basis} maxLength={1000} onChange={x => setBasis(x.target.value)} />
          </Field>
          <Btn small disabled={m.busy || !answer || !basis.trim()} onClick={() => void save()}>
            SAVE ANSWER
          </Btn>
        </div>
      )}
    </section>
  )
}

/** Origin, qualification, value, sale and documents of an export: five questions that are never answered with one another */
export function Questions({ m, e, open }: { m: QizPage; e: Entry; open: boolean }) {
  const ports: [string, string | null | undefined][] = [
    ['PORT OF FILING', e.route?.pof],
    ['PORT OF LOADING', e.route?.pol],
    ['PORT OF DISCHARGE', e.route?.pod],
  ]
  return (
    <FormWindow title={`QUESTIONS · ${e.document_ref}`} busy={m.busy} close={() => m.ask('')}>
      <Hint>
        Each question has its own answer. A certificate of origin does not prove the customs value, and a right value
        does not prove the sale.
      </Hint>
      <p style={{ display: 'flex', gap: 14, flexWrap: 'wrap', color: C.sec, fontSize: 13 }}>
        {ports.map(
          ([name, place]) =>
            place && (
              <span key={name}>
                <Word>{name}</Word> <Value>{place}</Value>
              </span>
            ),
        )}
      </p>
      {TOPICS.map(topic => (
        <Question key={topic.value} m={m} e={e} topic={topic} open={open} />
      ))}
    </FormWindow>
  )
}
