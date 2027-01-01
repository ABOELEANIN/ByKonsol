'use client'
import Link from '@/shared/lib/nav'
import { createClient } from '@/infra/supabase/client'
import { regimeWords } from '@/shared/lib/regimes'
import { askCustomsOption } from '../../data/shipments'
import { customsOptions } from '../../data/pages'
import { choosable, needsReason, STATES, whyOf, type CustomsOptions, type Option } from '../../lib/customsOptions'
import { EditCard } from './EditCard'
import { box, Field, Shown, wide } from './fields'
import { font } from './look'

type Form = { regime: string; reason: string }
const COLORS = { FITS: '#22C55E', APPROVAL: '#F59E0B', OUT: 'var(--byk-dim)' }
const text: React.CSSProperties = { fontFamily: font, fontSize: 13, color: 'var(--byk-text)' }

function Line({ o, proposed }: { o: Option; proposed: boolean }) {
  return (
    <li style={{ ...text, borderBottom: '1px solid var(--byk-border)', padding: '8px 0' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px' }}>
        <span style={{ flex: '1 1 240px', fontWeight: proposed ? 700 : 400 }}>{regimeWords(o.regime)}</span>
        {proposed && <span>Proposed by the app</span>}
        <span style={{ color: COLORS[o.state], fontWeight: 600 }}>{STATES[o.state]}</span>
      </div>
      {whyOf(o).map(w => (
        <div key={w} style={{ color: 'var(--byk-dim)', fontSize: 12 }}>
          {w}
        </div>
      ))}
    </li>
  )
}
function View({ c }: { c: CustomsOptions }) {
  return (
    <>
      <div className="byk-kpi" style={wide(220)}>
        <Field shown label={c.asked ? 'LOGISTICS ASKED FOR' : 'PROPOSED BY THE APP'}>
          <Shown words value={regimeWords(c.asked?.regime ?? c.proposed)} />
        </Field>
        {c.asked && (
          <Field shown label="REASON">
            <Shown words value={[c.asked.why, c.asked.on, c.asked.by].filter(Boolean).join(' · ')} />
          </Field>
        )}
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {c.options.map(o => (
          <Line key={o.regime} o={o} proposed={o.regime === c.proposed} />
        ))}
      </ul>
      {c.registers.map(r => (
        <div key={r.code} role="status" style={{ ...text, marginTop: 10 }}>
          <span translate="no">{[r.code, r.until].filter(Boolean).join(' · ')}</span>{' '}
          <span>
            {r.until
              ? 'The registration with this authority has expired.'
              : 'The registration with this authority is missing in the customs profile.'}
          </span>
        </div>
      ))}
      <Link
        href="/customs/files?tab=PROFILE"
        style={{ ...text, color: '#129AF1', display: 'inline-block', marginTop: 12 }}
      >
        CUSTOMS PROFILE
      </Link>
    </>
  )
}
function Boxes({ c, form, set }: { c: CustomsOptions; form: Form; set: (key: keyof Form, value: string) => void }) {
  return (
    <div style={wide(280)}>
      <Field label="CUSTOMS REGIME">
        <select style={box} value={form.regime} onChange={e => set('regime', e.target.value)}>
          <option value="">As the app proposes</option>
          {choosable(c).map(o => (
            <option key={o.regime} value={o.regime}>
              {regimeWords(o.regime)}
            </option>
          ))}
        </select>
      </Field>
      {form.regime && (
        <Field label={needsReason(c, form.regime) ? 'REASON *' : 'REASON'}>
          <input style={box} value={form.reason} maxLength={1000} onChange={e => set('reason', e.target.value)} />
        </Field>
      )}
    </div>
  )
}

/** STEP 3: the customs regimes this shipment can use, and the one Logistics asks for */
export default function CustomsOptionsCard({
  shipmentId,
  options,
}: {
  shipmentId: string
  options: CustomsOptions | null
}) {
  if (!options) return null
  return (
    <EditCard<CustomsOptions, Form>
      id="shipment-customs-options"
      title="CUSTOMS OPTIONS"
      note="The choice of Customs on the customs file counts. This one tells Customs what Logistics needs."
      first={options}
      may={options.may}
      formOf={c => ({ regime: c.asked?.regime ?? '', reason: c.asked?.why ?? '' })}
      view={c => <View c={c} />}
      boxes={(form, set) => <Boxes c={options} form={form} set={set} />}
      save={async form => {
        const db = createClient()
        const { error } = await askCustomsOption(db, { shipment: shipmentId, ...form })
        return error ? { data: null, error } : customsOptions(db, shipmentId)
      }}
    />
  )
}
