'use client'
import { useLocale, useT } from '@/infra/i18n/client'
import { Badge, Btn, C, exo } from '@/shared/ui/kit'
import type { OwnIconRow } from '../../hooks/useIconLibrary'
import type { Graphic } from '../../lib/graphics'
import { vehicleTitle } from '../../lib/vehicleGroups'
import { countryName } from '../../lib/countryName'

type Props = {
  graphic: Graphic
  own?: OwnIconRow
  busy: boolean
  onUpload: () => void
  onRemove: () => void
}

/** A vehicle is saved by its code and description, such as RTGCBX-DRY BOX TRUCK.webp */
const fileName = ({ vehicle, file = '' }: Graphic) =>
  vehicle ? vehicleTitle(vehicle).replace(/\s*[/\\:]\s*/g, '-') + file.slice(file.lastIndexOf('.')) : ''

function Actions({ graphic: g, own, busy, onUpload, onRemove }: Props) {
  const t = useT()
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
      {g.own && (
        <Btn small variant="ghost" onClick={onUpload} disabled={busy}>
          {t(g.needed ? 'UPLOAD' : 'REPLACE')}
        </Btn>
      )}
      {own && (
        <Btn small variant="ghost" color={C.red} onClick={onRemove} disabled={busy}>
          {t('REMOVE MY PICTURE')}
        </Btn>
      )}
      {g.file && (
        <a
          href={g.file}
          download={fileName(g)}
          style={{ fontFamily: exo, fontSize: 12, fontWeight: 600, color: C.blue, padding: 6 }}
        >
          {t('DOWNLOAD')}
        </a>
      )}
      {own && <Badge color={C.green}>{t('YOUR PICTURE')}</Badge>}
    </div>
  )
}

export function GraphicCard({ graphic: g, own, busy, onUpload, onRemove }: Props) {
  const t = useT()
  const locale = useLocale()
  const label = g.country ? countryName(g.country, locale) : g.label && t(g.label)
  return (
    <li
      data-testid={`graphic-${g.name}`}
      style={{
        ...{ display: 'flex', flexDirection: 'column', gap: 10, padding: 12, borderRadius: 10 },
        ...{ border: `1px solid ${C.border}`, background: C.surface },
      }}
    >
      <span
        aria-hidden="true"
        style={{
          ...{ display: 'block', height: 96, borderRadius: 8, border: `1px solid ${C.border}` },
          ...{ backgroundColor: '#25425E', backgroundImage: g.picture, backgroundRepeat: 'no-repeat' },
          ...{ backgroundPosition: 'center', backgroundSize: g.wide ? 'contain' : 'auto 84px' },
        }}
      />
      <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.5, flex: 1, overflowWrap: 'anywhere' }}>
        <div translate="no" style={{ color: C.text, fontWeight: 600 }}>
          {g.vehicle ? vehicleTitle(g.vehicle, t) : g.name}
        </div>
        {label && <div>{label}</div>}
        {own?.note && <div style={{ color: C.muted }}>{own.note}</div>}
      </div>
      <Actions graphic={g} own={own} busy={busy} onUpload={onUpload} onRemove={onRemove} />
    </li>
  )
}
