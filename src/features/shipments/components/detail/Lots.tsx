'use client'
// The lots of one line at the warehouse (docs/adr/0085): which ones are loaded, and which ones came in.
import { sumOf, toName, type StockLot, type WarehouseForm, type WarehouseLine } from '../../lib/next'
import { box, Day, Field, Shown } from './fields'
import { font } from './look'

const whole: React.CSSProperties = { gridColumn: '1 / -1', fontFamily: font, fontSize: 13, color: 'var(--byk-text)' }
export const lotRow: React.CSSProperties = {
  ...{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px 16px' },
  ...{ alignItems: 'end', paddingBlock: 8, paddingInlineStart: 14, borderInlineStart: '3px solid var(--byk-border)' },
}
export function Hinted({ text, alarm }: { text: string; alarm?: boolean }) {
  return <div style={{ ...whole, color: alarm ? '#F97316' : 'var(--byk-sub)', padding: '6px 0' }}>{text}</div>
}

function LotToLoad({ l, uom, value, set }: { l: StockLot; uom: string; value: string; set: (v: string) => void }) {
  return (
    <div style={{ ...lotRow, gridColumn: '1 / -1' }}>
      <Field shown label="LOT NUMBER">
        <Shown value={l.lot} />
      </Field>
      <Field shown label="RECEIVED">
        <Day at={l.day} />
      </Field>
      <Field shown label={l.held === undefined ? 'USABLE' : 'CAN GO BACK'}>
        <Shown value={`${l.have} ${uom}`} />
      </Field>
      <Field label="LOADED FROM THIS LOT">
        <input
          type="number"
          min={0}
          step="any"
          inputMode="decimal"
          style={box}
          disabled={!l.may}
          value={value}
          onChange={e => set(e.target.value)}
        />
      </Field>
      {l.customs && (
        <Hinted alarm text={`The duty is not paid. Customs has recorded the local sale of ${l.may} ${uom} so far.`} />
      )}
      {!!l.held && <Hinted text={`${l.held} ${uom} of them stand in quarantine and go back first`} />}
      {l.own_use && <Hinted alarm text="Imported for your own use. Ask Customs before you sell it." />}
    </div>
  )
}

type LoadProps = {
  l: WarehouseLine
  form: WarehouseForm['lines'][string]
  set: (lots: Record<string, string>) => void
}
export function LotsToLoad({ l, form, set }: LoadProps) {
  if (!l.stocked) return null
  if (!l.lots?.length) return <Hinted alarm text="NO STOCK IN THE APP: the goods are loaded without a lot number" />
  if (!l.counted) return <Hinted alarm text="Enter in Goods & Services how many units of the goods this unit is" />
  const lots = form.lots ?? {}
  const [named, need] = [sumOf(Object.values(lots)), toName(l, Number(form.qty))]
  return (
    <>
      {l.lots.map(x => (
        <LotToLoad
          key={x.lot}
          l={x}
          uom={l.uom ?? ''}
          value={lots[x.lot] ?? ''}
          set={v => set({ ...lots, [x.lot]: v })}
        />
      ))}
      {named !== need && <Hinted alarm text={`The lots make ${named} of ${need}`} />}
    </>
  )
}

/** After the work: the lots, or that the goods stand in none */
export function LotsSeen({ kind, l }: { kind: 'LOAD' | 'UNLOAD'; l: WarehouseLine }) {
  if (!l.stocked || !l.done) return null
  if (!l.got?.length) return kind === 'LOAD' ? <Hinted alarm text="LOADED WITHOUT A LOT NUMBER" /> : null
  return (
    <>
      {l.got.map(g => (
        <div key={g.lot} style={{ ...lotRow, gridColumn: '1 / -1' }}>
          <Field shown label="LOT NUMBER">
            <Shown value={g.lot} />
          </Field>
          <Field shown label="QUANTITY">
            <Shown value={`${g.qty} ${l.uom ?? ''}`} />
          </Field>
          {g.damaged > 0 && (
            <Field shown label="IN QUARANTINE">
              <Shown value={`${g.damaged} ${l.uom ?? ''}`} />
            </Field>
          )}
        </div>
      ))}
    </>
  )
}
