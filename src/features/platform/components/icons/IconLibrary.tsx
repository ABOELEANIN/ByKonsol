'use client'
// ICON LIBRARY (Portal Super Admin, 23 Dec 2026): the icons in use and where, the icons the app still needs, and the
// upload of a dark and a light picture. Saved in public.app_icons; the list of needed icons is NEEDED_ICONS.
import { useMemo, useState } from 'react'
import { useT } from '@/infra/i18n/client'
import { Btn, C, Input, PageHeader, exo, useToast } from '@/shared/ui/kit'
import { useIconLibrary } from '../../hooks/useIconLibrary'
import { findIcons, iconEntries, type IconEntry } from '../../lib/iconUses'
import { IconCard } from './IconCard'
import { IconUpload } from './IconUpload'

export default function IconLibrary() {
  const t = useT()
  const { flash, node: toast } = useToast()
  const lib = useIconLibrary(flash)
  const all = useMemo(iconEntries, [])
  const [typed, setTyped] = useState('')
  const [upload, setUpload] = useState<string | null>(null)
  const { own } = lib

  if (!own)
    return (
      <div style={{ padding: 32, fontFamily: exo, color: C.muted }}>
        {lib.failed ? (
          <>
            <span role="alert">{lib.failed}</span>{' '}
            <Btn small variant="ghost" onClick={lib.load}>
              {t('Try again')}
            </Btn>
          </>
        ) : (
          t('Loading…')
        )}
      </div>
    )

  const found = findIcons(all, typed, t)
  const missing = (i: IconEntry) => i.needed && !own.has(i.name)
  const section = (title: string, hint: string, icons: IconEntry[]) => (
    <section style={{ marginBottom: 28 }}>
      <h2 style={{ margin: '0 0 4px', fontFamily: exo, fontSize: 15, color: C.text }}>
        {title} · {icons.length}
      </h2>
      <div style={{ fontFamily: exo, fontSize: 13, color: C.muted, marginBottom: 12, maxWidth: 820 }}>{hint}</div>
      <ul
        className="byk-kpi"
        style={{
          listStyle: 'none',
          margin: 0,
          padding: 0,
          display: 'grid',
          gap: 12,
          gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
        }}
      >
        {icons.map(i => (
          <IconCard
            key={i.name}
            icon={i}
            own={own.get(i.name)}
            busy={lib.busy}
            onUpload={() => setUpload(i.name)}
            onRemove={() => lib.remove(i.name)}
          />
        ))}
      </ul>
    </section>
  )

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {toast}
      <PageHeader kicker="PLATFORM" title="APP ICON SETTINGS" sub="ICONS IN USE AND ICONS STILL NEEDED" />
      <div style={{ maxWidth: 360, marginBottom: 20 }}>
        <Input
          type="search"
          value={typed}
          onChange={e => setTyped(e.target.value)}
          placeholder={t('Search icons and places…')}
          aria-label={t('Search icons and places…')}
        />
      </div>
      {section(
        t('ICONS NEEDED'),
        t(
          'These places have no picture of their own yet. New pages are added here as the app grows. Until you upload a picture, the nearest icon or a simple sign is shown.',
        ),
        found.filter(missing),
      )}
      {section(
        t('ICONS IN USE'),
        t('Every icon on the dark and on the light screen, and where it is shown.'),
        found.filter(i => !missing(i)),
      )}
      {upload && (
        <IconUpload
          name={upload}
          note={own.get(upload)?.note ?? ''}
          busy={lib.busy}
          onClose={() => setUpload(null)}
          onSave={async icon => {
            if (await lib.save(icon)) setUpload(null)
          }}
        />
      )}
    </div>
  )
}
