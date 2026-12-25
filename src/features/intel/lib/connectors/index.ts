import type { Connector } from '../types'
import { opensky } from './opensky'
import { ourairports } from './ourairports'
import { panvaya } from './panvaya'
import { track17 } from './track17'

export const CONNECTORS: Record<string, Connector> = { opensky, ourairports, panvaya, track17 }

export function missingEnv(c: Connector, env: Record<string, string | undefined>) {
  return c.requiredEnv.filter(k => !env[k])
}
