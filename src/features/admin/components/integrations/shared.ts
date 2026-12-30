import { C, exo } from '@/shared/ui/kit'
import { momentText } from '@/shared/lib/when'

export const FREE_LABEL: Record<string, string> = {
  FREE: 'FREE',
  FREE_LIMITED: 'FREE · LIMITED',
  FREE_NONCOMMERCIAL: 'FREE · NON-COMMERCIAL',
  TRIAL: 'TRIAL',
  PAID: 'PAID',
  UNKNOWN: 'UNKNOWN',
}
export const freeColor = (s: string) =>
  s === 'FREE' || s === 'FREE_LIMITED' ? C.green : s === 'FREE_NONCOMMERCIAL' ? C.amber : s === 'PAID' ? C.red : C.faint
export const healthColor = (h: string) =>
  h === 'UP' ? C.green : h === 'DEGRADED' ? C.amber : h === 'DOWN' ? C.red : C.faint
export const when = (t?: string | null) => (t ? momentText(t) : '—')
export const mb = (b: number) => (b / 1048576).toFixed(1) + ' MB'

export const ctl = {
  background: C.bg,
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: '6px 10px',
  fontFamily: exo,
  fontSize: 13,
} as const
