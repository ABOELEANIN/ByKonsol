import { pinPicture } from '../../lib/pins'
import { kindsOf } from '../../lib/portKinds'
import type { W3Port } from '../../lib/w3-types'

/** The signs of the ports a country has */
export const PortKinds = ({ ports }: { ports: W3Port[] }) =>
  kindsOf(ports).map(({ kind, name }) => (
    <span key={kind} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
      <span style={{ width: 18, height: 18, background: `url(${pinPicture(kind)}) center/100% 100%` }} />
      {name}
    </span>
  ))
