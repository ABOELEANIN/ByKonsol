'use client'
import Link from '@/shared/lib/nav'
import { CUSTODY, settles, type Chances } from '../../lib/exportChances'
import { PlanFrame } from './EditCard'
import { Day, Field, Shown, wide } from './fields'
import { font } from './look'

const text: React.CSSProperties = { fontFamily: font, fontSize: 13, color: 'var(--byk-text)' }
const row: React.CSSProperties = {
  ...{ ...text, display: 'flex', flexWrap: 'wrap', gap: '4px 14px', padding: '8px 0' },
  ...{ borderBottom: '1px solid var(--byk-border)' },
}
const link: React.CSSProperties = { ...text, color: '#129AF1', display: 'inline-block', marginTop: 12 }
const name: React.CSSProperties = { ...text, fontSize: 12, fontWeight: 700, margin: '14px 0 4px' }

function Goods({ c }: { c: Chances }) {
  return c.goods.map(g => (
    <div key={`${g.item} ${g.uom}`} style={row}>
      <span style={{ flex: '1 1 220px' }}>
        <Shown value={[g.item, g.name].filter(Boolean).join(' · ')} />
      </span>
      {g.origin.map(o => (
        <span key={o.scheme} style={{ display: 'inline-flex', gap: 6 }}>
          <Shown value={o.scheme} />
          <span style={{ color: o.ok ? '#22C55E' : '#F59E0B' }}>{o.ok ? 'Qualifies' : 'Does not qualify'}</span>
          <Day at={o.on} />
        </span>
      ))}
      {!g.origin.length && <span style={{ color: 'var(--byk-dim)' }}>The origin is not checked yet</span>}
      {!g.recipe && (
        <span style={{ color: 'var(--byk-dim)' }}>Without a recipe: only these goods themselves count</span>
      )}
    </div>
  ))
}

function Settles({ c }: { c: Chances }) {
  if (!c.settle.length)
    return (
      <div style={{ ...text, color: 'var(--byk-dim)' }}>No open temporary admission or drawback goods are in it.</div>
    )
  return c.settle.map(s => (
    <div key={`${s.item} ${s.regime}`} style={row}>
      <span style={{ flex: '1 1 220px' }}>
        <Shown value={[s.item, s.name].filter(Boolean).join(' · ')} />
      </span>
      <span>{CUSTODY[s.regime]}</span>
      <Shown value={`${settles(s)} / ${s.have} ${s.uom ?? ''}`} />
      {s.last_day && <Day at={s.last_day} />}
    </div>
  ))
}

/** Before the papers of an export: which agreement fits, and which open customs goods it can settle */
export default function ExportChancesCard({ chances: c }: { chances: Chances | null }) {
  if (!c) return null
  return (
    <PlanFrame id="shipment-export-chances" title="WHAT THIS EXPORT CAN DO">
      <div className="byk-kpi" style={wide(220)}>
        <Field shown label="COUNTRY">
          <Shown value={c.country ?? ''} />
        </Field>
        <Field shown label="TRADE AGREEMENT">
          <Shown value={c.agreement ?? ''} />
        </Field>
      </div>
      {!c.agreement && <div style={text}>No trade agreement with this country is known.</div>}
      <h3 style={name}>ORIGIN OF THE GOODS</h3>
      <Goods c={c} />
      <h3 style={name}>OPEN CUSTOMS GOODS IT CAN SETTLE: USED / THERE, AND THE LAST DAY</h3>
      <Settles c={c} />
      <Link href="/customs/origin" style={link}>
        CHECK THE ORIGIN
      </Link>
    </PlanFrame>
  )
}
