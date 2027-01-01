'use client'
import Link from '@/shared/lib/nav'
import { useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { PlusBox } from '@/shared/ui/Collapse'
import { Btn } from '@/shared/ui/kit'
import { clearStock, stepStock } from '../../data/warehouse'
import { ENTRY, needsPaper, SOURCE, stepReady, WAY, waysOf } from '../../lib/stock'
import type { Entry, Lot, StepForm, Stock, Way } from '../../lib/stock'
import { useChange } from '../detail/bookingPapers'
import { box, Day, Field, grid, Moment, Shown } from '../detail/fields'
import { Words, Wrong } from '../detail/journeyParts'
import { Hinted } from '../detail/Lots'
import { font } from '../detail/look'

const row: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: '6px 16px', alignItems: 'baseline' }
const head: React.CSSProperties = {
  ...{ ...row, width: '100%', alignItems: 'center', padding: '14px 20px', background: 'none', border: 'none' },
  ...{ cursor: 'pointer', textAlign: 'start', color: 'var(--byk-text)', fontFamily: font, fontSize: 14 },
}

function EntryLine({ e, uom }: { e: Entry; uom: string }) {
  return (
    <div style={{ ...row, padding: '8px 0', borderTop: '1px solid var(--byk-border)', fontFamily: font, fontSize: 13 }}>
      <Day at={e.day} />
      <strong>{e.back ? 'Taken back' : ENTRY[e.kind]}</strong>
      {e.back && <span style={{ color: 'var(--byk-sub)' }}>{ENTRY[e.kind]}</span>}
      <Shown value={`${e.qty} ${uom}`} />
      {e.damaged > 0 && <span>{`${e.damaged} of them damaged`}</span>}
      <Shown words value={[e.paper, e.why].filter(Boolean).join(' · ')} />
      {e.shipment && (
        <Link href={`/shipments/${e.shipment}`} translate="no" style={{ color: '#129AF1' }}>
          {e.ref}
        </Link>
      )}
      <span style={{ marginInlineStart: 'auto', color: 'var(--byk-sub)' }}>
        <Shown value={e.by ?? ''} /> <Moment at={e.at} />
      </span>
    </div>
  )
}

type StepProps = { l: Lot; way: Way; done: () => void; stop: () => void }
function StepOf({ l, way, done, stop }: StepProps) {
  const [form, setForm] = useState<StepForm>({ qty: '', paper: '', why: '' })
  // made once for this form: the same entry sent twice counts once
  const key = useMemo(() => crypto.randomUUID(), [])
  const c = useChange<string>(done)
  const set = (part: Partial<StepForm>) => setForm(f => ({ ...f, ...part }))
  const save = () => {
    const p = { key, item: l.item, lot: l.lot, ...form }
    return c.run(way === 'CUSTOMS' ? clearStock(createClient(), p) : stepStock(createClient(), { ...p, way }))
  }
  const paper = way === 'CUSTOMS' ? 'NUMBER OF THE DECLARATION' : 'NUMBER OF THE PAPER'
  return (
    <section aria-label={WAY[way]} style={{ margin: '14px 0' }}>
      {way === 'CORRECTION' && <Hinted text="Write -5 when five are missing, and 5 when five are too many." />}
      <div style={grid}>
        <Field label={`QUANTITY (${l.uom}) *`}>
          <input type="number" step="any" style={box} value={form.qty} onChange={e => set({ qty: e.target.value })} />
        </Field>
        <Field label={needsPaper(way) ? `${paper} *` : paper}>
          <input maxLength={60} style={box} value={form.paper} onChange={e => set({ paper: e.target.value })} />
        </Field>
      </div>
      <Words label={needsPaper(way) ? 'NOTE' : 'WHY *'} value={form.why} set={why => set({ why })} />
      <Wrong text={c.why} />
      <div style={{ ...row, marginTop: 12 }}>
        <Btn disabled={c.busy || !stepReady(way, form)} onClick={save}>
          SAVE
        </Btn>
        <Btn variant="ghost" disabled={c.busy} onClick={stop}>
          CANCEL
        </Btn>
      </div>
    </section>
  )
}

const originOf = (l: Lot) => {
  if (!l.origin) return 'Not known yet'
  return l.proven ? 'Proven by a paper' : 'Without a paper'
}
function Open({ l, s, reload }: { l: Lot; s: Stock; reload: () => void }) {
  const [way, setWay] = useState<Way | null>(null)
  const facts: [string, string, boolean?][] = [
    ['RECEIVED IN ALL', `${l.got} ${l.uom}`],
    ['LOADED FOR CUSTOMERS', `${l.loaded} ${l.uom}`],
    ['WHERE IT COMES FROM', SOURCE[l.source], true],
    ['VENDOR', l.party ?? ''],
    ['GRN OR PAPER', l.paper ?? ''],
    ['KEPT AT', s.sites.find(x => x.code === l.site)?.name ?? l.site],
    ['VALUE', l.value === null ? '' : `${l.value} ${l.currency}`],
    ['COUNTRY OF ORIGIN', l.origin ?? ''],
    ['PROOF OF THE ORIGIN', originOf(l), true],
  ]
  return (
    <div style={{ padding: '4px 20px 20px' }}>
      <div className="byk-kpi" style={{ ...grid, marginBottom: 12 }}>
        {facts.map(([label, value, words]) => (
          <Field shown key={label} label={label}>
            <Shown value={value} words={words} />
          </Field>
        ))}
      </div>
      {l.under_customs && l.usable > l.may && (
        <Hinted
          alarm
          text={`The duty is not paid. ${l.may} ${l.uom} may be loaded for a local customer, the rest waits for Customs.`}
        />
      )}
      {way ? (
        <StepOf key={way} l={l} way={way} done={reload} stop={() => setWay(null)} />
      ) : (
        <div style={{ ...row, margin: '12px 0' }}>
          {waysOf(l, s).map(x => (
            <Btn key={x} small variant="ghost" onClick={() => setWay(x)}>
              {WAY[x]}
            </Btn>
          ))}
        </div>
      )}
      {l.entries.map(e => (
        <EntryLine key={e.id} e={e} uom={l.uom} />
      ))}
    </div>
  )
}

type Props = { l: Lot; s: Stock; open: boolean; press: () => void; reload: () => void }
export function LotCard({ l, s, open, press, reload }: Props) {
  return (
    <div style={{ borderTop: '1px solid var(--byk-border)' }}>
      <button type="button" aria-expanded={open} onClick={press} style={head}>
        <PlusBox open={open} />
        <strong translate="no">{l.lot}</strong>
        <Shown value={`${l.item} ${l.name}`} />
        <Day at={l.day} />
        <span style={{ marginInlineStart: 'auto', display: 'flex', flexWrap: 'wrap', gap: '4px 14px' }}>
          <span>{`${l.usable} ${l.uom} usable`}</span>
          {l.held > 0 && <span style={{ color: '#F97316' }}>{`${l.held} ${l.uom} in quarantine`}</span>}
        </span>
      </button>
      {open && <Open l={l} s={s} reload={reload} />}
    </div>
  )
}
