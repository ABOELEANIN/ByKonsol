import type { Connector } from '../types'
import { opensky } from './opensky'
import { ourairports } from './ourairports'

export const CONNECTORS: Record<string, Connector> = { opensky, ourairports }

export function missingEnv(c: Connector, env: Record<string, string | undefined>) {
  return c.requiredEnv.filter(k => !env[k])
}
