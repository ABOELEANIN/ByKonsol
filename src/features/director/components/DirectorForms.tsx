'use client'

import { type ChangeEvent, type CSSProperties, type ReactNode, useState } from 'react'
import { C, exo, errMsg, Btn } from '@/shared/ui/kit'
import { createClient } from '@/infra/supabase/client'
import { directorItemAdd, directorPartnerAdd, directorLocationAdd } from '../data/director'
import { taxAnswered } from '@/shared/lib/taxId'
import { NoTaxId } from '@/shared/ui/NoTaxId'
import { lab, GOLD, selS } from './directorShared'
import type { Co } from './directorShared'

/* ---------------- New record for several companies ---------------- */
const KINDS = ['RAW', 'SEMI', 'FINISHED', 'PACKAGING', 'CONSUMABLE', 'SERVICE', 'TRADED', 'UNSORTED']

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

export function NewShared({
  kind,
  cos,
  start,
  onDone,
}: {
  kind: 'EXTERNAL ORGANIZATIONS' | 'GOODS & SERVICES' | 'LOCATIONS'
  cos: Co[]
  start: string
  onDone: () => void
}) {
  const [supabase] = useState(() => createClient())
  const [pick, setPick] = useState<string[]>(start ? [start] : cos.map(c => c.id))
  const [v, setV] = useState<Record<string, string>>({
    base_uom: 'PCS',
    type_code: 'UNSORTED',
    country: 'EG',
    CNT_CODE: 'EG',
  })
  const [roles, setRoles] = useState<string[]>(['VND'])
  const [noTax, setNoTax] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [res, setRes] = useState<Saved[] | null>(null)
  const name = Object.fromEntries(cos.map(c => [c.id, c.name]))
  const set = (k: string) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setV(x => ({ ...x, [k]: e.target.value }))
  const tog = (l: string[], x: string) => (l.includes(x) ? l.filter(y => y !== x) : [...l, x])
  async function save() {
    setBusy(true)
    setErr('')
    setRes(null)
    let r: { data: unknown; error: { message: string } | null }
    if (kind === 'GOODS & SERVICES')
      r = await directorItemAdd(supabase, {
        p_companies: pick,
        p_item: {
          item_code: v.item_code,
          description: v.description,
          type_code: v.type_code,
          base_uom: v.base_uom,
          hs_code: v.hs_code,
          barcode: v.barcode,
        },
      })
    else if (kind === 'EXTERNAL ORGANIZATIONS')
      r = await directorPartnerAdd(supabase, {
        p_companies: pick,
        p: { name: v.name, country: v.country, tax: noTax ? '' : v.tax, alias: v.alias, roles },
      })
    else
      r = await directorLocationAdd(supabase, {
        p_companies: pick,
        p: { LOC_CODE: v.LOC_CODE, LOC_NAME: v.LOC_NAME, CNT_CODE: v.CNT_CODE, CITY: v.CITY, ADDRESS: v.ADDRESS },
      })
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
  const title =
    kind === 'GOODS & SERVICES'
      ? 'NEW GOODS/SERVICE'
      : kind === 'EXTERNAL ORGANIZATIONS'
        ? 'NEW EXTERNAL ORGANIZATION'
        : 'NEW LOCATION'
  const ready =
    pick.length > 0 &&
    (kind === 'GOODS & SERVICES'
      ? !!(v.item_code && v.description)
      : kind === 'EXTERNAL ORGANIZATIONS'
        ? !!(v.name && roles.length && v.country?.length === 2 && taxAnswered({ tax: v.tax || '', none: noTax }))
        : !!(v.LOC_CODE && v.LOC_NAME))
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
      <div style={{ ...lab, color: GOLD }}>{title}</div>
      <div>
        <div style={lab}>USED BY THESE ORGANIZATIONS</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
          {cos.map(c => (
            <label
              key={c.id}
              style={{
                display: 'flex',
                gap: 6,
                alignItems: 'center',
                border: `1px solid ${pick.includes(c.id) ? GOLD : C.border}`,
                borderRadius: 6,
                padding: '5px 10px',
                cursor: 'pointer',
                fontFamily: exo,
                fontSize: 13,
                color: C.text,
              }}
            >
              <input type="checkbox" checked={pick.includes(c.id)} onChange={() => setPick(p => tog(p, c.id))} />
              {c.name}
            </label>
          ))}
        </div>
        <div style={{ fontFamily: exo, fontSize: 12, color: C.faint, marginTop: 6 }}>
          {kind === 'EXTERNAL ORGANIZATIONS'
            ? 'One external organization, linked to each ticked organization with its own external organization code.'
            : 'Each ticked organization gets its own copy, which it can change later.'}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
        {kind === 'GOODS & SERVICES' && (
          <>
            <F label="GOODS/SERVICE CODE">
              <input style={fieldS} value={v.item_code || ''} onChange={set('item_code')} />
            </F>
            <F label="DESCRIPTION">
              <input style={fieldS} value={v.description || ''} onChange={set('description')} />
            </F>
            <F label="TYPE">
              <select style={fieldS} value={v.type_code} onChange={set('type_code')}>
                {KINDS.map(k => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </F>
            <F label="UNIT">
              <input style={fieldS} value={v.base_uom || ''} onChange={set('base_uom')} />
            </F>
            <F label="HS CODE">
              <input style={fieldS} value={v.hs_code || ''} onChange={set('hs_code')} />
            </F>
            <F label="BARCODE">
              <input style={fieldS} value={v.barcode || ''} onChange={set('barcode')} />
            </F>
          </>
        )}
        {kind === 'EXTERNAL ORGANIZATIONS' && (
          <>
            <F label="NAME">
              <input style={fieldS} value={v.name || ''} onChange={set('name')} />
            </F>
            <F label="COUNTRY">
              <input
                style={fieldS}
                maxLength={2}
                value={v.country || ''}
                onChange={e => setV(x => ({ ...x, country: e.target.value.toUpperCase() }))}
              />
            </F>
            <F label="TAX NUMBER">
              <input style={fieldS} disabled={noTax} value={v.tax || ''} onChange={set('tax')} />
            </F>
            <F label="SHORT NAME">
              <input style={fieldS} value={v.alias || ''} onChange={set('alias')} />
            </F>
          </>
        )}
        {kind === 'LOCATIONS' && (
          <>
            <F label="LOCATION CODE">
              <input
                style={fieldS}
                value={v.LOC_CODE || ''}
                onChange={e => setV(x => ({ ...x, LOC_CODE: e.target.value.toUpperCase() }))}
              />
            </F>
            <F label="NAME">
              <input style={fieldS} value={v.LOC_NAME || ''} onChange={set('LOC_NAME')} />
            </F>
            <F label="COUNTRY">
              <input
                style={fieldS}
                maxLength={2}
                value={v.CNT_CODE || ''}
                onChange={e => setV(x => ({ ...x, CNT_CODE: e.target.value.toUpperCase() }))}
              />
            </F>
            <F label="CITY">
              <input style={fieldS} value={v.CITY || ''} onChange={set('CITY')} />
            </F>
            <F label="ADDRESS">
              <input style={fieldS} value={v.ADDRESS || ''} onChange={set('ADDRESS')} />
            </F>
          </>
        )}
      </div>
      {kind === 'EXTERNAL ORGANIZATIONS' && (
        <NoTaxId
          none={noTax}
          onChange={none => {
            setNoTax(none)
            if (none) setV(x => ({ ...x, tax: '' }))
          }}
        />
      )}
      {kind === 'EXTERNAL ORGANIZATIONS' && (
        <div>
          <div style={lab}>EXTERNAL ORGANIZATION TYPE</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
            {PTYPES.map(([k, l]) => (
              <label
                key={k}
                style={{
                  display: 'flex',
                  gap: 6,
                  alignItems: 'center',
                  fontFamily: exo,
                  fontSize: 13,
                  color: C.text,
                  cursor: 'pointer',
                }}
              >
                <input type="checkbox" checked={roles.includes(k)} onChange={() => setRoles(r => tog(r, k))} />
                {l}
              </label>
            ))}
          </div>
        </div>
      )}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <Btn small color={GOLD} disabled={busy || !ready} onClick={save}>
          {busy ? 'SAVING…' : 'SAVE'}
        </Btn>
        {pick.length === 0 && (
          <span style={{ fontFamily: exo, fontSize: 12, color: C.sec }}>Tick at least one organization.</span>
        )}
        {err && <span style={{ fontFamily: exo, fontSize: 13, color: C.red }}>{err}</span>}
      </div>
      {res && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {res.map(x => (
            <div key={x.company} style={{ fontFamily: exo, fontSize: 13, color: x.ok ? '#22C55E' : C.red }}>
              {x.ok ? '✓' : '✕'} {name[x.company] || x.company}
              {x.code ? ` · ${x.code}` : ''}
              {x.error ? `: ${x.error}` : ''}
            </div>
          ))}
        </div>
      )}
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
