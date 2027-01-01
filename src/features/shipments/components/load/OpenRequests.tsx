import Link from '@/shared/lib/nav'
import { LoadSign } from '@/shared/ui/LoadSign'
import { fits, NEEDS, type OpenRequest } from '../../lib/load'
import { colorOf } from '../detail/look'
import { dim, Said } from '../detail/TenderRates'
import { cell, FactCells, List } from './parts'

type Props = {
  requests: OpenRequest[]
  chosen: OpenRequest[]
  /** Nothing can be ticked before the three filters are set, or without the right to load */
  toggle: ((id: string) => void) | null
}

function Row({ r, chosen, toggle }: { r: OpenRequest } & Omit<Props, 'requests'>) {
  const on = chosen.some(x => x.id === r.id)
  const apart = !on && !fits(r, chosen)
  return (
    <tr style={{ background: on ? 'color-mix(in srgb, #129AF1 12%, transparent)' : undefined }}>
      <td style={cell}>
        <input
          type="checkbox"
          aria-label={r.ref}
          checked={on}
          disabled={!toggle || !!r.missing || apart}
          onChange={() => toggle?.(r.id)}
        />
      </td>
      <td style={{ ...cell, whiteSpace: 'nowrap' }}>
        <Link href={`/shipments/${r.id}`} translate="no" style={{ color: '#129AF1', fontWeight: 600 }}>
          {r.ref}
        </Link>
        <span translate="no" style={{ ...dim, display: 'block', color: colorOf(r.module) }}>
          {r.module} {r.mot && <LoadSign load={r.mot} size={18} />} {[r.mot, r.country].filter(Boolean).join(' · ')}
        </span>
      </td>
      <FactCells of={r} />
      <td style={cell}>
        {r.missing ? (
          <span style={{ color: '#F97316' }}>{NEEDS[r.missing]}</span>
        ) : (
          <span translate="no">{r.providers.map(p => p.name).join(', ') || '—'}</span>
        )}
        {!r.missing && apart && <span style={{ ...dim, display: 'block' }}>Another route than the chosen ones</span>}
      </td>
    </tr>
  )
}

/** Every open shipping request that the filters leave; those that are not ready say what they need */
export function OpenRequests({ requests, chosen, toggle }: Props) {
  if (!requests.length) return <Said text="No open shipping request." />
  return (
    <List
      heads={['', 'SHIPPING REQUEST', 'VENDOR OR CUSTOMER', 'ORDERS', 'ROUTE', 'WEIGHT AND VOLUME', 'SERVICE PROVIDER']}
    >
      {requests.map(r => (
        <Row key={r.id} {...{ r, chosen, toggle }} />
      ))}
    </List>
  )
}
