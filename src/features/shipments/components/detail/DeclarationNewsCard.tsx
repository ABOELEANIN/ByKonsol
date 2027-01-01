'use client'
import { fieldName, placeOf, type DeclarationNews } from '../../lib/customsCodes'
import { PlanFrame } from './EditCard'
import { Moment, Shown } from './fields'
import { font } from './look'

const text: React.CSSProperties = { fontFamily: font, fontSize: 13, color: 'var(--byk-text)' }
const row: React.CSSProperties = {
  ...{ ...text, display: 'flex', flexWrap: 'wrap', gap: '4px 14px', padding: '8px 0' },
  ...{ borderBottom: '1px solid var(--byk-border)' },
}
const name: React.CSSProperties = { ...text, fontSize: 12, fontWeight: 700, margin: '14px 0 4px' }

/** Where a declaration says something else than its shipment, and what Logistics changed after it */
export default function DeclarationNewsCard({ news }: { news: DeclarationNews | null }) {
  if (!news || (!news.now.length && !news.changes.length)) return null
  return (
    <PlanFrame id="shipment-declaration-news" title="DECLARATION AND SHIPMENT">
      <h3 style={name}>WHAT DIFFERS NOW: DECLARED / ON THE SHIPMENT</h3>
      {!news.now.length && <div style={text}>The declarations agree with the shipment.</div>}
      {news.now.map(n => (
        <div key={`${placeOf(n)} ${n.field}`} style={row}>
          <Shown value={placeOf(n)} />
          <span>{fieldName(n.field)}</span>
          <Shown value={`${n.declared ?? '—'} / ${n.shipment}`} />
          <span style={{ color: n.draft ? 'var(--byk-dim)' : '#F59E0B' }}>
            {n.draft ? 'The draft keeps what Customs wrote' : 'At customs: it changes only with an accepted correction'}
          </span>
        </div>
      ))}
      {news.changes.length > 0 && <h3 style={name}>CHANGED ON THE SHIPMENT AFTER THE DECLARATION</h3>}
      {news.changes.map(c => (
        <div key={`${c.at} ${placeOf(c)} ${c.field}`} style={row}>
          <Moment at={c.at} />
          <Shown value={placeOf(c)} />
          <span>{fieldName(c.field)}</span>
          <Shown value={`${c.before ?? '—'} / ${c.after}`} />
          <span>{c.followed ? 'The draft followed' : 'Customs was told'}</span>
          <Shown value={c.by ?? ''} />
        </div>
      ))}
    </PlanFrame>
  )
}
