import type { Connector } from '../types'
import { awc } from './awc'
import { opensky } from './opensky'
import { ourairports } from './ourairports'

/**
 * Placeholder for providers kept in the registry whose free tier forbids commercial use,
 * that need a paid plan, or that need a key nobody has supplied. They never call out.
 */
function placeholder(provider: string, envNames: string[], reason: string): Connector {
  const fail = async () => {
    throw new Error(`${provider} is not connected: ${reason}`)
  }
  return { provider, requiredEnv: envNames, run: fail, test: async () => ({ ok: false, detail: reason }) }
}

export const CONNECTORS: Record<string, Connector> = {
  awc,
  opensky,
  ourairports,
  aviationstack: placeholder(
    'AVIATIONSTACK',
    ['AVIATIONSTACK_ACCESS_KEY'],
    'free plan is non-commercial; needs a paid plan and AVIATIONSTACK_ACCESS_KEY',
  ),
  airlabs: placeholder('AIRLABS', ['AIRLABS_API_KEY'], 'plan terms not verified yet; needs AIRLABS_API_KEY'),
  pelyr: placeholder(
    'PELYR',
    ['PELYR_API_KEY'],
    'free-plan data is non-commercial; needs a paid developer plan and PELYR_API_KEY',
  ),
  gfw: placeholder('GFW', ['GFW_API_TOKEN'], 'licence is CC BY-NC 4.0 (non-commercial only)'),
  vesselapi: placeholder('VESSELAPI', ['VESSELAPI_API_KEY'], 'no free tier found; needs a plan and VESSELAPI_API_KEY'),
}

export function missingEnv(c: Connector, env: Record<string, string | undefined>) {
  return c.requiredEnv.filter(k => !env[k])
}
