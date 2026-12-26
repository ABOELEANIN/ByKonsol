import { AppIcon } from '@/shared/ui/PageIcon'
import type { IconName } from '@/shared/ui/iconMap'
import { font } from '../../lib/mapLib'
import type { MyMap } from '../useMyMap'

const Sign = ({ name }: { name: IconName }) => (
  <AppIcon name={name} size={16} style={{ verticalAlign: 'text-bottom' }} />
)

/** For the portal admins: every Portal Customer at a glance, a click shows only that one */
export function OrganizationChips({ m }: { m: MyMap }) {
  const { perCompany, setCompany, setSel, compColor } = m
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      <span
        style={{
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: '0.06em',
          color: 'var(--byk-sub)',
          marginInlineEnd: 4,
        }}
      >
        ORGANIZATIONS
      </span>
      {perCompany.map(r => (
        <button
          key={r.id}
          type="button"
          onClick={() => {
            setCompany(r.id)
            setSel(null)
          }}
          title="Show only this organization"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 7,
            padding: '4px 10px',
            borderRadius: 999,
            border: '1px solid var(--byk-border)',
            background: 'var(--byk-surface)',
            cursor: 'pointer',
            fontFamily: font,
            fontSize: 12,
            color: 'var(--byk-text)',
          }}
        >
          <span style={{ width: 9, height: 9, borderRadius: '50%', background: compColor[r.id] }} />
          <b translate="no">{r.name}</b>
          <span translate="no" style={{ color: 'var(--byk-sub)' }}>
            {r.n}
          </span>
          {r.transit > 0 && (
            <span style={{ color: '#129AF1' }}>
              <Sign name="map-status-in-transit" /> <span translate="no">{r.transit}</span>
            </span>
          )}
          {r.customs > 0 && (
            <span style={{ color: '#F59E0B' }}>
              <Sign name="map-status-at-customs" /> <span translate="no">{r.customs}</span>
            </span>
          )}
          {r.delayed > 0 && (
            <span style={{ color: '#EF4444' }}>
              <Sign name="map-status-delayed" /> <span translate="no">{r.delayed}</span>
            </span>
          )}
        </button>
      ))}
    </div>
  )
}
