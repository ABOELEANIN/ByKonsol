'use client'
import { useT } from '@/infra/i18n/client'
import { AppIcon } from '@/shared/ui/PageIcon'
import { pictureOf } from '@/shared/ui/iconMap'
import { Badge, Btn, C, exo } from '@/shared/ui/kit'
import { vehicleTitle } from '../../lib/vehicleGroups'
import type { IconEntry } from '../../lib/iconUses'
import type { OwnIconRow } from '../../hooks/useIconLibrary'

/** The icon on a dark and on a light surface, as people see it. */
function OnBoth({ icon, empty }: { icon: IconEntry; empty: boolean }) {
  return (
    <div style={{ display: 'flex', gap: 8 }}>
      {(['dark', 'light'] as const).map(on => (
        <span
          key={on}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 64,
            height: 64,
            borderRadius: 8,
            border: `1px solid ${C.border}`,
            background: on === 'dark' ? '#0B1120' : '#F8FAFC',
          }}
        >
          <AppIcon name={icon.name} size={44} on={on}>
            {empty && (
              <span
                style={{
                  display: 'block',
                  height: '100%',
                  boxSizing: 'border-box',
                  border: '2px dashed #64748B',
                  borderRadius: 8,
                }}
              />
            )}
          </AppIcon>
        </span>
      ))}
    </div>
  )
}

/** The name and where the icon stands; a vehicle goes by its code and description */
function Words({ icon, note }: { icon: IconEntry; note?: string | null }) {
  const t = useT()
  const places = icon.vehicle ? [] : [...new Set(icon.uses.map(u => u.place))]
  return (
    <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.5, flex: 1, overflowWrap: 'anywhere' }}>
      <div translate="no" style={{ color: C.text, fontWeight: 600 }}>
        {icon.vehicle ? vehicleTitle(icon.vehicle, t) : icon.name}
      </div>
      {places.map(place => {
        const labels = icon.uses.filter(u => u.place === place && u.label).map(u => t(u.label!))
        return <div key={place}>{[t(place), labels.join(', ')].filter(Boolean).join(': ')}</div>
      })}
      {note && <div style={{ color: C.muted }}>{note}</div>}
    </div>
  )
}

export function IconCard({
  icon,
  own,
  onUpload,
  onRemove,
  busy,
}: {
  icon: IconEntry
  own?: OwnIconRow
  onUpload: () => void
  onRemove: () => void
  busy: boolean
}) {
  const t = useT()
  const wanted = icon.needed && !own
  return (
    <li
      data-testid={`icon-${icon.name}`}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: 12,
        border: `1px solid ${wanted ? C.amber + '88' : C.border}`,
        borderRadius: 10,
        background: C.surface,
      }}
    >
      <OnBoth icon={icon} empty={!own && !pictureOf(icon.name)} />
      <Words icon={icon} note={own?.note} />
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <Btn small variant={wanted ? 'solid' : 'ghost'} onClick={onUpload} disabled={busy}>
          {t(wanted ? 'UPLOAD' : 'REPLACE')}
        </Btn>
        {own && (
          <Btn small variant="ghost" color={C.red} onClick={onRemove} disabled={busy}>
            {t('REMOVE MY PICTURE')}
          </Btn>
        )}
        {own && <Badge color={C.green}>{t('YOUR PICTURE')}</Badge>}
      </div>
    </li>
  )
}
