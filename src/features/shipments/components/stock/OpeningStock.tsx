'use client'
import { useMemo, useState } from 'react'
import { ItemPick } from '@/features/items/pick'
import { createClient } from '@/infra/supabase/client'
import { todayIso } from '@/shared/lib/format'
import { Btn } from '@/shared/ui/kit'
import { openStock } from '../../data/warehouse'
import type { Site } from '../../lib/next'
import { openingReady, type OpeningForm } from '../../lib/stock'
import { useChange } from '../detail/bookingPapers'
import { box, Field, grid } from '../detail/fields'
import { Wrong } from '../detail/journeyParts'

const fresh = (sites: Site[]): OpeningForm => ({
  ...{ item: '', name: '', lot: '', qty: '', paper: '', day: todayIso() },
  site: sites.length === 1 ? sites[0].code : '',
})
type Box = [key: 'lot' | 'qty' | 'paper' | 'day', label: string, type: string]
const BOXES: Box[] = [
  ['lot', 'LOT NUMBER *', 'text'],
  ['qty', 'QUANTITY *', 'number'],
  ['day', 'COUNTED ON *', 'date'],
  ['paper', 'PAPER THAT PROVES IT, SUCH AS THE STOCK COUNT *', 'text'],
]

/** Goods that were there before the app */
export function OpeningStock({ sites: all, done, stop }: { sites: Site[]; done: () => void; stop: () => void }) {
  // what stands under customs comes in by its declaration; with no other site the answer to SAVE says so
  const free = all.filter(s => !s.customs)
  const sites = free.length ? free : all
  const [form, setForm] = useState(() => fresh(sites))
  // made once for this form: the same entry sent twice counts once
  const key = useMemo(() => crypto.randomUUID(), [])
  const c = useChange<string>(done)
  const set = (part: Partial<OpeningForm>) => setForm(f => ({ ...f, ...part }))
  const { name: _, ...entry } = form
  return (
    <section aria-label="OPENING STOCK" style={{ padding: 20, borderBottom: '1px solid var(--byk-border)' }}>
      <div style={grid}>
        <Field label="GOODS *">
          <ItemPick
            supabase={createClient()}
            tenant={null}
            value={form.item}
            onPick={it => set({ item: String(it.item_code), name: String(it.base_uom ?? '') })}
          />
        </Field>
        {BOXES.map(([k, label, type]) => (
          <Field key={k} label={k === 'qty' && form.name ? `${label} (${form.name})` : label}>
            <input
              type={type}
              min={type === 'number' ? 0 : undefined}
              step={type === 'number' ? 'any' : undefined}
              maxLength={60}
              style={box}
              value={form[k]}
              onChange={e => set({ [k]: e.target.value })}
            />
          </Field>
        ))}
        {sites.length > 0 && (
          <Field label="KEPT AT *">
            <select style={box} value={form.site} onChange={e => set({ site: e.target.value })}>
              <option value="">Choose</option>
              {sites.map(s => (
                <option key={s.code} value={s.code} translate="no">
                  {s.name ?? s.code}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      <Wrong text={c.why} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
        <Btn
          disabled={c.busy || !openingReady(form, sites)}
          onClick={() => c.run(openStock(createClient(), { ...entry, key }))}
        >
          SAVE
        </Btn>
        <Btn variant="ghost" disabled={c.busy} onClick={stop}>
          CANCEL
        </Btn>
      </div>
    </section>
  )
}
