'use client'

import { useCallback, useEffect, useState } from 'react'
import { useT } from '@/infra/i18n/client'
import { partyAreasChanged } from '@/infra/i18n/partnerAreas'
import { recordOf, unread } from '@/shared/lib/answers'
import { PARTY_AREAS, regimeLabel } from '@/shared/lib/customsRegime'
import { Select } from '@/shared/ui/kit'
import { partyArea, savePartyArea } from '../../data/partners'
import { meta, Section } from '../partnersShared'
import type { PartnerModel } from '../usePartner'

/** public.fn_party_area; nothing for an organization of another country */
type Area = { may: boolean; area: string | null }
const NOTE =
  'Where this organization is. Its sign stands behind its name on every page: (MNL) mainland, (FZN) free zone, (EZN) economic zone.'

type ChoiceProps = { now: Area; busy: boolean; choose: (area: string) => void }
function Choice({ now: { may, area }, busy, choose }: ChoiceProps) {
  const t = useT()
  const none = t('Not chosen yet: no sign is shown')
  if (!may) return <div style={meta}>{area ? t(regimeLabel(area)) : none}</div>
  return (
    <Select
      aria-label={t('Mainland or zone')}
      value={area ?? ''}
      disabled={busy}
      placeholder={area ? undefined : none}
      options={PARTY_AREAS.map(a => ({ value: a.value, label: t(a.label) }))}
      onChange={choose}
    />
  )
}

/** An organization of the own country is in the mainland, a free zone or an economic zone (docs/adr/0069). */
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
  const choose = async (p_area: string) => {
    if (p_area && (await m.run(() => savePartyArea(supabase, { p_rel, p_area })))) partyAreasChanged()
  }
  return (
    <Section title={t('Mainland or zone')} note={t(NOTE)}>
      <Choice {...{ now, busy: m.busy, choose }} />
    </Section>
  )
}
