// What the customs team confirms or sends back in a customs file (cst.data_check).
import type { Json } from '@/infra/supabase/database.types'

export type Check = {
  kind: 'INVOICE' | 'PACKING' | 'TRANSPORT' | 'ACID' | 'UCRD' | 'HS'
  subject: string
  title: string | null
  detail: string | null
  /** Changes with the data, so nobody confirms what somebody else changed in the meantime */
  print: string
  why: string | null
  by: string | null
  on: string | null
  state: 'OPEN' | 'CHANGED' | 'OK' | 'BACK'
}
export const KINDS: Record<Check['kind'], string> = {
  INVOICE: 'Commercial invoice',
  PACKING: 'Quantities and weights of the packing list',
  TRANSPORT: 'Transport document',
  ACID: 'ACID number',
  UCRD: 'UCRD number',
  HS: 'HS code of the goods',
}
export const STATES: Record<Check['state'], { word: string; tone: 'open' | 'good' | 'bad' }> = {
  OPEN: { word: 'Not checked yet', tone: 'open' },
  CHANGED: { word: 'Changed since the check', tone: 'open' },
  OK: { word: 'Confirmed', tone: 'good' },
  BACK: { word: 'Sent back', tone: 'bad' },
}
type Answer = { ok: true; hs?: string } | { ok: false; why: string }
export const checkToSave = (file: string, c: Check, answer: Answer): Json => ({
  ...{ id: file, kind: c.kind, subject: c.subject, print: c.print },
  ...answer,
})
/** Whether there is something to confirm: a confirmed HS code waits for another one, everything else for a change of its data */
export const canConfirm = (c: Check, hs: string) =>
  c.kind === 'HS' ? hsReady(hs) && !(c.state === 'OK' && hs === (c.detail ?? '')) : c.state !== 'OK'
export const yes = (c: Check, hs: string): Answer => (c.kind === 'HS' ? { ok: true, hs } : { ok: true })
const hsReady = (typed: string) => /^\d{6,12}$/.test(typed.replace(/[^0-9]/g, ''))
