'use client'
import Link from 'next/link'
import { useMemo } from 'react'
import { createClient } from '@/infra/supabase/client'
import { rowsOf, unread } from '@/shared/lib/answers'
import { incotermWarning } from '@/shared/lib/incoterms'
import { modesOf } from '@/shared/lib/loadTypes'
import PortPicker, { type PortSearch } from '@/shared/ui/PortPicker'
import { Tick } from '@/shared/ui/register'
import { filingPlaces } from '../../data/shipments'
import { modeInto, routeInto, siteLabel, type PlanForm, type PlanSite, type ShipmentPlan } from '../../lib/plan'
import { box, Field, grid } from './fields'
import { font } from './look'

type Set = (key: keyof PlanForm, value: string) => void
type Place = { code: string; name: string; country: string; country_name: string | null; office_code: string | null }

/** Where the declaration of this shipment can be filed; the places of the organization stand first */
const filingFor =
  (shipment: string): PortSearch =>
  async (q, limit) => {
    const answer = await filingPlaces(createClient(), { p_shipment: shipment, p_q: q, p_limit: limit })
    const list = rowsOf<Place>(answer.data).map(p => ({
      ...{ code: p.code, name: p.name, country: p.country },
      ...{ country_name: p.country_name || p.country, kind: p.office_code || '' },
    }))
    return { list, why: unread(answer) }
  }

type SiteProps = { label: string; org: string | null; own: boolean; sites: PlanSite[]; value: string }
/** The facilities of one side; a missing one is added where the facilities of that organization are kept */
function SiteBox({ label, org, own, sites, value, set }: SiteProps & { set: (id: string) => void }) {
  const add = own ? '/admin/locations' : `/external-organizations?q=${encodeURIComponent(org ?? '')}`
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
      <Field label={label}>
        <select style={box} value={value} onChange={e => set(e.target.value)}>
          <option value="">—</option>
          {sites.map(s => (
            <option key={s.id} value={s.id} translate="no">
              {siteLabel(s)}
            </option>
          ))}
        </select>
      </Field>
      <span style={{ fontFamily: font, fontSize: 12, color: 'var(--byk-dim)' }}>
        <span translate="no">{org || '—'}</span>{' '}
        <Link href={add} style={{ color: '#129AF1', textDecoration: 'underline' }}>
          Add a facility
        </Link>
      </span>
    </div>
  )
}

const routeLabel = (r: ShipmentPlan['routes'][number]) =>
  [r.incoterm, r.mot, r.pol && r.pod && [r.pol, r.pot, r.pod].filter(Boolean).join(' → ')].filter(Boolean).join(' · ')

/** The routes that were saved for this vendor or customer: one of them fills all the boxes */
function SavedRoutes({ plan, form, set }: { plan: ShipmentPlan; form: PlanForm; set: Set }) {
  if (!plan.routes.length) return null
  const choose = (at: string) => {
    set('route', at)
    const route = plan.routes[Number(at || -1)]
    if (route) routeInto(route).forEach(([k, v]) => set(k, v))
  }
  return (
    <div style={{ marginBottom: 16, maxWidth: 420 }}>
      <Field label={plan.inbound ? 'SAVED ROUTE OF THE VENDOR' : 'SAVED ROUTE OF THE CUSTOMER'}>
        <select style={box} value={form.route} onChange={e => choose(e.target.value)}>
          <option value="">—</option>
          {plan.routes.map((r, i) => (
            <option key={i} value={i} translate="no">
              {routeLabel(r)}
            </option>
          ))}
        </select>
      </Field>
    </div>
  )
}

function Ports({ shipmentId, form, set }: { shipmentId: string; form: PlanForm; set: Set }) {
  const filing = useMemo(() => filingFor(shipmentId), [shipmentId])
  return (
    <>
      <Field label="PORT OF LOADING (POL)">
        <PortPicker value={form.pol} onChange={v => set('pol', v)} />
      </Field>
      <Field label="PORT OF TRANSIT (POT)">
        <PortPicker value={form.pot} onChange={v => set('pot', v)} />
      </Field>
      <Field label="PORT OF DISCHARGE (POD)">
        <PortPicker value={form.pod} onChange={v => set('pod', v)} />
      </Field>
      <Field label="PORT OF FILING (POF)">
        <PortPicker
          value={form.pof}
          onChange={v => set('pof', v)}
          search={filing}
          placeholder="Search by name, code, country or customs office"
        />
      </Field>
    </>
  )
}

type Props = { shipmentId: string; plan: ShipmentPlan; form: PlanForm; set: Set }
/** The boxes of THE PLAN, in the order the goods move */
export function PlanBoxes({ shipmentId, plan, form, set }: Props) {
  const warning = incotermWarning(plan.incoterm?.code ?? '', form.mot)
  return (
    <>
      <SavedRoutes {...{ plan, form, set }} />
      <div style={grid}>
        <Field label="MODE OF TRANSPORT (MOT)">
          <select
            style={box}
            value={form.mot}
            onChange={e => modeInto(plan, form, e.target.value).forEach(([k, v]) => set(k, v))}
          >
            <option value="">—</option>
            {modesOf(plan.module).map(m => (
              <option key={m.code} value={m.code}>
                {m.label}
              </option>
            ))}
          </select>
        </Field>
        <SiteBox
          {...{ label: 'ORIGIN FACILITY (OFC)', org: plan.from, own: !plan.inbound }}
          {...{ sites: plan.origins, value: form.origin, set: v => set('origin', v) }}
        />
        {plan.abroad && <Ports {...{ shipmentId, form, set }} />}
        <SiteBox
          {...{ label: 'DESTINATION FACILITY (DFC)', org: plan.to, own: plan.inbound }}
          {...{ sites: plan.destinations, value: form.destination, set: v => set('destination', v) }}
        />
      </div>
      {warning && (
        <div role="status" style={{ fontFamily: font, fontSize: 13, color: '#F97316', marginTop: 12 }}>
          {warning}
        </div>
      )}
      <div style={{ marginTop: 14 }}>
        <Tick on={!!form.keep} set={on => set('keep', on ? 'yes' : '')}>
          {plan.inbound ? 'Save as the usual route of this vendor' : 'Save as the usual route of this customer'}
        </Tick>
      </div>
    </>
  )
}
