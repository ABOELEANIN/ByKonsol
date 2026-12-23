// The rules of the WhatsApp screen. No React. (The server side is in whatsapp.ts and waInbound.ts.)

export type WaStatus = { ready: boolean; number: string | null; setup?: Record<string, boolean>; webhook?: string }
/** The WhatsApp that is linked to the person */
export type Linked = { phone: string; verified_at: string; alerts: Record<string, boolean> }
export type WaMessage = {
  id: string
  direction: 'in' | 'out'
  kind: string
  body: string | null
  status: string
  event: string | null
  created_at: string
  phone: string
  media_name: string | null
  media_path: string | null
  shipment_id: string | null
  user_id: string | null
  shipments: { reference: string | null } | null
  users: { full_name: string } | null
}

export const ALERTS: { key: string; label: string; hint: string }[] = [
  {
    key: 'step_ready',
    label: 'A step is ready for my department or function',
    hint: 'With DONE and NEED HELP buttons',
  },
  {
    key: 'workflow_notice',
    label: 'Workflow notices',
    hint: 'Messages sent by a process to my department, function or me',
  },
  {
    key: 'milestone',
    label: 'Milestones on shared shipments',
    hint: 'Logistics Managers and External Admins of the organizations involved',
  },
]
export const EVENT_LABEL: Record<string, string> = {
  step_ready: 'STEP READY',
  workflow_notice: 'NOTICE',
  milestone: 'MILESTONE',
  link: 'LINKED',
  step_done: 'STEP DONE',
  help: 'NEEDS HELP',
  message: 'MESSAGE',
  unknown: 'NOT LINKED',
}
export const fmtPhone = (p: string) => `+${p}`

/** Enough digits for a number with its country code */
export const isPhone = (p: string) => p.replace(/\D/g, '').length >= 8

/** Opens WhatsApp with the message that links the phone already typed in */
export const linkAddress = (number: string | null | undefined, code: string) =>
  number ? `https://wa.me/${number}?text=${encodeURIComponent(`LINK ${code}`)}` : ''

/** The messages that hold the typed words: in the text, shipment, person, phone or file name */
export const matching = (messages: WaMessage[], q: string) =>
  messages.filter(m =>
    [m.body, m.shipments?.reference, m.users?.full_name, m.phone, m.media_name]
      .join(' ')
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  )
