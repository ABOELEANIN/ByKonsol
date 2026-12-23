'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { cmpOriginCheck, cmpOriginItemCheck, cmpOriginMeta } from '../../data/customs'
import { Badge, Btn, C, Empty, Field, Input, Select, Td, Th, errMsg, exo, mono } from '@/shared/ui/kit'
import { recordOf } from '@/shared/lib/answers'
import { Row, Home, qty, dt, today, pickMap, nameOf, Search } from './custody-shared'
import { numTd, monoTd, note, rulesTable, contentTable, allocTable } from './custody-tables'

type OriginProps = {
  supabase: ReturnType<typeof createClient>
  flash: (msg: string, ok?: boolean) => void
  home: Home
  canEdit: boolean
}

const CHECK_COLS = ['#', 'EXPORT', 'GOODS/SERVICE', 'AGREEMENT', 'DATE', 'EX-WORKS VALUE', 'REFERENCE', 'RESULT']

export function OriginTab({ supabase, flash, home, canEdit }: OriginProps) {
  const [busy, setBusy] = useState(false)
  const [om, setOm] = useState<Row | null>(null)
  const [oc, setOc] = useState({ consumption_id: '', scheme_code: '', ex_works: '', reference: '' })
  const [ores, setOres] = useState<Row | null>(null)
  const [omode, setOmode] = useState<'ITEM' | 'EXP'>('ITEM')
  const [ic, setIc] = useState({
    item_code: '',
    qty: '1',
    scheme_code: '',
    ex_works: '',
    as_of: today(),
    pick: '',
  })
  const [ires, setIres] = useState<Row | null>(null)
  const [isel, setIsel] = useState('')
  async function loadOrigin() {
    const { data, error } = await cmpOriginMeta(supabase, { p_tenant: null })
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setOm(recordOf<Row>(data))
  }
  async function checkItem() {
    if (!ic.item_code || !(Number(ic.qty) > 0)) {
      flash('Pick the exported goods and a quantity', false)
      return
    }
    setBusy(true)
    const { data, error } = await cmpOriginItemCheck(supabase, {
      p_tenant: null,
      p_item: ic.item_code,
      p_qty: Number(ic.qty),
      p_scheme: ic.scheme_code || null,
      p_ex_works: ic.ex_works === '' ? null : Number(ic.ex_works),
      p_as_of: ic.as_of || today(),
      p_choices: {},
      p_lot_first: pickMap(ic.pick),
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    const r = recordOf<Row>(data)
    setIres(r)
    const first = (r?.schemes || []).find((x: Row) => x.qualifies !== null) || (r?.schemes || [])[0]
    setIsel(first?.scheme_code ?? '')
  }
  async function checkOrigin(save: boolean) {
    if (!oc.consumption_id || !oc.scheme_code) {
      flash('Pick an export and an agreement', false)
      return
    }
    setBusy(true)
    const { data, error } = await cmpOriginCheck(supabase, {
      p_tenant: null,
      p_consumption_id: Number(oc.consumption_id),
      p_scheme: oc.scheme_code,
      p_ex_works: oc.ex_works === '' ? null : Number(oc.ex_works),
      p_save: save,
      p_reference: oc.reference || null,
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setOres(data)
    if (save) {
      flash('Saved')
      loadOrigin()
    }
  }
  useEffect(() => {
    loadOrigin()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- loads once when the tab opens; loadOrigin is also called after a change
  return (
    <div style={{ padding: 12 }}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        <Btn variant={omode === 'ITEM' ? undefined : 'ghost'} onClick={() => setOmode('ITEM')}>
          PER GOODS/SERVICE
        </Btn>
        <Btn variant={omode === 'EXP' ? undefined : 'ghost'} onClick={() => setOmode('EXP')}>
          PER SAVED EXPORT
        </Btn>
      </div>
      {omode === 'ITEM' && (
        <div>
          {note(
            'What-if before you export: the goods are broken down through their recipe (with losses), each input is taken from the import declarations (ICD) you hold now, nearest deadline first unless you hand-pick, and every agreement is checked. Nothing is saved and no ICD is deducted.',
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 12 }}>
            <Field label="EXPORTED GOODS" required>
              <Search
                rpc="fn_bom_item_search"
                supabase={supabase}
                value={ic.item_code}
                placeholder="Code or name"
                keyOf={h => h.item_code}
                render={h => `${h.item_code} · ${nameOf(h)}${h.has_recipe ? '' : ' · NO RECIPE'}`}
                onPick={h => {
                  setIc(x => ({ ...x, item_code: h.item_code }))
                  setIres(null)
                }}
              />
            </Field>
            <Field label="QUANTITY" required>
              <Input value={ic.qty} onChange={e => setIc(x => ({ ...x, qty: e.target.value }))} />
            </Field>
            <Field label="AGREEMENT">
              <Select
                value={ic.scheme_code}
                onChange={(v: string) => {
                  setIc(x => ({ ...x, scheme_code: v }))
                  setIres(null)
                }}
                options={[
                  { value: '', label: 'ALL AGREEMENTS' },
                  ...(om?.schemes || []).map((s: Row) => ({
                    value: s.scheme_code ?? '',
                    label: `${s.scheme_code} · ${s.name_en || ''}`,
                  })),
                ]}
              />
            </Field>
            <Field label="EX-WORKS VALUE">
              <Input
                value={ic.ex_works}
                placeholder="Total, in organization currency"
                onChange={e => setIc(x => ({ ...x, ex_works: e.target.value }))}
              />
            </Field>
            <Field label="EXPORT DATE">
              <Input type="date" value={ic.as_of} onChange={e => setIc(x => ({ ...x, as_of: e.target.value }))} />
            </Field>
            <div style={{ gridColumn: 'span 2' }}>
              <Field label="HAND-PICKED ICDS">
                <Input
                  value={ic.pick}
                  placeholder="ITEM=ICD/1, ICD/2; ITEM2=ICD/3"
                  onChange={e => setIc(x => ({ ...x, pick: e.target.value }))}
                />
              </Field>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
              <Btn disabled={busy} onClick={checkItem}>
                {busy ? 'WORKING…' : 'CHECK'}
              </Btn>
            </div>
          </div>
          {ires && (
            <div style={{ marginTop: 16 }}>
              <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginBottom: 6 }}>
                {ires.item_code}
                {ires.hs_code ? ` · HS ${ires.hs_code}` : ''} · {qty(ires.qty)} {ires.uom || ''} · {dt(ires.as_of)}
              </div>
              {!ires.hs_code &&
                note(
                  'These goods have no HS code: agreements with rules by HS chapter (PEM) cannot be checked until they have one.',
                )}
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      {['AGREEMENT', 'RESULT', ''].map(h => (
                        <Th key={h}>{h}</Th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(ires.schemes || []).map((x: Row) => (
                      <tr
                        key={x.scheme_code}
                        onClick={() => setIsel(x.scheme_code ?? '')}
                        style={{
                          cursor: 'pointer',
                          background: isel === x.scheme_code ? 'rgba(249,115,22,0.08)' : undefined,
                        }}
                      >
                        <Td style={monoTd}>{x.scheme_code}</Td>
                        <Td>
                          {x.qualifies === null || x.qualifies === undefined ? (
                            <Badge color={C.muted}>CANNOT CHECK</Badge>
                          ) : (
                            <Badge color={x.qualifies ? '#22C55E' : '#EF4444'}>
                              {x.qualifies ? 'QUALIFIES' : 'DOES NOT QUALIFY'}
                            </Badge>
                          )}
                        </Td>
                        <Td style={{ fontFamily: exo, fontSize: 11, color: C.faint }}>{x.error || ''}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {(() => {
                const x = (ires.schemes || []).find((y: Row) => y.scheme_code === isel)
                return x && !x.error ? (
                  <>
                    <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '14px 0 6px' }}>
                      {x.scheme_code} · <span>RULES</span>
                    </div>
                    {rulesTable(x.rules || [])}
                    <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '14px 0 6px' }}>
                      ORIGIN SHARE
                    </div>
                    {contentTable(x.content || [])}
                  </>
                ) : null
              })()}
              <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '14px 0 6px' }}>
                ICDS THAT WOULD BE DEDUCTED
              </div>
              {allocTable(ires.allocations || [])}
              {(ires.not_in_custody || []).length > 0 && (
                <>
                  <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '14px 0 6px' }}>
                    NOT IN CUSTODY (COUNTS AS NON-ORIGINATING)
                  </div>
                  {note(
                    (ires.not_in_custody || [])
                      .map((n: Row) => `${n.item_code}: ${qty(n.qty_not_in_custody)}`)
                      .join(' · '),
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
      {omode === 'EXP' && (
        <div>
          {note(
            'Checks whether a saved export qualifies for a preferential agreement: the inputs come from the export consumption (lots taken from custody, with their origin), the local and member-country share is compared with each rule of the agreement. Input not in custody counts as non-originating.',
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 12 }}>
            <Field label="EXPORT" required>
              <Select
                value={String(oc.consumption_id)}
                onChange={(v: string) => {
                  setOc(x => ({ ...x, consumption_id: v }))
                  setOres(null)
                }}
                options={[
                  { value: '', label: '—' },
                  ...(home.consumptions || [])
                    .filter((c: Row) => c.kind !== 'REVERSAL' && !c.reversed)
                    .map((c: Row) => ({
                      value: String(c.consumption_id),
                      label: `#${c.consumption_id} · ${c.output_item} · ${qty(c.qty)} ${c.uom} · ${dt(c.as_of)}`,
                    })),
                ]}
              />
            </Field>
            <Field label="AGREEMENT" required>
              <Select
                value={oc.scheme_code}
                onChange={(v: string) => {
                  setOc(x => ({ ...x, scheme_code: v }))
                  setOres(null)
                }}
                options={[
                  { value: '', label: '—' },
                  ...(om?.schemes || []).map((s: Row) => ({
                    value: s.scheme_code ?? '',
                    label: `${s.scheme_code} · ${s.name_en || ''}`,
                  })),
                ]}
              />
            </Field>
            <Field label="EX-WORKS VALUE">
              <Input
                value={oc.ex_works}
                placeholder="Total, in organization currency"
                onChange={e => setOc(x => ({ ...x, ex_works: e.target.value }))}
              />
            </Field>
            <Field label="REFERENCE">
              <Input
                value={oc.reference}
                placeholder="Certificate or declaration no"
                onChange={e => setOc(x => ({ ...x, reference: e.target.value }))}
              />
            </Field>
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
              <Btn variant="ghost" disabled={busy} onClick={() => checkOrigin(false)}>
                {busy ? 'WORKING…' : 'CHECK'}
              </Btn>
              {canEdit && (
                <Btn disabled={busy || !ores} onClick={() => checkOrigin(true)}>
                  SAVE RESULT
                </Btn>
              )}
            </div>
          </div>

          {ores && (
            <div style={{ marginTop: 16 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
                <Badge color={ores.qualifies ? '#22C55E' : '#EF4444'}>
                  {ores.qualifies ? 'QUALIFIES' : 'DOES NOT QUALIFY'}
                </Badge>
                <span style={monoTd}>
                  {ores.scheme_code} · {ores.item_code}
                  {ores.hs_code ? ` · HS ${ores.hs_code}` : ''} · {qty(ores.qty)} {ores.uom} · {dt(ores.as_of)}
                  {ores.determination_id ? ` · SAVED AS #${ores.determination_id}` : ''}
                </span>
              </div>
              {rulesTable(ores.rules || [])}
              <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '14px 0 6px' }}>ORIGIN SHARE</div>
              {contentTable(ores.content || [])}
            </div>
          )}
        </div>
      )}

      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '24px 0 8px' }}>SAVED RESULTS</div>
      {(om?.results || []).length === 0 ? (
        <Empty>NO RESULTS SAVED YET</Empty>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                {CHECK_COLS.map(h => (
                  <Th key={h}>{h}</Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(om?.results || []).map((d: Row) => (
                <tr key={d.id}>
                  <Td style={monoTd}>{d.id}</Td>
                  <Td style={monoTd}>{d.consumption_id ? `#${d.consumption_id}` : d.lot_no || ''}</Td>
                  <Td style={monoTd}>{d.item_code}</Td>
                  <Td style={monoTd}>{d.scheme_code}</Td>
                  <Td>{dt(d.as_of)}</Td>
                  <Td style={numTd}>{qty(d.ex_works)}</Td>
                  <Td style={monoTd}>{d.reference || ''}</Td>
                  <Td>
                    <Badge color={d.qualifies ? '#22C55E' : '#EF4444'}>
                      {d.qualifies ? 'QUALIFIES' : 'DOES NOT QUALIFY'}
                    </Badge>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '24px 0 8px' }}>AGREEMENTS AND RULES</div>
      {(om?.schemes || []).map((s: Row) => (
        <div key={s.scheme_code} style={{ marginBottom: 10 }}>
          <div style={{ fontFamily: mono, fontSize: 12, color: C.text }}>
            {s.scheme_code} · {s.name_en || ''}
          </div>
          {(s.rules || []).map((r: Row, i: number) => (
            <div
              key={i}
              style={{
                fontFamily: exo,
                fontSize: 12,
                color: C.muted,
                display: 'flex',
                gap: 8,
                flexWrap: 'wrap',
                alignItems: 'center',
                marginLeft: 12,
              }}
            >
              <span style={monoTd}>
                {r.rule_set} · {r.rule_code}
                {r.hs_prefix ? ` · HS ${r.hs_prefix}` : ''} · {r.group_code}{' '}
                <span>{r.measure === 'MIN_PCT' ? 'AT LEAST' : 'AT MOST'}</span> {qty(r.pct)}%
              </span>
              {r.provisional && <Badge color="#A855F7">PROVISIONAL</Badge>}
              {r.source && <span style={{ color: C.faint }}>{r.source}</span>}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
