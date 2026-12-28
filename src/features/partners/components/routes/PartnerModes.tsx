'use client'

import { useCallback, useEffect, useState } from 'react'
import { useT } from '@/infra/i18n/client'
import { recordOf, unread } from '@/shared/lib/answers'
import { modesOf } from '@/shared/lib/loadTypes'
import { LoadSign } from '@/shared/ui/LoadSign'
import { providerModes, saveCarrierModes, saveProviderModes } from '../../data/partners'
import { Section } from '../partnersShared'
import type { PartnerModel } from '../usePartner'
import { TickedPart } from './TickedPart'

/** public.fn_provider_modes; provider: a logistics provider, carrier or customs broker; carrier: the modes it is approved for */
type Modes = { may: boolean; provider: boolean; modes: string[]; carrier: string[] }
const ALL = [...modesOf('FIN'), ...modesOf('LIN')]

/** Read again when the roles of the organization change */
function useModes({ supabase, d }: PartnerModel) {
  const [all, setAll] = useState<Modes | null>(null)
  const [why, setWhy] = useState('')
  const rel = d.relationship.id
  const load = useCallback(async () => {
    const answer = await providerModes(supabase, { p_rel: rel })
    setWhy(unread(answer))
    setAll(recordOf<Modes>(answer.data) ?? null)
  }, [supabase, rel])
  useEffect(() => {
    load()
  }, [load, d])
  return { all, why }
}

const QUOTES = {
  title: 'Modes of transport',
  note: 'A tender lists the service providers that work with the mode of transport of the shipment.',
  none: 'Its modes of transport are not set yet',
}
const CARRIER = {
  title: 'Approved carrier (2PL)',
  note: 'The Logistics team approves a carrier for each mode of transport. Only approved carriers can be offered in a tender.',
  none: 'Not approved as a carrier',
}

/** What a service provider does: the modes it quotes for (docs/adr/0039), and those it is an approved carrier for (docs/adr/0040). */
export default function PartnerModes({ m }: { m: PartnerModel }) {
  const t = useT()
  const { all, why } = useModes(m)
  if (why)
    return (
      <Section title={t('Modes of transport')}>
        <span role="alert">{why}</span>
      </Section>
    )
  if (!all?.provider) return null
  const choices = ALL.map(x => ({ code: x.code, label: t(x.label), sign: <LoadSign load={x.code} /> }))
  const part = { m, may: all.may, choices }
  const args = (p_modes: string[]) => ({ p_rel: m.d.relationship.id, p_modes })
  return (
    <>
      <TickedPart {...part} now={all.modes} words={QUOTES} save={x => saveProviderModes(m.supabase, args(x))} />
      <TickedPart {...part} now={all.carrier} words={CARRIER} save={x => saveCarrierModes(m.supabase, args(x))} />
    </>
  )
}
