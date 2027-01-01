import Link from '@/shared/lib/nav'
import { groupOf, openOnes, stateOf, tabHref, type groupsFor, type TabRights } from '../../lib/tabs'
import { font } from './look'

const base: React.CSSProperties = {
  ...{ fontFamily: font, fontSize: 12, textDecoration: 'none', letterSpacing: '0.03em' },
  ...{ padding: '9px 12px', minHeight: 24, display: 'inline-flex', alignItems: 'center' },
}
const COLORS = { DONE: '#22C55E', OPEN: '#F59E0B', NONE: 'var(--byk-dim)' }
type Said = ReturnType<typeof stateOf>
type One = { href: string; label: string; on: boolean; group?: boolean; open?: number; said?: Said }
const Go = ({ href, label, on, group, open, said }: One) => (
  <Link
    href={href}
    prefetch={false}
    scroll={false}
    aria-current={on ? 'page' : undefined}
    style={{
      ...base,
      fontWeight: group ? 700 : 400,
      color: on ? 'var(--byk-text)' : 'var(--byk-sub)',
      borderBottom: `2px solid ${on ? '#F97316' : 'transparent'}`,
    }}
  >
    <span>{label}</span>
    {!!open && (
      <span translate="no" style={{ marginInlineStart: 6, color: COLORS.OPEN }}>
        {open}
      </span>
    )}
    {said && (
      <span
        role="img"
        aria-label={said.word}
        title={said.word}
        style={{ ...{ width: 7, height: 7, borderRadius: 9, marginInlineStart: 6 }, background: COLORS[said.state] }}
      />
    )}
  </Link>
)
const row: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 4 }

/** What the open tab still needs, or why this shipment does not need it */
function StateLine({ said }: { said: Said }) {
  if (!said) return null
  return (
    <p style={{ fontFamily: font, fontSize: 12, color: 'var(--byk-sub)', margin: '0 12px 12px' }}>
      <span style={{ color: COLORS[said.state], fontWeight: 600 }}>{said.word}</span>{' '}
      {said.why && <span>{said.why}</span>}
    </p>
  )
}

type Props = { id: string; groups: ReturnType<typeof groupsFor>; at: string; states: TabRights['states'] }
/** The groups of the page with the number of their open tabs, and below them the tabs of the open group with their state */
export function ShipmentTabs({ id, groups, at, states }: Props) {
  const open = groupOf(groups, at)
  return (
    <>
      <nav aria-label="Groups of the shipment" style={{ ...row, borderBottom: '1px solid var(--byk-border)' }}>
        {groups.map(g => (
          <Go
            key={g.key}
            group
            href={tabHref(id, g.tabs[0].key)}
            label={g.label}
            on={g.key === open.key}
            open={openOnes(g, states)}
          />
        ))}
      </nav>
      <nav aria-label="Tabs of the group" style={{ ...row, marginBottom: 12 }}>
        {open.tabs.map(t => (
          <Go key={t.key} href={tabHref(id, t.key)} label={t.label} on={t.key === at} said={stateOf(t.key, states)} />
        ))}
      </nav>
      <StateLine said={stateOf(at, states)} />
    </>
  )
}
