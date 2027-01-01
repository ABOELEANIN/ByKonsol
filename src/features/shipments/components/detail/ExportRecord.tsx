'use client'
// The released export declaration of an organization without the Customs module: its number, currency and rate, and the HS code and
// value of each line. Export support, proofs of origin and QIZ read it (docs/adr/0127).
import { useRouter } from '@/shared/lib/nav'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn } from '@/shared/ui/kit'
import { saveExportRecord } from '../../data/shipments'
import { exportForm, type ExportForm, type ExportRecord as Saved } from '../../lib/next'
import { useChange } from './bookingPapers'
import { box, Field, grid, Shown, wide } from './fields'
import { font } from './look'
import { Wrong } from './journeyParts'

const said: React.CSSProperties = { fontFamily: font, fontSize: 13, color: 'var(--byk-sub)', margin: '0 0 14px' }
type Line = Saved['lines'][number]
const nameOf = (l: Line) => [l.code, l.name].filter(Boolean).join(' · ')
const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function View({ x, change }: { x: Saved; change?: () => void }) {
  return (
    <>
      <div className="byk-kpi" style={grid}>
        <Field shown label="NUMBER OF THE EXPORT DECLARATION">
          <Shown value={x.no ?? ''} />
        </Field>
        <Field shown label="CURRENCY">
          <Shown value={x.currency ?? ''} />
        </Field>
        <Field shown label={`EXCHANGE RATE TO ${x.base}`}>
          <Shown value={String(x.rate ?? '')} />
        </Field>
      </div>
      {x.lines
        .filter(l => l.value)
        .map(l => (
          <div key={l.id} style={{ ...grid, marginTop: 14 }}>
            <Field shown label="GOODS">
              <Shown value={nameOf(l)} />
            </Field>
            <Field shown label="HS CODE">
              <Shown value={l.hs ?? ''} />
            </Field>
            <Field shown label="VALUE">
              <Shown value={money(l.value ?? 0)} />
            </Field>
          </div>
        ))}
      {change && (
        <div style={{ marginTop: 14 }}>
          <Btn small variant="ghost" onClick={change}>
            CORRECT IT
          </Btn>
        </div>
      )}
    </>
  )
}

function Boxes({ id, x, done }: { id: string; x: Saved; done: () => void }) {
  const [f, setF] = useState(() => exportForm(x))
  const c = useChange(done)
  const set = (part: Partial<ExportForm>) => setF(now => ({ ...now, ...part }))
  const line = (l: Line, part: Partial<ExportForm['lines'][string]>) =>
    set({ lines: { ...f.lines, [l.id]: { ...f.lines[l.id], ...part } } })
  return (
    <>
      <p style={said}>
        Enter what the released declaration says. Export support, proofs of origin and QIZ read these figures. A line
        without a value is left out.
      </p>
      {!x.ucrd && <Wrong text="Enter the UCRD number of this shipment first" />}
      <div style={grid}>
        <Field label="NUMBER OF THE EXPORT DECLARATION *">
          <input maxLength={60} style={box} value={f.no} onChange={e => set({ no: e.target.value })} />
        </Field>
        <Field label="CURRENCY *">
          <input
            maxLength={3}
            style={box}
            value={f.currency}
            onChange={e => set({ currency: e.target.value.toUpperCase() })}
          />
        </Field>
        {f.currency !== x.base && (
          <Field label={`EXCHANGE RATE TO ${x.base}`}>
            <input
              inputMode="decimal"
              placeholder="Empty: the rate of the day"
              style={box}
              value={f.rate}
              onChange={e => set({ rate: e.target.value })}
            />
          </Field>
        )}
      </div>
      {x.lines.map(l => (
        <div key={l.id} role="group" aria-label={nameOf(l)} style={{ ...wide(190), marginTop: 14, marginBottom: 0 }}>
          <Field shown label="GOODS">
            <Shown value={`${nameOf(l)} · ${l.qty} ${l.uom ?? ''}`} />
          </Field>
          <Field label="HS CODE">
            <input
              inputMode="numeric"
              style={box}
              value={f.lines[l.id].hs}
              onChange={e => line(l, { hs: e.target.value })}
            />
          </Field>
          <Field label="VALUE">
            <input
              inputMode="decimal"
              style={box}
              value={f.lines[l.id].value}
              onChange={e => line(l, { value: e.target.value })}
            />
          </Field>
        </div>
      ))}
      <Wrong text={c.why} />
      <div style={{ marginTop: 14 }}>
        <Btn
          small
          disabled={c.busy || !x.ucrd || !f.no.trim() || !f.currency.trim()}
          onClick={() => void c.run(saveExportRecord(createClient(), { p_shipment: id, p: f }))}
        >
          SAVE
        </Btn>
      </div>
    </>
  )
}

export function ExportRecord({ id, x, may }: { id: string; x: Saved; may: boolean }) {
  const router = useRouter()
  const [again, setAgain] = useState(false)
  const open = may && (again || !x.saved)
  if (!open && !x.saved) return null
  return (
    <section
      aria-label="EXPORT DECLARATION"
      style={{ borderTop: '1px solid var(--byk-border)', marginTop: 18, paddingTop: 16 }}
    >
      <h3 style={{ fontFamily: font, fontSize: 12, margin: '0 0 12px' }}>EXPORT DECLARATION</h3>
      {open ? (
        <Boxes
          {...{ id, x }}
          done={() => {
            setAgain(false)
            router.refresh()
          }}
        />
      ) : (
        <View x={x} change={may ? () => setAgain(true) : undefined} />
      )}
    </section>
  )
}
