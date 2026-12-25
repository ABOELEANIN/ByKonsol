// My MAP: the ports of the chosen shipment, each with the owner's sign: loading (POL), discharge (POD) and filing (POF, where
// customs takes the declaration). The three are never mixed: one place that is two of them shows both signs.
import { portSign } from './pins'
import type { W3ShipPort } from './w3-types'

export const PORT_ROLES = ['POL', 'POD', 'POF'] as const
type PortRole = (typeof PORT_ROLES)[number]
export const ROLE_LABEL: Record<PortRole, string> = {
  POL: 'Port of loading (POL)',
  POD: 'Port of discharge (POD)',
  POF: 'Port of filing (POF)',
}
/** One row of public.fn_shipment_places; the ports in between (VIA) have no sign */
export type ShipmentPlace = {
  role: string
  code: string
  name: string | null
  lat: number | null
  lon: number | null
}

/** One sign for each place, with everything the shipment does there */
export function shipPortsOf(rows: ShipmentPlace[] | null): W3ShipPort[] {
  const at = new Map<string, W3ShipPort>()
  for (const role of PORT_ROLES)
    for (const { code, name, lat, lon, role: is } of rows || []) {
      if (is !== role || lat == null || lon == null) continue
      const port = at.get(code) || { code, name: name || code, lat, lon, roles: [] }
      if (!port.roles.includes(role)) port.roles.push(role)
      at.set(code, port)
    }
  return [...at.values()]
}

/** Width and height of a sign; its point stands on the place */
export const SIGN_PX = 34
export const shipPortLabel = (p: W3ShipPort) => `${p.roles.join(' + ')} · ${p.code}`
export const shipPortTitle = (p: W3ShipPort) => `${p.name} (${p.code})`

/** The signs of one place, spread like a fan so that every point stands on the place */
export function signsHtml(p: W3ShipPort) {
  const middle = (p.roles.length - 1) / 2
  const signs = p.roles.map(
    (role, i) =>
      `<span style="position:absolute;inset:0;background:url(${portSign(role)}) center/100% 100%;transform-origin:50% 98%;transform:rotate(${(i - middle) * 50}deg);filter:drop-shadow(0 1px 2px rgba(0,0,0,.6))"></span>`,
  )
  return `<span style="position:relative;flex:0 0 auto;width:${SIGN_PX}px;height:${SIGN_PX}px;margin-right:${middle * 18}px">${signs.join('')}</span>`
}
