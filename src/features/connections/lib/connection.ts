// The words of a connection between two Portal Customers.
export interface Connection {
  id: string
  status: 'pending' | 'approved' | 'rejected'
  /** what the organization that was asked is to the one that asked */
  relation: string | null
  direction: 'incoming' | 'outgoing'
  company: string
  tax_id: string | null
  country: string | null
  requested_at: string
  decided_at: string | null
  note: string | null
  can_decide: boolean
}

const SELLS = 'It has your organization as a vendor.'
const BUYS = 'It has your organization as a customer.'
const SERVES = 'It has your organization as a logistics provider.'
const RELATION: Record<string, string> = {
  VENDOR: SELLS,
  CUSTOMER: BUYS,
  BROKER: SERVES,
  FREIGHT_2PL: SERVES,
  FREIGHT_3PL: SERVES,
}
export const relationText = (c: Connection) =>
  c.direction === 'outgoing'
    ? 'Your organization asked for this connection.'
    : RELATION[c.relation || ''] || 'It has your organization as an external organization.'

/** The state in a word; a request that waits says for whom. */
export const statusText = (c: Connection) => {
  if (c.status !== 'pending') return c.status === 'approved' ? 'CONNECTED' : 'DECLINED'
  return c.direction === 'incoming' ? 'WAITS FOR YOUR ANSWER' : 'WAITS FOR THEIR ANSWER'
}
