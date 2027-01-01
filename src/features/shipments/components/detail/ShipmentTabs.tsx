import Link from 'next/link'
import { groupOf, tabHref, type groupsFor } from '../../lib/tabs'
import { font } from './look'

const base: React.CSSProperties = {
  ...{ fontFamily: font, fontSize: 12, textDecoration: 'none', letterSpacing: '0.03em' },
  ...{ padding: '9px 12px', minHeight: 24, display: 'inline-flex', alignItems: 'center' },
}
type One = { href: string; label: string; on: boolean; group?: boolean }
const Go = ({ href, label, on, group }: One) => (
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
    {label}
  </Link>
)
const row: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 4 }

/** The groups of the page, and below them the tabs of the open group. They are links: each tab has an address of its own. */
export function ShipmentTabs({ id, groups, at }: { id: string; groups: ReturnType<typeof groupsFor>; at: string }) {
  const open = groupOf(groups, at)
  return (
    <>
      <nav aria-label="Groups of the shipment" style={{ ...row, borderBottom: '1px solid var(--byk-border)' }}>
        {groups.map(g => (
          <Go key={g.key} group href={tabHref(id, g.tabs[0].key)} label={g.label} on={g.key === open.key} />
        ))}
      </nav>
      <nav aria-label="Tabs of the group" style={{ ...row, marginBottom: 16 }}>
        {open.tabs.map(t => (
          <Go key={t.key} href={tabHref(id, t.key)} label={t.label} on={t.key === at} />
        ))}
      </nav>
    </>
  )
}
