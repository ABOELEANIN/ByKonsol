// Purchase requests as the database gives them, and as the boxes of the screen hold them.
export type RequestStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REFUSED' | 'WITHDRAWN' | 'CLOSED'
export type RequestLine = {
  id: string
  line_no: number
  item_code: string
  description: string | null
  uom: string
  qty: number
  price_guess: number | null
  /** What orders that are not cancelled hold of it */
  ordered: number
}
export type Request = {
  id: string
  request_no: string
  needed_on: string | null
  purpose: string
  currency: string | null
  status: RequestStatus
  reason: string | null
  created_at: string
  mine: boolean
  by: string | null
  decided: string | null
  lines: RequestLine[]
  orders: { id: string; order_no: string; status: string }[]
}
export type Home = {
  organization: string
  manager: boolean
  purchasing: boolean
  /** false: this organization reads its orders from a source only */
  by_hand: boolean
  requests: Request[]
}
export type Uom = { code: string; name?: string }

export const STATUS: Record<RequestStatus, { label: string; tone: 'open' | 'good' | 'bad' | 'gone' }> = {
  DRAFT: { label: 'Draft', tone: 'gone' },
  SUBMITTED: { label: 'Waits for approval', tone: 'open' },
  APPROVED: { label: 'Approved', tone: 'good' },
  REFUSED: { label: 'Refused', tone: 'bad' },
  WITHDRAWN: { label: 'Withdrawn', tone: 'gone' },
  CLOSED: { label: 'Closed', tone: 'gone' },
}

export type Step = 'EDIT' | 'SUBMIT' | 'BACK' | 'APPROVE' | 'REFUSE' | 'WITHDRAW' | 'ORDER' | 'CLOSE'
const leftOf = (l: RequestLine) => Number((l.qty - l.ordered).toFixed(4))
const isOrdered = (r: Pick<Request, 'lines'>) => r.lines.every(l => leftOf(l) <= 0)

/** What this person can do with the request now. The database checks each of them again. */
type Rights = Pick<Home, 'manager' | 'purchasing' | 'by_hand'>
export function stepsOf(r: Request, home: Rights): Step[] {
  if (r.status === 'APPROVED') return stepsOfApproved(r, home)
  if (r.mine) return OWN_STEPS[r.status] ?? []
  return r.status === 'SUBMITTED' && home.manager ? ['APPROVE', 'REFUSE'] : []
}
const OWN_STEPS: Partial<Record<RequestStatus, Step[]>> = {
  DRAFT: ['SUBMIT', 'EDIT', 'WITHDRAW'],
  SUBMITTED: ['BACK', 'WITHDRAW'],
}
function stepsOfApproved(r: Request, home: Rights): Step[] {
  if (home.purchasing && home.by_hand && !isOrdered(r)) return ['ORDER', 'CLOSE']
  return home.purchasing || home.manager ? ['CLOSE'] : []
}

/** What the lines will cost, as far as the person who asks could say; null when no price is known */
export function guessOf(r: Pick<Request, 'lines'>) {
  const known = r.lines.filter(l => l.price_guess !== null)
  return known.length ? known.reduce((sum, l) => sum + l.qty * (l.price_guess ?? 0), 0) : null
}

export type LineForm = Record<'item_code' | 'description' | 'uom' | 'qty' | 'price_guess', string>
export type RequestForm = Record<'id' | 'needed_on' | 'purpose' | 'currency', string> & { lines: LineForm[] }
export const newLine = (): LineForm => ({ item_code: '', description: '', uom: '', qty: '', price_guess: '' })
const lineForm = (l: RequestLine): LineForm => ({
  ...{ item_code: l.item_code, description: l.description ?? '', uom: l.uom },
  ...{ qty: String(l.qty), price_guess: String(l.price_guess ?? '') },
})
export const requestForm = (r?: Request): RequestForm =>
  r
    ? {
        ...{ id: r.id, needed_on: r.needed_on ?? '', purpose: r.purpose, currency: r.currency ?? '' },
        lines: r.lines.map(lineForm),
      }
    : { id: '', needed_on: '', purpose: '', currency: '', lines: [newLine()] }
/** Lines with nothing in them are left out */
export const sentRequest = (f: RequestForm) => ({
  ...f,
  lines: f.lines.filter(l => Object.values(l).some(v => v.trim())),
})

export type OrderLineForm = Record<'line_id' | 'label' | 'left' | 'qty' | 'unit_price', string>
export type OrderForm = Record<
  'request_id' | 'request_no' | 'order_no' | 'order_date' | 'stakeholder_id' | 'partner_key' | 'party' | 'currency',
  string
> & { lines: OrderLineForm[] }
/** An order for all that is still to be ordered; Purchasing takes out or lowers what comes later */
export const orderForm = (r: Request, today: string): OrderForm => ({
  ...{ request_id: r.id, request_no: r.request_no, order_no: '', order_date: today },
  ...{ stakeholder_id: '', partner_key: '', party: '', currency: r.currency ?? '' },
  lines: r.lines
    .filter(l => leftOf(l) > 0)
    .map(l => ({
      ...{ line_id: l.id, label: [l.item_code, l.description].filter(Boolean).join(' · ') },
      ...{ left: `${leftOf(l)} ${l.uom}`, qty: String(leftOf(l)), unit_price: String(l.price_guess ?? '') },
    })),
})
/** A line without a quantity is not in this order */
export const sentOrder = ({ request_no: _n, party: _p, lines, ...f }: OrderForm) => ({
  ...f,
  lines: lines.filter(l => Number(l.qty) > 0).map(({ line_id, qty, unit_price }) => ({ line_id, qty, unit_price })),
})
