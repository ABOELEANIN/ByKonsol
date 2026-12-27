'use client'

import { useCallback, useEffect, useState } from 'react'
import { useT } from '@/infra/i18n/client'
import { recordOf, unread } from '@/shared/lib/answers'
import { modesOf } from '@/shared/lib/loadTypes'
import { Btn, C } from '@/shared/ui/kit'
import { LoadSign } from '@/shared/ui/LoadSign'
import { providerModes, saveCarrierModes, saveProviderModes } from '../../data/partners'
import { meta, Section } from '../partnersShared'
import type { PartnerModel } from '../usePartner'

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

type BoxProps = { ticked: string[]; set: (modes: string[]) => void }
function Boxes({ ticked, set }: BoxProps) {
  const t = useT()
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '6px 16px' }}>
      {ALL.map(m => (
        <label key={m.code} style={{ display: 'flex', gap: 8, fontSize: 13, color: C.text, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={ticked.includes(m.code)}
            onChange={e => set(e.target.checked ? [...ticked, m.code] : ticked.filter(x => x !== m.code))}
          />
          <LoadSign load={m.code} /> <span>{t(m.label)}</span>
        </label>
      ))}
    </div>
  )
}

type PartProps = {
  m: PartnerModel
  may: boolean
  now: string[]
  words: { title: string; note: string; none: string }
  save: (modes: string[]) => ReturnType<typeof saveProviderModes>
}
function Part({ m, may, now, words, save }: PartProps) {
  const t = useT()
  const [form, setForm] = useState<string[] | null>(null)
  const names = ALL.filter(x => now.includes(x.code)).map(x => t(x.label))
  return (
    <Section
      title={`${t(words.title)} · ${now.length}`}
      note={t(words.note)}
      right={
        may && !form ? (
          <Btn small variant="ghost" color={C.blue} onClick={() => setForm(now)}>
            {t('Edit')}
          </Btn>
        ) : undefined
      }
    >
      {form ? (
        <>
          <Boxes ticked={form} set={setForm} />
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <Btn small disabled={m.busy} onClick={async () => (await m.run(() => save(form))) && setForm(null)}>
              {t('Save')}
            </Btn>
            <Btn small variant="ghost" disabled={m.busy} onClick={() => setForm(null)}>
              {t('Cancel')}
            </Btn>
          </div>
        </>
      ) : (
        <div style={meta}>{names.join(', ') || t(words.none)}</div>
      )}
    </Section>
  )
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
  const args = (p_modes: string[]) => ({ p_rel: m.d.relationship.id, p_modes })
  return (
    <>
      <Part m={m} may={all.may} now={all.modes} words={QUOTES} save={x => saveProviderModes(m.supabase, args(x))} />
      <Part m={m} may={all.may} now={all.carrier} words={CARRIER} save={x => saveCarrierModes(m.supabase, args(x))} />
    </>
  )
}
