// What the reports show in the same way: colours, names, days and empty values.
import { C } from '@/shared/ui/kit'
import { dayText } from '@/shared/lib/when'

export const MODULES = [
  { code: 'FOU', label: 'Foreign Outbound', color: '#129AF1' },
  { code: 'FIN', label: 'Foreign Inbound', color: '#8844F5' },
  { code: 'LOU', label: 'Local Outbound', color: '#22C55E' },
  { code: 'LIN', label: 'Local Inbound', color: '#F97316' },
]
export const modColor = (m: string) => MODULES.find(x => x.code === m)?.color || C.blue
export const PARTY: Record<string, string> = {
  SAL: 'Sales',
  LOG: 'Logistics',
  DIR: 'Director',
  WHS: 'Warehouse',
  FIN: 'Finance',
  LSP: 'Service provider',
  CNE: 'Consignee',
  EDF: 'Export subsidy',
  PUR: 'Purchasing',
  VND: 'Supplier',
  CMP: 'Compliance',
}
export const STATUS_COLOR: Record<string, string> = {
  COMPLETED: C.green,
  CANCELLED: C.faint,
  PENDING: C.sec,
  IN_PROGRESS: C.blue,
  ON_HOLD: C.amber,
}
export const fmtDate = (s: string | null) =>
  s
    ? dayText(s, 'en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '—'
export const n = (v: number | null | undefined, d = '—') => (v === null || v === undefined ? d : String(v))
