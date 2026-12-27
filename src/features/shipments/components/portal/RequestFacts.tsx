'use client'
import { modesOf } from '@/shared/lib/loadTypes'
import { LoadSign } from '@/shared/ui/LoadSign'
import type { MyTender } from '../../lib/quote'
import { Field, grid, Moment, Shown } from '../detail/fields'

const POINT: Record<string, string> = {
  OFC: 'ORIGIN FACILITY (OFC)',
  POL: 'PORT OF LOADING (POL)',
  POT: 'PORT OF TRANSIT (POT)',
  POD: 'PORT OF DISCHARGE (POD)',
  POF: 'PORT OF FILING (POF)',
  DFC: 'DESTINATION FACILITY (DFC)',
}
const CARGO = [
  ['kg', 'GROSS WEIGHT (KG)'],
  ['m3', 'VOLUME (CBM)'],
  ['packages', 'PACKAGES'],
  ['containers', 'CONTAINERS'],
  ['size', 'CONTAINER SIZE'],
] as const

/** What a price needs: the way, the goods, and until when to answer */
export function RequestFacts({ request: r }: { request: MyTender }) {
  const cargo = CARGO.flatMap(([k, label]) => (r.cargo?.[k] ? [[label, String(r.cargo[k])]] : []))
  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div className="byk-kpi" style={grid}>
        <Field shown label="FROM">
          <Shown value={r.from} />
        </Field>
        <Field shown label="ANSWER UNTIL">
          <Moment at={r.due} />
        </Field>
        <Field shown label="MODE OF TRANSPORT">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <LoadSign load={r.mot} size={30} />
            <Shown words value={modesOf(r.module).find(m => m.code === r.mot)?.label ?? r.mot} />
          </span>
        </Field>
        <Field shown label="INCOTERM">
          <Shown value={r.incoterm ?? ''} />
        </Field>
      </div>
      <div className="byk-kpi" style={grid}>
        {r.route.map(x => (
          <Field key={x.point} shown label={POINT[x.point] ?? x.point}>
            <Shown value={x.place} />
          </Field>
        ))}
      </div>
      <div className="byk-kpi" style={grid}>
        <Field shown label="GOODS">
          {r.goods.map((g, i) => (
            <Shown key={i} value={[g.name, [g.qty, g.uom].filter(Boolean).join(' ')].join(' · ')} />
          ))}
        </Field>
        {cargo.map(([label, value]) => (
          <Field key={label} shown label={label ?? ''}>
            <Shown value={value ?? ''} />
          </Field>
        ))}
      </div>
    </div>
  )
}
