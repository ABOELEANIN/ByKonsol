'use client'

import { useCallback, useEffect, useState } from 'react'
import { useT } from '@/infra/i18n/client'
import { recordOf, unread } from '@/shared/lib/answers'
import { modesOf } from '@/shared/lib/loadTypes'
import { Btn, C } from '@/shared/ui/kit'
import { providerModes, saveProviderModes } from '../../data/partners'
import { meta, Section } from '../partnersShared'
import type { PartnerModel } from '../usePartner'

/** public.fn_provider_modes; provider: a logistics provider, carrier or customs broker */
type Modes = { may: boolean; provider: boolean; modes: string[] }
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
          {t(m.label)}
        </label>
      ))}
    </div>
  )
}

/** MODES OF TRANSPORT of a service provider: a tender offers only those that fit the shipment (docs/adr/0039). */
export default function PartnerModes({ m }: { m: PartnerModel }) {
  const t = useT()
  const { all, why } = useModes(m)
  const [form, setForm] = useState<string[] | null>(null)
  if (why)
    return (
      <Section title={t('Modes of transport')}>
        <span role="alert">{why}</span>
      </Section>
    )
  if (!all?.provider) return null
  const save = async () => {
    const args = { p_rel: m.d.relationship.id, p_modes: form ?? [] }
    if (await m.run(() => saveProviderModes(m.supabase, args))) setForm(null)
  }
  const names = ALL.filter(x => all.modes.includes(x.code)).map(x => t(x.label))
  return (
    <Section
      title={`${t('Modes of transport')} · ${all.modes.length}`}
      note={t('A tender lists the service providers that work with the mode of transport of the shipment.')}
      right={
        all.may && !form ? (
          <Btn small variant="ghost" color={C.blue} onClick={() => setForm(all.modes)}>
            {t('Edit')}
          </Btn>
        ) : undefined
      }
    >
      {form ? (
        <>
          <Boxes ticked={form} set={setForm} />
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <Btn small disabled={m.busy} onClick={save}>
              {t('Save')}
            </Btn>
            <Btn small variant="ghost" disabled={m.busy} onClick={() => setForm(null)}>
              {t('Cancel')}
            </Btn>
          </div>
        </>
      ) : (
        <div style={meta}>{names.join(', ') || t('Its modes of transport are not set yet')}</div>
      )}
    </Section>
  )
}
