'use client'

import { useMemo } from 'react'
import { useT } from '@/infra/i18n/client'
import { createClient } from '@/infra/supabase/client'
import { rowsOf, unread } from '@/shared/lib/answers'
import { INCOTERMS, incotermWarning } from '@/shared/lib/incoterms'
import { modesOf } from '@/shared/lib/loadTypes'
import { Btn, C, Field } from '@/shared/ui/kit'
import PortPicker, { type PortSearch } from '@/shared/ui/PortPicker'
import { partyFilingPlaces } from '../../data/partners'
import {
  hasPorts,
  isInbound,
  KIND_NAME,
  sidesOf,
  siteText,
  withKind,
  type RouteForm as Form,
  type RouteSite,
  type UsualRoutes,
} from '../../lib/usualRoutes'
import { select } from '../partnersShared'

type Choice = { value: string; label: string }
type PickProps = { label: string; required?: boolean; value: string; list: Choice[]; set: (v: string) => void }
function Pick({ label, required, value, list, set }: PickProps) {
  return (
    <Field label={label} required={required}>
      <select
        aria-label={label}
        value={value}
        onChange={e => set(e.target.value)}
        style={{ ...select, width: '100%', boxSizing: 'border-box' }}
      >
        <option value="">—</option>
        {list.map(x => (
          <option key={x.value} value={x.value} translate="no">
            {x.label}
          </option>
        ))}
      </select>
    </Field>
  )
}

type Place = { code: string; name: string; country: string; country_name: string | null; office_code: string | null }
/** Where the declarations with this organization can be filed; the places of the own organization stand first */
const filingFor =
  (rel: string, inbound: boolean): PortSearch =>
  async (q, limit) => {
    const answer = await partyFilingPlaces(createClient(), { p_rel: rel, p_inbound: inbound, p_q: q, p_limit: limit })
    const list = rowsOf<Place>(answer.data).map(p => ({
      ...{ code: p.code, name: p.name, country: p.country },
      ...{ country_name: p.country_name || p.country, kind: p.office_code || '' },
    }))
    return { list, why: unread(answer) }
  }

type Set = (change: Partial<Form>) => void
function Ports({ rel, form, set }: { rel: string; form: Form; set: Set }) {
  const t = useT()
  const inbound = isInbound(form.module)
  const filing = useMemo(() => filingFor(rel, inbound), [rel, inbound])
  return (
    <>
      <Field label={t('PORT OF LOADING (POL)')}>
        <PortPicker value={form.pol} onChange={pol => set({ pol })} />
      </Field>
      <Field label={t('PORT OF TRANSIT (POT)')}>
        <PortPicker value={form.pot} onChange={pot => set({ pot })} />
      </Field>
      <Field label={t('PORT OF DISCHARGE (POD)')}>
        <PortPicker value={form.pod} onChange={pod => set({ pod })} />
      </Field>
      <Field label={t('PORT OF FILING (POF)')}>
        <PortPicker
          value={form.pof}
          onChange={pof => set({ pof })}
          search={filing}
          placeholder={t('Search by name, code, country or customs office')}
        />
      </Field>
    </>
  )
}

const sites = (list: RouteSite[]) => list.map(s => ({ value: s.id, label: siteText(s) }))

type Props = { rel: string; all: UsualRoutes; form: Form; busy: boolean }
type Acts = { setForm: (form: Form | null) => void; onSave: () => void }
/** The boxes of one usual route. Only the kind of shipment and the mode of transport are needed. */
export function RouteForm({ rel, all, form, busy, setForm, onSave }: Props & Acts) {
  const t = useT()
  const set: Set = change => setForm({ ...form, ...change })
  const [from, to] = sidesOf(all, form.module)
  const warning = incotermWarning(form.incoterm, form.mot)
  return (
    <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: 12, marginBottom: 10 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
        <Pick
          {...{ label: t('KIND OF SHIPMENT'), required: true, value: form.module }}
          list={all.kinds.map(k => ({ value: k, label: `${k} · ${t(KIND_NAME[k])}` }))}
          set={kind => kind && setForm(withKind(form, kind))}
        />
        <Pick
          {...{ label: t('INCOTERM'), value: form.incoterm, list: INCOTERMS.map(i => ({ value: i, label: i })) }}
          set={incoterm => set({ incoterm })}
        />
        <Pick
          {...{ label: t('MODE OF TRANSPORT (MOT)'), required: true, value: form.mot }}
          list={modesOf(form.module).map(m => ({ value: m.code, label: t(m.label) }))}
          set={mot => set({ mot })}
        />
        <Pick
          {...{ label: t('ORIGIN FACILITY (OFC)'), value: form.origin, list: sites(from) }}
          set={origin => set({ origin })}
        />
        {hasPorts(form.module) && <Ports {...{ rel, form, set }} />}
        <Pick
          {...{ label: t('DESTINATION FACILITY (DFC)'), value: form.destination, list: sites(to) }}
          set={destination => set({ destination })}
        />
      </div>
      {warning && (
        <div role="status" style={{ fontSize: 12, color: C.orange, marginTop: 10 }}>
          {t(warning)}
        </div>
      )}
      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', marginTop: 12 }}>
        <Btn small variant="ghost" color={C.sec} onClick={() => setForm(null)}>
          {t('Cancel')}
        </Btn>
        <Btn small disabled={busy || !form.mot} onClick={onSave}>
          {t('Save')}
        </Btn>
      </div>
    </div>
  )
}
