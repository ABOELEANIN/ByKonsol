import { loadIcon } from '@/shared/lib/loadTypes'
import { Sign } from './Sign'

/** The picture of a mode of transport or load type (AFR, FCL, DEX), a truck (TMN, JMB) or equipment (40RF, TRC); nothing for any other code. Its name stands beside it. */
export function LoadSign({ load, size = 22, on }: { load: string; size?: number; on?: 'dark' | 'light' }) {
  const name = loadIcon(load)
  return name ? <Sign name={name} size={size} on={on} /> : null
}
