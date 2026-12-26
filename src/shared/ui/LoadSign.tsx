import { loadIcon } from '@/shared/lib/loadTypes'
import { Sign } from './Sign'

/** The picture of a load type (FCL, LCL, CNS, FTL, LTL, GRP) or a truck (TMN, DBB, JMB, T45); nothing for any other code. Its name stands beside it. */
export function LoadSign({ load, size = 22, on }: { load: string; size?: number; on?: 'dark' | 'light' }) {
  const name = loadIcon(load)
  return name ? <Sign name={name} size={size} on={on} /> : null
}
