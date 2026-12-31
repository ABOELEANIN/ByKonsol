'use client'
// The sites of an organization, each with its own area when it differs from the organization: goods to a site in a zone cross
// the customs border, goods to a site on the mainland do not (docs/adr/0084). Data: public.fn_site_areas.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf, unread } from '@/shared/lib/answers'
import { errorText } from '@/shared/lib/format'
import { siteAreas, siteAreaSave } from '../data/orgTypes'
import type { Place } from '../lib/place'
import { PlaceEditor } from './PlaceFields'

type Site = { id: string; name: string; place: string | null; area: string | null; zone: string | null }
type Answer = { may: boolean; sites: Site[] }
const small = { fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-dim)' }

/** `rel`: the vendor or customer; without it the own organization */
export default function SiteAreas({ rel }: { rel?: string }) {
  const db = useMemo(() => createClient(), [])
  const [now, setNow] = useState<Answer | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const got = await siteAreas(db, { p_rel: rel })
    setWhy(unread(got))
    setNow(recordOf<Answer>(got.data))
  }, [db, rel])
  useEffect(() => {
    void load()
  }, [load])
  async function save(p_site: string, { area, zone }: Place) {
    setBusy(true)
    const { error } = await siteAreaSave(db, { p_site, p_area: area, p_zone: zone, p_rel: rel })
    setBusy(false)
    if (error) return setWhy(errorText(error))
    void load()
  }
  if (!now?.sites.length) return why ? <span role="alert">{why}</span> : null
  return (
    <section aria-label="SITES IN ANOTHER AREA" style={{ display: 'grid', gap: 12 }}>
      <div style={small}>
        A site counts as the same area as its organization. Choose another area only for a site that is somewhere else.
      </div>
      {now.sites.map(s => (
        <div key={`${s.id} ${s.area} ${s.zone}`} role="group" aria-label={s.name} style={{ display: 'grid', gap: 6 }}>
          <div translate="no" style={{ fontSize: 13, color: 'var(--byk-text)' }}>
            {[s.name, s.place].filter(Boolean).join(' · ')}
          </div>
          <PlaceEditor
            saved={s}
            {...{ busy, may: now.may, optional: true }}
            none="Same as the organization"
            save={place => void save(s.id, place)}
          />
        </div>
      ))}
      {why && (
        <span role="alert" style={{ ...small, color: '#EF4444' }}>
          {why}
        </span>
      )}
    </section>
  )
}
