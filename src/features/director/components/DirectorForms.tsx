'use client'

import { type ChangeEvent, type CSSProperties, type ReactNode, useState } from 'react'
import { C, exo, errMsg, Btn } from '@/shared/ui/kit'
import { createClient } from '@/infra/supabase/client'
import { AreaFields, placeGiven } from '@/features/company/places'
import { placeNeeded } from '@/features/partners/places'
import { directorItemAdd, directorPartnerAdd, directorLocationAdd } from '../data/director'
import { taxAnswered } from '@/shared/lib/taxId'
import { NoTaxId } from '@/shared/ui/NoTaxId'
import { lab, GOLD, selS } from './directorShared'
import type { Co } from './directorShared'

/* ---------------- New record for several companies ---------------- */
const KINDS = [
  ...['RAW', 'SEMI', 'FINISHED', 'PACKAGING', 'CONSUMABLE', 'MAINTENANCE', 'SPARE'],
  ...['TOOL', 'MACHINE', 'SAMPLE', 'SERVICE', 'TRADED', 'UNSORTED'],
]

const PTYPES: [string, string][] = [
  ['VND', 'VENDOR'],
  ['LSP', 'LSP / FORWARDER'],
  ['CUS', 'CUSTOMER'],
  ['BRK', 'CUSTOMS BROKER'],
  ['CRR', 'CARRIER'],
  ['INS', 'INSURER'],
  ['WHS', 'WAREHOUSE'],
  ['OTH', 'OTHER'],
]

const fieldS: CSSProperties = {
  background: C.bg,
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: '7px 10px',
  fontFamily: exo,
  fontSize: 13,
  width: '100%',
  boxSizing: 'border-box',
}

function F({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={lab}>{label}</span>
      {children}
    </label>
  )
}

/** What became of the new record in one organization. */
type Saved = { company: string; ok: boolean; error?: string; code?: string }
const hasIt = (answers: Saved[], id: string) => answers.some(x => x.ok && x.company === id)
const flip = (l: string[], x: string) => (l.includes(x) ? l.filter(y => y !== x) : [...l, x])

type Words = Record<string, string>
/** What is typed so far. `types` and `noTax` are only asked for an external organization. */
type Draft = { v: Words; types: string[]; noTax: boolean }
type Db = ReturnType<typeof createClient>
/** One box to type in: which word it fills and what is special about it. */
type Line = { k: string; label: string; upper?: boolean; max?: number; options?: string[] }
type Sort = {
  title: string
  hint: string
  lines: Line[]
  ready: (d: Draft) => boolean
  save: (db: Db, companies: string[], d: Draft) => PromiseLike<{ data: unknown; error: { message: string } | null }>
}
const placeOf = ({ v }: Draft) => ({ area: v.area || '', zone: v.zone || '' })
/** In Egypt a vendor, a customer and a logistics service provider say where they are (docs/adr/0106) */
const asksPlace = ({ v, types }: Draft) => placeNeeded({ country: v.country, roles: types, type: '' })
const only = (v: Words, lines: Line[]) => Object.fromEntries(lines.map(({ k }) => [k, v[k]]))

const OWN_COPY = 'Each ticked organization gets its own copy, which it can change later.'
const GOODS: Line[] = [
  { k: 'item_code', label: 'GOODS/SERVICE CODE' },
  { k: 'description', label: 'DESCRIPTION' },
  { k: 'type_code', label: 'TYPE', options: KINDS },
  { k: 'base_uom', label: 'UNIT' },
  { k: 'hs_code', label: 'HS CODE' },
  { k: 'barcode', label: 'BARCODE' },
]
const PLACE: Line[] = [
  { k: 'LOC_CODE', label: 'LOCATION CODE', upper: true },
  { k: 'LOC_NAME', label: 'NAME' },
  { k: 'CNT_CODE', label: 'COUNTRY', upper: true, max: 2 },
  { k: 'CITY', label: 'CITY' },
  { k: 'ADDRESS', label: 'ADDRESS' },
]
const SORTS: Record<'EXTERNAL ORGANIZATIONS' | 'GOODS & SERVICES' | 'LOCATIONS & SITES', Sort> = {
  'GOODS & SERVICES': {
    title: 'NEW GOODS/SERVICE',
    hint: OWN_COPY,
    lines: GOODS,
    ready: ({ v }) => !!(v.item_code && v.description),
    save: (db, p_companies, { v }) => directorItemAdd(db, { p_companies, p_item: only(v, GOODS) }),
  },
  'EXTERNAL ORGANIZATIONS': {
    title: 'NEW EXTERNAL ORGANIZATION',
    hint: 'One external organization, linked to each ticked organization with its own external organization code.',
    lines: [
      { k: 'name', label: 'NAME' },
      { k: 'country', label: 'COUNTRY', upper: true, max: 2 },
      { k: 'tax', label: 'TAX NUMBER' },
      { k: 'alias', label: 'SHORT NAME' },
    ],
    ready: d =>
      !!(d.v.name && d.types.length && d.v.country?.length === 2) &&
      taxAnswered({ tax: d.v.tax || '', none: d.noTax }) &&
      (!asksPlace(d) || placeGiven(placeOf(d))),
    save: (db, p_companies, d) => {
      const { v, types, noTax } = d
      const p = { name: v.name, country: v.country, tax: noTax ? '' : v.tax, alias: v.alias, roles: types }
      return directorPartnerAdd(db, { p_companies, p: { ...p, ...(asksPlace(d) && placeOf(d)) } })
    },
  },
  'LOCATIONS & SITES': {
    title: 'NEW LOCATION',
    hint: OWN_COPY,
    lines: PLACE,
    ready: ({ v }) => !!(v.LOC_CODE && v.LOC_NAME),
    save: (db, p_companies, { v }) => directorLocationAdd(db, { p_companies, p: only(v, PLACE) }),
  },
}

function Box({ line, d, set }: { line: Line; d: Draft; set: (words: Words) => void }) {
  const { k, label, upper, max, options } = line
  const type = (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    set({ [k]: upper ? e.target.value.toUpperCase() : e.target.value })
  return (
    <F label={label}>
      {options ? (
        <select style={fieldS} value={d.v[k]} onChange={type}>
          {options.map(o => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <input style={fieldS} maxLength={max} disabled={k === 'tax' && d.noTax} value={d.v[k] || ''} onChange={type} />
      )}
    </F>
  )
}

function Ticks({
  title,
  all,
  on,
  toggle,
  framed,
}: {
  title: string
  all: [string, string][]
  on: string[]
  toggle: (k: string) => void
  framed?: boolean
}) {
  const frame = (k: string): CSSProperties =>
    framed ? { border: `1px solid ${on.includes(k) ? GOLD : C.border}`, borderRadius: 6, padding: '5px 10px' } : {}
  return (
    <>
      <div style={lab}>{title}</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
        {all.map(([k, l]) => (
          <label
            key={k}
            style={{
              display: 'flex',
              gap: 6,
              alignItems: 'center',
              ...frame(k),
              cursor: 'pointer',
              fontFamily: exo,
              fontSize: 13,
              color: C.text,
            }}
          >
            <input type="checkbox" checked={on.includes(k)} onChange={() => toggle(k)} />
            {l}
          </label>
        ))}
      </div>
    </>
  )
}

/** What each organization answered. */
const Answers = ({ res, cos }: { res: Saved[]; cos: Co[] }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
    {res.map(x => (
      <div key={x.company} style={{ fontFamily: exo, fontSize: 13, color: x.ok ? '#22C55E' : C.red }}>
        {x.ok ? '✓' : '✕'} {cos.find(c => c.id === x.company)?.name || x.company}
        {x.code ? ` · ${x.code}` : ''}
        {x.error ? `: ${x.error}` : ''}
      </div>
    ))}
  </div>
)

export function NewShared({
  kind,
  cos,
  start,
  onDone,
}: {
  kind: keyof typeof SORTS
  cos: Co[]
  start: string
  onDone: () => void
}) {
  const [supabase] = useState(() => createClient())
  const [pick, setPick] = useState<string[]>(start ? [start] : cos.map(c => c.id))
  const [d, setD] = useState<Draft>({
    v: { base_uom: 'PCS', type_code: 'UNSORTED', country: 'EG', CNT_CODE: 'EG' },
    types: ['VND'],
    noTax: false,
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [res, setRes] = useState<Saved[] | null>(null)
  const sort = SORTS[kind]
  const set = (words: Words) => setD(x => ({ ...x, v: { ...x.v, ...words } }))
  async function save() {
    setBusy(true)
    setErr('')
    setRes(null)
    const r = await sort.save(supabase, pick, d)
    setBusy(false)
    if (r.error) {
      setErr(errMsg(r.error))
      return
    }
    const answers = (r.data || []) as Saved[]
    setRes(answers)
    // SAVE again is for the organizations that refused it, not a second record in the others
    setPick(p => p.filter(id => !hasIt(answers, id)))
    onDone()
  }
  return (
    <div
      style={{
        background: C.bg,
        border: `1px solid ${GOLD}55`,
        borderRadius: 8,
        padding: 14,
        marginBottom: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      <div style={{ ...lab, color: GOLD }}>{sort.title}</div>
      <div>
        <Ticks
          title="USED BY THESE ORGANIZATIONS"
          all={cos.map(c => [c.id, c.name])}
          on={pick}
          toggle={id => setPick(p => flip(p, id))}
          framed
        />
        <div style={{ fontFamily: exo, fontSize: 12, color: C.faint, marginTop: 6 }}>{sort.hint}</div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
        {sort.lines.map(line => (
          <Box key={line.k} line={line} d={d} set={set} />
        ))}
      </div>
      {kind === 'EXTERNAL ORGANIZATIONS' && (
        <>
          <NoTaxId
            none={d.noTax}
            onChange={none => setD(x => ({ ...x, noTax: none, v: none ? { ...x.v, tax: '' } : x.v }))}
          />
          <div>
            <Ticks
              title="EXTERNAL ORGANIZATION TYPE"
              all={PTYPES}
              on={d.types}
              toggle={k => setD(x => ({ ...x, types: flip(x.types, k) }))}
            />
          </div>
          {asksPlace(d) && <AreaFields required place={placeOf(d)} set={place => set(place)} />}
        </>
      )}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <Btn small color={GOLD} disabled={busy || !pick.length || !sort.ready(d)} onClick={save}>
          {busy ? 'SAVING…' : 'SAVE'}
        </Btn>
        {pick.length === 0 && (
          <span style={{ fontFamily: exo, fontSize: 12, color: C.sec }}>Tick at least one organization.</span>
        )}
        {err && <span style={{ fontFamily: exo, fontSize: 13, color: C.red }}>{err}</span>}
      </div>
      {res && <Answers res={res} cos={cos} />}
    </div>
  )
}

export function NewOrder({
  cos,
  start,
  sales,
  busy,
  go,
}: {
  cos: Co[]
  start: string
  sales: boolean
  busy: boolean
  go: (id: string, to: string) => void
}) {
  const [pick, setPick] = useState(start || '')
  return (
    <div
      style={{
        background: C.bg,
        border: `1px solid ${GOLD}55`,
        borderRadius: 8,
        padding: 14,
        marginBottom: 12,
        display: 'flex',
        gap: 10,
        alignItems: 'center',
        flexWrap: 'wrap',
      }}
    >
      <span style={{ ...lab, color: GOLD }}>{sales ? 'NEW SALES ORDER' : 'NEW PURCHASE ORDER'}</span>
      <select aria-label="Choose an organization" value={pick} onChange={e => setPick(e.target.value)} style={selS}>
        <option value="">Choose an organization</option>
        {cos.map(c => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <Btn
        small
        color={GOLD}
        disabled={busy || !pick}
        onClick={() => go(pick, sales ? '/orders/sales' : '/orders/purchase')}
      >
        OPEN ITS ORDERS
      </Btn>
      <span style={{ fontFamily: exo, fontSize: 12, color: C.sec }}>
        An order belongs to one organization only. You work on it as that organization's Logistics Manager.
      </span>
    </div>
  )
}
