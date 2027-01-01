// What a person says about a proof of origin: four questions with a paper, the checks of an authority, and the marks of a certificate.
type Opt = { value: string; label: string }

export type Answer = {
  topic: string
  answer: 'YES' | 'NO' | 'OPEN'
  paper: string | null
  note: string | null
  answered_on: string
  by_name: string | null
}
/** An authority asked about a proof; answered_on is empty while the answer is waited for */
export type Check = {
  id: string
  asked_on: string
  asked_by: string
  reference: string
  last_day: string | null
  note: string | null
  answered_on: string | null
  answer: 'CONFIRMED' | 'NOT_CONFIRMED' | null
  answer_ref: string | null
  answer_note: string | null
}
export type Mark = 'third_party_invoice' | 'triangular_trade' | 'issued_afterwards'

export const MARKS: { value: Mark; label: string }[] = [
  { value: 'third_party_invoice', label: 'The invoice was written by another company' },
  { value: 'triangular_trade', label: 'The goods were sold through a third country' },
  { value: 'issued_afterwards', label: 'The certificate was issued after the export' },
]
/** What an agreement says about a mark; empty: nobody has confirmed it */
export const ACCEPTS: Opt[] = [
  { value: '', label: 'Not confirmed' },
  { value: 'true', label: 'Accepted' },
  { value: 'false', label: 'Not accepted' },
]
export const acceptName = (v: boolean | null) => ACCEPTS.find(a => a.value === String(v ?? ''))!.label

export const TOPICS: Opt[] = [
  { value: 'WHOLLY_OBTAINED', label: 'Are the goods wholly obtained in the country of origin?' },
  { value: 'PROCESSING', label: 'Was the work done that the rule asks for?' },
  { value: 'ENOUGH_WORK', label: 'Is the work more than packing, sorting or other simple steps?' },
  { value: 'DIRECT_TRANSPORT', label: 'Did the goods go directly to the country of destination?' },
]
export const ANSWERS: Opt[] = [
  { value: 'YES', label: 'Yes' },
  { value: 'NO', label: 'No' },
  { value: 'OPEN', label: 'Not clear yet' },
]
export const CHECK_ANSWERS: Opt[] = [
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'NOT_CONFIRMED', label: 'Not confirmed by the authority' },
]
export const wordIn = (list: Opt[], value: string) => list.find(o => o.value === value)?.label || value

type AnswerForm = Record<'answer' | 'paper' | 'note', string>
export const noAnswer: AnswerForm = { answer: '', paper: '', note: '' }
/** A yes stands on a paper; anything else says why */
export const complete = (f: AnswerForm) => !!f.answer && !!(f.answer === 'YES' ? f.paper : f.note).trim()

const CHECK = ['id', 'asked_on', 'asked_by', 'reference', 'last_day', 'note'] as const
export type CheckForm = Record<(typeof CHECK)[number] | 'proof_id', string>
/** A check as its window shows it; without one, an empty one of today */
export const checkForm = (proof: string, today: string, c?: Check): CheckForm => {
  const from: Partial<Check> = c ?? { asked_on: today }
  const boxes = Object.fromEntries(CHECK.map(k => [k, from[k] ?? ''])) as Record<(typeof CHECK)[number], string>
  return { ...boxes, proof_id: proof }
}
export type ReplyForm = Record<'id' | 'answer' | 'answer_ref' | 'answered_on' | 'answer_note', string>
export const replyForm = (id: string, today: string): ReplyForm => ({
  ...{ id, answer: '', answer_ref: '', answered_on: today, answer_note: '' },
})
/** The check whose answer is still waited for */
export const openCheck = (checks: Check[]) => checks.find(c => !c.answered_on)
