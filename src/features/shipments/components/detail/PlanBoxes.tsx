'use client'
import Link from '@/shared/lib/nav'
import { useMemo } from 'react'
import { createClient } from '@/infra/supabase/client'
import { rowsOf, unread } from '@/shared/lib/answers'
import { modesOf } from '@/shared/lib/loadTypes'
import PortPicker, { type PortSearch } from '@/shared/ui/PortPicker'
import { Tick } from '@/shared/ui/register'
import { filingPlaces } from '../../data/shipments'
import { modeInto, routeInto, siteLabel, type PlanForm, type PlanSite, type ShipmentPlan } from '../../lib/plan'
import { box, Field, wide } from './fields'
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

type SiteProps = {
  label: string
  org: string | null
  party: 'Vendor' | 'Customer' | null
  sites: PlanSite[]
  value: string
}
const NONE = {
  Vendor: 'The vendor has no facility in the country of origin yet.',
  Customer: 'The customer has no facility in the country of destination yet.',
}
/** The facilities of one side: of the vendor or customer (party), or of the organization itself (docs/adr/0048). A missing one is
 *  added where the facilities of that side are kept. */
function SiteBox({ label, org, party, sites, value, set }: SiteProps & { set: (id: string) => void }) {
  const add = party ? `/external-organizations?q=${encodeURIComponent(org ?? '')}` : '/admin/locations'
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
        {party && (
          <>
            <span>{party}</span>
            {' · '}
          </>
        )}
        <span translate="no">{org || '—'}</span>
      </span>
      {party && !sites.length && (
        <span style={{ fontFamily: font, fontSize: 12, color: 'var(--byk-dim)' }}>{NONE[party]}</span>
      )}
      <Link href={add} style={{ fontFamily: font, fontSize: 12, color: '#129AF1', textDecoration: 'underline' }}>
        Add a facility
      </Link>
    </div>
  )
}

const routeLabel = (r: ShipmentPlan['routes'][number]) =>
  [r.mot, r.pol && r.pod && [r.pol, r.pot, r.pod].filter(Boolean).join(' → ')].filter(Boolean).join(' · ')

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
    <div style={wide(260)}>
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
    </div>
  )
}

type Props = { shipmentId: string; plan: ShipmentPlan; form: PlanForm; set: Set }
/** The boxes of THE MOVEMENT: the mode and the two facilities, then the ports in the order the goods move */
export function PlanBoxes({ shipmentId, plan, form, set }: Props) {
  return (
    <>
      <SavedRoutes {...{ plan, form, set }} />
      <div style={wide(340)}>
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
          {...{ label: 'ORIGIN FACILITY (OFC)', org: plan.from, party: plan.inbound ? 'Vendor' : null }}
          {...{ sites: plan.origins, value: form.origin, set: v => set('origin', v) }}
        />
        <SiteBox
          {...{ label: 'DESTINATION FACILITY (DFC)', org: plan.to, party: plan.inbound ? null : 'Customer' }}
          {...{ sites: plan.destinations, value: form.destination, set: v => set('destination', v) }}
        />
      </div>
      {plan.abroad && <Ports {...{ shipmentId, form, set }} />}
      <div>
        <Tick on={!!form.keep} set={on => set('keep', on ? 'yes' : '')}>
          {plan.inbound ? 'Save as the usual route of this vendor' : 'Save as the usual route of this customer'}
        </Tick>
      </div>
    </>
  )
}
