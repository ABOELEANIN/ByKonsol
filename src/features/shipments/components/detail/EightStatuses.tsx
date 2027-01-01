import Link from '@/shared/lib/nav'
import { AREAS, shownAs, type StatusOf, tabOf } from '@/features/my-map/statuses'
import { Typed, Value } from '@/shared/ui/register'
import { tabHref } from '../../lib/tabs'
import { font } from './look'

const small: React.CSSProperties = { fontFamily: font, fontSize: 11, color: 'var(--byk-dim)' }

function One({ id, s }: { id: string; s: StatusOf }) {
  const { label, color, below, part, who, flow } = shownAs(s)
  return (
    <Link
      href={tabHref(id, tabOf(s))}
      prefetch={false}
      scroll={false}
      data-status={s.code}
      style={{
        ...{ display: 'block', textDecoration: 'none', padding: '10px 12px', borderRadius: 8 },
        ...{ border: '1px solid var(--byk-border)', borderInlineStart: `3px solid ${color}` },
        background: 'var(--byk-surface)',
      }}
    >
      <div style={{ ...small, letterSpacing: '0.04em' }}>{AREAS[s.area]}</div>
      <div style={{ fontFamily: font, fontSize: 13, fontWeight: 700, color: 'var(--byk-text)', marginTop: 2 }}>
        <span>{label}</span>
      </div>
      {part && <div style={small}>{`${part.n} of ${part.of}`}</div>}
      {below && (
        <div style={small}>
          <span>{below}</span>
        </div>
      )}
      {flow && (
        <div style={small}>
          <Value>{flow.authority}</Value>
          {': '}
          <span>{flow.label}</span>
        </div>
      )}
      {who && (
        <div style={small}>
          <Typed>{who}</Typed>
        </div>
      )}
    </Link>
  )
}

/** The statuses of a shipment side by side (docs/adr/0096). A press opens the tab where the work behind one is done. */
export function EightStatuses({ id, statuses }: { id: string; statuses: StatusOf[] }) {
  if (!statuses.length) return null
  return (
    <section
      aria-label="Statuses of the shipment"
      style={{
        ...{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))' },
        ...{ gap: 8, marginBottom: 16 },
      }}
    >
      {statuses.map(s => (
        <One key={s.area} id={id} s={s} />
      ))}
    </section>
  )
}
