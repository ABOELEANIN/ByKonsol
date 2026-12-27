import type { Status } from '../../lib/load'

export const STATUS: Record<Status, [string, string]> = {
  SENT: ['Waits for one service provider', '#F97316'],
  ASSIGNED: ['Service provider assigned: submit it', '#129AF1'],
  REFUSED: ['Refused', '#EF4444'],
  CANCELLED: ['Cancelled', 'var(--byk-dim)'],
  DONE: ['Has its shipment number', '#22C55E'],
}
