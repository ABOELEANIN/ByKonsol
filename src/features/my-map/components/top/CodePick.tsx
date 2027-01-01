import { useState } from 'react'
import { useLocale, useT } from '@/infra/i18n/client'
import { equipmentName } from '@/shared/lib/equipment'
import { loadLabel } from '@/shared/lib/loadTypes'
import { isVehicle } from '@/shared/lib/vehicles'
import { EquipmentCode } from '@/shared/ui/VehicleName'
import { LoadSign } from '@/shared/ui/LoadSign'
import { AppIcon } from '@/shared/ui/PageIcon'
import { PickList } from '@/shared/ui/PickList'
import { useListKeys } from '@/shared/ui/useListKeys'
import type { CodeChoice } from '../../lib/mapChoices'
import { font } from '../../lib/mapLib'

const ALL: CodeChoice = { code: '', here: true }
const UNITS = { CBM: 'unit-cbm', KGM: 'unit-kgm' } as const

/** Picture, code and name of a load type or of equipment, such as 40HC-40 FT HIGH CUBE CONTAINER */
function Line({ code }: { code: string }) {
  const t = useT()
  const locale = useLocale()
  if (!code) return <>{t('All')}</>
  if (isVehicle(code))
    return (
      <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <LoadSign load={code} size={26} />
        <EquipmentCode code={code} />
      </span>
    )
  const load = loadLabel(code)
  const name = equipmentName(code)
  return (
    <span translate="no" style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
      {code in UNITS ? (
        <AppIcon name={UNITS[code as keyof typeof UNITS]} size={26} />
      ) : (
        <LoadSign load={code} size={26} />
      )}
      <span>{load ? t(load) : name ? `${code}-${t(name).toLocaleUpperCase(locale)}` : code}</span>
    </span>
  )
}

/** A drop-down list of load types or equipment. A line that no shipment on the map has is grey and cannot be chosen. */
export function CodePick({
  label,
  value,
  set,
  list,
}: {
  label: string
  value: string
  set: (code: string) => void
  list: CodeChoice[]
}) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  const canPick = (e: CodeChoice) => e.here || e.code === value
  const pick = (e: CodeChoice) => {
    if (!canPick(e)) return
    set(e.code)
    close()
  }
  const shown = open ? [ALL, ...list] : []
  const keys = useListKeys(shown, pick, close)
  return (
    <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
      <span style={{ fontSize: 11, color: 'var(--byk-sub)', fontWeight: 600 }}>{label}</span>
      <button
        type="button"
        {...keys.field}
        aria-autocomplete={undefined}
        aria-label={label}
        onClick={() => {
          keys.setOn(-1)
          setOpen(!open)
        }}
        onBlur={close}
        style={{
          ...{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, minWidth: 0 },
          ...{ background: 'var(--byk-bg)', color: 'var(--byk-text)', borderRadius: 6, padding: '2px 8px' },
          ...{ minHeight: 32, fontFamily: font, fontSize: 12, textAlign: 'start', cursor: 'pointer' },
          border: `1px solid ${value ? '#0EA5E9' : 'var(--byk-border)'}`,
        }}
      >
        <Line code={value} />
        <span aria-hidden="true">▾</span>
      </button>
      <PickList
        keys={keys}
        list={shown}
        keyOf={e => e.code}
        pick={pick}
        render={e => (
          <span aria-disabled={!canPick(e)} style={{ opacity: canPick(e) ? 1 : 0.45 }}>
            <Line code={e.code} />
          </span>
        )}
        style={{
          ...{ zIndex: 1100, marginTop: 4, maxHeight: 420, minWidth: '100%', width: 'max-content' },
          ...{ maxWidth: 'min(360px, 92vw)', background: 'var(--byk-surface)', boxShadow: '0 6px 20px rgba(0,0,0,.3)' },
        }}
        lineStyle={{ minHeight: 26, display: 'flex', alignItems: 'center', fontFamily: font, fontSize: 12 }}
      />
    </div>
  )
}
