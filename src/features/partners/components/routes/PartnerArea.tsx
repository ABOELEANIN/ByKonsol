'use client'

import { useCallback, useEffect, useState } from 'react'
import { PlaceEditor, SiteAreas, type Place } from '@/features/company/places'
import { useT } from '@/infra/i18n/client'
import { partyAreasChanged } from '@/infra/i18n/partnerAreas'
import { recordOf, unread } from '@/shared/lib/answers'
import { partyArea, savePartyArea } from '../../data/partners'
import { Section } from '../partnersShared'
import type { PartnerModel } from '../usePartner'

/** public.fn_party_area; nothing for an organization of another country */
type Area = { may: boolean; area: string | null; zone: string | null }
const NOTE =
  'Where this organization is. It decides between FIN or FOU and LIN or LOU, and its sign stands behind its name on every page: (MNLD) mainland, (FZN) free zone, (EZN) economic zone.'

/** An organization of the own country, and each of its sites, is in the mainland, a free zone or an economic zone (docs/adr/0069, 0084). */
export default function PartnerArea({ m }: { m: PartnerModel }) {
  const t = useT()
  const [now, setNow] = useState<Area | null>(null)
  const [why, setWhy] = useState('')
  const { supabase, d } = m
  const p_rel = d.relationship.id
  const load = useCallback(async () => {
    const answer = await partyArea(supabase, { p_rel })
    setWhy(unread(answer))
    setNow(recordOf<Area>(answer.data) ?? null)
  }, [supabase, p_rel])
  // read again when its country changes
  useEffect(() => {
    load()
  }, [load, d])
  if (why)
    return (
      <Section title={t('Mainland or zone')}>
        <span role="alert">{why}</span>
      </Section>
    )
  if (!now) return null
  const save = async ({ area, zone }: Place) => {
    if (await m.run(() => savePartyArea(supabase, { p_rel, p_area: area, p_zone: zone }))) partyAreasChanged()
  }
  return (
    <Section title={t('Mainland or zone')} note={t(NOTE)}>
      <PlaceEditor
        key={`${now.area} ${now.zone}`}
        saved={now}
        {...{ may: now.may, busy: m.busy }}
        none="Not chosen yet: no sign is shown"
        save={place => void save(place)}
      />
      <div style={{ marginTop: 14 }}>
        <SiteAreas rel={p_rel} />
      </div>
    </Section>
  )
}
