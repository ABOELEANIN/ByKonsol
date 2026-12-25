import { loadRule } from '@/shared/lib/loadTypes'
import { LoadSign } from '@/shared/ui/LoadSign'

export const DATE_BOXES = [
  ['etd', 'PLANNED DEPARTURE'],
  ['atd', 'ACTUAL DEPARTURE'],
  ['eta', 'PLANNED ARRIVAL'],
  ['ata', 'ACTUAL ARRIVAL'],
] as const

/** The picture of the load type and what it means, in one sentence */
export const LoadRule = ({ load }: { load: string }) => (
  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
    <LoadSign load={load} size={40} />
    <span style={{ fontSize: 12, lineHeight: 1.4, color: 'var(--byk-dim)' }}>{loadRule(load)}</span>
  </span>
)
