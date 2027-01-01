import { useVehicles } from '@/shared/ui/VehicleName'
import { fitOf, type Fit, type Measure } from '../../lib/fit'
import type { RequestFacts } from '../../lib/load'
import { font } from '../detail/look'
import { dim } from '../detail/TenderRates'
import { cell, GOOD, List } from './parts'

const AMBER = '#D97706'
const figure = (n: number | null, unit: string) =>
  n === null ? '—' : `${n.toLocaleString('en-US', { maximumFractionDigits: 1 })} ${unit}`

/** What stands in the way, or that nothing does */
function Words({ kg, m3 }: Fit) {
  const fits = (m: Measure) => m.goods !== null && m.carries !== null && !m.over
  return (
    <>
      {kg.over && <p>The goods are heavier than the payload of this equipment.</p>}
      {m3.over && <p>The goods are larger than the cargo space of this equipment.</p>}
      {kg.goods === null && <p>A shipping request has no weight.</p>}
      {m3.goods === null && <p>A shipping request has no volume.</p>}
      {kg.carries === null && <p>The payload of this equipment is missing.</p>}
      {m3.carries === null && <p>The volume of this equipment is missing. Compare the cargo space with the goods.</p>}
      {fits(kg) && fits(m3) && <p style={{ color: GOOD }}>The goods fit by weight and by volume.</p>}
    </>
  )
}

/** The weight and the volume of the goods beside what the chosen equipment carries, and how many of it they need.
 *  Advice only: whoever plans may take more, and nothing is refused (docs/adr/0128). */
export function FitAdvice({
  requests,
  used,
}: {
  requests: RequestFacts[]
  used: { code: string; qty: string | number }[]
}) {
  const { all } = useVehicles()
  const fit = fitOf(all, requests, used)
  if (!fit) return null
  const row = (name: React.ReactNode, kg: string, m3: string, over = false) => (
    <tr>
      <td style={cell}>{name}</td>
      <td translate="no" style={{ ...cell, whiteSpace: 'nowrap', color: over && fit.kg.over ? AMBER : cell.color }}>
        {kg}
      </td>
      <td translate="no" style={{ ...cell, whiteSpace: 'nowrap', color: over && fit.m3.over ? AMBER : cell.color }}>
        {m3}
      </td>
    </tr>
  )
  return (
    <div role="status" aria-label="WEIGHT AND VOLUME" style={{ marginTop: 16 }}>
      <List heads={['WEIGHT AND VOLUME', 'WEIGHT', 'VOLUME']}>
        {row(<span>Goods</span>, figure(fit.kg.goods, 'kg'), figure(fit.m3.goods, 'm³'))}
        {row(<span>This equipment carries</span>, figure(fit.kg.carries, 'kg'), figure(fit.m3.carries, 'm³'), true)}
        {fit.only &&
          row(
            <>
              <span>Needed for the goods</span> <span translate="no">{fit.only}</span>
            </>,
            fit.kg.needs === null ? '—' : String(fit.kg.needs),
            fit.m3.needs === null ? '—' : String(fit.m3.needs),
          )}
      </List>
      <div style={{ fontFamily: font, fontSize: 13, color: AMBER, display: 'grid', gap: 4, margin: '10px 0' }}>
        <Words {...fit} />
      </div>
      <p style={dim}>
        This is advice. The Logistics team decides how many to request, for example more for goods that cannot be
        stacked.
      </p>
    </div>
  )
}
