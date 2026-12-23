'use client'
import type { CustodyM } from './useCustody'
import { Badge, Btn, C, Empty, Field, Input, Panel, Td, Th, exo, mono } from '@/shared/ui/kit'
import {
  Row,
  ruleTr,
  REGIMES,
  REASONS,
  SUBJECTS,
  SUBJECT_LABEL,
  TREATMENTS,
  TR_LABEL,
  TR_COLOR,
  qty,
  dt,
  today,
  regimeLabel,
  DECL_REGIME,
  nameOf,
  Search,
} from './custody-shared'
import { numTd, monoTd, note, tr, linesTable, allocTable } from './custody-tables'
import { OriginTab } from './custody-origin'

export default function CustodyTabs({ m }: { m: CustodyM }) {
  const {
    supabase,
    flash,
    homeV,
    tab,
    busy,
    setSite,
    setRel,
    openOnly,
    setOpenOnly,
    q,
    setQ,
    ex,
    setEx,
    res,
    setRes,
    orgSeen,
    icd,
    setRecv,
    call,
    canEdit,
    schemes,
    sites,
    custody,
    rule,
    tabBtn,
    build,
    openView,
  } = m
  return (
    <>
      <Panel>
        <div style={{ padding: 12, borderBottom: `1px solid ${C.border}`, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {tabBtn('CUS', 'CUSTODY', (homeV.custody || []).length)}
          {tabBtn('ICD', 'IMPORT DECLARATIONS (ICD)')}
          {tabBtn('LOSS', 'LOSS RULES')}
          {tabBtn('EXP', 'EXPORT CONSUMPTION', (homeV.consumptions || []).length)}
          {tabBtn('ORG', 'ORIGIN')}
        </div>

        {tab === 'CUS' && (
          <div style={{ padding: 12 }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
              <div style={{ width: 280 }}>
                <Input value={q} placeholder="Search goods, lot or declaration" onChange={e => setQ(e.target.value)} />
              </div>
              <label
                style={{
                  fontFamily: exo,
                  fontSize: 12,
                  color: C.muted,
                  display: 'flex',
                  gap: 6,
                  alignItems: 'center',
                  cursor: 'pointer',
                }}
              >
                <input type="checkbox" checked={openOnly} onChange={e => setOpenOnly(e.target.checked)} /> ONLY LOTS
                WITH A BALANCE
              </label>
            </div>
            {custody.length === 0 ? (
              <Empty>NO IMPORTED LOTS UNDER CUSTODY</Empty>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      {[
                        'GOODS/SERVICE',
                        'LOT',
                        'SITE',
                        'REGIME',
                        'ORIGIN',
                        'DECLARATION',
                        'RECEIVED',
                        'USED IN EXPORTS',
                        'RELEASED',
                        'BALANCE',
                        'UNIT',
                        'DEADLINE',
                        '',
                      ].map(h => (
                        <Th key={h}>{h}</Th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {custody.map((b: Row) => (
                      <tr key={b.item_code + '|' + b.lot_no}>
                        <Td>
                          <div style={monoTd}>{b.item_code}</div>
                          <div style={{ fontFamily: exo, fontSize: 11, color: C.faint }}>{nameOf(b)}</div>
                        </Td>
                        <Td style={monoTd}>{b.lot_no}</Td>
                        <Td style={monoTd}>{b.site_code}</Td>
                        <Td>{regimeLabel(b.customs_regime)}</Td>
                        <Td style={monoTd}>{b.origin_country || ''}</Td>
                        <Td style={monoTd}>{b.declaration_ref || ''}</Td>
                        <Td style={numTd}>{qty(b.received_qty)}</Td>
                        <Td style={numTd}>
                          {qty(Number(b.export_written_off_qty || 0) + Number(b.consumed_qty || 0))}
                        </Td>
                        <Td style={numTd}>{qty(b.released_qty)}</Td>
                        <Td style={{ ...numTd, fontWeight: 600 }}>{qty(b.balance_qty)}</Td>
                        <Td style={monoTd}>{b.uom}</Td>
                        <Td>
                          {b.deadline ? (
                            <span
                              style={{
                                color:
                                  (b.days_left ?? 0) < 0 ? '#EF4444' : (b.days_left ?? 0) <= 30 ? '#F97316' : C.text,
                                fontFamily: mono,
                                fontSize: 12,
                              }}
                            >
                              {dt(b.deadline)}
                            </span>
                          ) : (
                            ''
                          )}
                        </Td>
                        <Td>
                          {canEdit && Number(b.balance_qty) > 0 && (
                            <Btn
                              variant="ghost"
                              onClick={() =>
                                setRel({
                                  item_code: b.item_code,
                                  lot_no: b.lot_no,
                                  max: b.balance_qty,
                                  uom: b.uom,
                                  reason: 'LOCAL_USE_DUTY_PAID',
                                  released_on: today(),
                                })
                              }
                            >
                              RELEASE
                            </Btn>
                          )}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '20px 0 8px' }}>CUSTOMS SITES</div>
            {sites.length === 0 ? (
              <Empty>NO SITES YET</Empty>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    {['SITE', 'NAME', 'REGIME', 'FROM', 'TO', 'LOTS'].map(h => (
                      <Th key={h}>{h}</Th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sites.map((s: Row) => (
                    <tr
                      key={s.site_code}
                      onClick={() => canEdit && setSite({ ...s })}
                      style={{ cursor: canEdit ? 'pointer' : 'default' }}
                    >
                      <Td style={monoTd}>{s.site_code}</Td>
                      <Td>{s.name_en || s.name_ar}</Td>
                      <Td>{regimeLabel(s.customs_regime)}</Td>
                      <Td>{dt(s.effective_from)}</Td>
                      <Td>{dt(s.effective_to)}</Td>
                      <Td style={numTd}>{s.lots}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {(homeV.releases || []).length > 0 && (
              <>
                <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '20px 0 8px' }}>
                  RELEASES WITHOUT EXPORT
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      {['#', 'GOODS/SERVICE', 'LOT', 'REASON', 'QTY', 'DATE', 'DECLARATION', ''].map(h => (
                        <Th key={h}>{h}</Th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(homeV.releases || []).map((r: Row) => (
                      <tr key={r.release_id}>
                        <Td style={monoTd}>
                          {r.release_id}
                          {r.kind === 'REVERSAL' ? ` ↩ ${r.reverses_id}` : ''}
                        </Td>
                        <Td style={monoTd}>{r.item_code}</Td>
                        <Td style={monoTd}>{r.lot_no}</Td>
                        <Td>
                          {r.kind === 'REVERSAL'
                            ? 'REVERSAL'
                            : REASONS.find(x => x.value === r.reason)?.label || r.reason}
                        </Td>
                        <Td style={numTd}>
                          {r.kind === 'REVERSAL' ? '-' : ''}
                          {qty(r.qty)}
                        </Td>
                        <Td>{dt(r.released_on)}</Td>
                        <Td style={monoTd}>{r.declaration_ref || ''}</Td>
                        <Td>
                          {canEdit && r.kind === 'RELEASE' && !r.reversed && (
                            <Btn
                              variant="ghost"
                              color={C.muted}
                              onClick={() => {
                                if (window.confirm('Reverse this release? The quantity comes back into custody.'))
                                  call('fn_cmp_release_reverse', { p_release_id: r.release_id }, 'REVERSED')
                              }}
                            >
                              REVERSE
                            </Btn>
                          )}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        )}

        {tab === 'ICD' && (
          <div style={{ padding: 12 }}>
            {note(
              'Each released import customs declaration (ICD) line becomes its own custody lot (ICD no/line no) with the origin, regime, value and release date of the ICD. Every export deducts from the ICDs, nearest deadline first. Duty-paid ICDs are tracked too.',
            )}
            {!icd ? (
              <Empty>LOADING…</Empty>
            ) : (icd.icds || []).length === 0 ? (
              <Empty>NO IMPORT DECLARATIONS YET. ADD THEM ON THE CUSTOMS PAGE.</Empty>
            ) : (
              (icd.icds || []).map((d: Row) => {
                const open = (d.lines || []).some((l: Row) => !l.received && l.item_code)
                return (
                  <div key={d.declaration_id} style={{ marginBottom: 18 }}>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
                      <span style={{ fontFamily: mono, fontSize: 13, color: C.text }}>{d.declaration_no || '—'}</span>
                      <Badge color={C.blue}>{DECL_REGIME[d.regime ?? ''] || d.regime}</Badge>
                      <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>
                        {d.status} · {dt(d.released_at)}
                      </span>
                      {canEdit && open && d.status === 'RELEASED' && (
                        <span style={{ marginLeft: 'auto' }}>
                          <Btn
                            onClick={() =>
                              setRecv({
                                declaration_id: d.declaration_id,
                                declaration_no: d.declaration_no,
                                site_code: sites[0]?.site_code || '',
                              })
                            }
                          >
                            RECEIVE INTO CUSTODY
                          </Btn>
                        </span>
                      )}
                    </div>
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead>
                          <tr>
                            {[
                              'LINE',
                              'GOODS/SERVICE',
                              'ORIGIN',
                              'IMPORTED',
                              'UNIT',
                              'LOT',
                              'REGIME',
                              'USED IN EXPORTS',
                              'RELEASED',
                              'BALANCE',
                              'DEADLINE',
                              'EXPORTS',
                            ].map(h => (
                              <Th key={h}>{h}</Th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {(d.lines || []).map((l: Row) => (
                            <tr key={l.line_id}>
                              <Td style={monoTd}>{l.line_no}</Td>
                              <Td>
                                <div style={monoTd}>{l.item_code || ''}</div>
                                <div style={{ fontFamily: exo, fontSize: 11, color: C.faint }}>
                                  {l.description || ''}
                                </div>
                              </Td>
                              <Td style={monoTd}>
                                {l.origin_country || ''}
                                {l.preference && l.preference !== 'NONE' ? ` · ${l.preference}` : ''}
                              </Td>
                              <Td style={numTd}>{qty(l.quantity)}</Td>
                              <Td style={monoTd}>{l.uom || ''}</Td>
                              <Td style={monoTd}>
                                {l.received ? l.lot_no : <Badge color={C.muted}>NOT RECEIVED</Badge>}
                              </Td>
                              <Td>{l.customs_regime ? regimeLabel(l.customs_regime) : ''}</Td>
                              <Td style={numTd}>{l.received ? qty(l.written_off_qty) : ''}</Td>
                              <Td style={numTd}>{l.received ? qty(l.released_qty) : ''}</Td>
                              <Td style={{ ...numTd, fontWeight: 600 }}>{l.received ? qty(l.balance_qty) : ''}</Td>
                              <Td style={monoTd}>{dt(l.deadline)}</Td>
                              <Td style={{ fontFamily: mono, fontSize: 11 }}>
                                {(l.used_by || []).map((u: Row) => (
                                  <span
                                    key={u.consumption_id}
                                    onClick={() => openView(Number(u.consumption_id))}
                                    style={{
                                      cursor: 'pointer',
                                      textDecoration: u.reversed ? 'line-through' : 'underline',
                                      marginRight: 6,
                                    }}
                                  >{`#${u.consumption_id} ${qty(u.qty)}`}</span>
                                ))}
                              </Td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        )}

        {tab === 'LOSS' && (
          <div style={{ padding: 12 }}>
            {note(
              'How each scheme treats each kind of loss and each scrap, by-product or co-product line when an export is written off. Check them against your customs approval.',
            )}
            {schemes.length === 0 ? (
              <Empty>NO SCHEMES FOR THIS COUNTRY</Empty>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <Th>LOSS OR LINE</Th>
                      {schemes.map((s: Row) => (
                        <Th key={s.scheme_code}>
                          {s.scheme_code} · {(REGIMES.find(r => r.value === s.kind) || { label: s.kind }).label}
                        </Th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {SUBJECTS.map(subj => (
                      <tr key={subj}>
                        <Td>{SUBJECT_LABEL[subj]}</Td>
                        {schemes.map((s: Row) => {
                          const r = rule(s.scheme_code ?? '', subj)
                          return (
                            <Td key={s.scheme_code}>
                              {canEdit ? (
                                <select
                                  value={ruleTr(r)}
                                  disabled={busy}
                                  onChange={e =>
                                    call(
                                      'fn_cmp_loss_rule_save',
                                      {
                                        p_scheme: s.scheme_code,
                                        p_subject: subj,
                                        p_treatment: e.target.value,
                                        p_confirmed_ref: r?.confirmed_ref || null,
                                        p_note: r?.note || null,
                                      },
                                      'Saved',
                                    )
                                  }
                                  style={{
                                    background: C.bg,
                                    color: TR_COLOR[ruleTr(r) || 'UNSET'],
                                    border: `1px solid ${C.border}`,
                                    borderRadius: 6,
                                    padding: '5px 6px',
                                    fontFamily: exo,
                                    fontSize: 12,
                                  }}
                                >
                                  {!r && <option value="">NOT SET</option>}
                                  {TREATMENTS.map(t => (
                                    <option key={t.value} value={t.value}>
                                      {t.label}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <Badge color={TR_COLOR[ruleTr(r) || 'UNSET']}>{TR_LABEL[ruleTr(r) || 'UNSET']}</Badge>
                              )}
                            </Td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {note(
              'WRITE OFF: counted as used for the export. DUTY PAYABLE: duty is due on it. DEDUCT: reduces the write-off or the refund. IGNORE: not counted.',
            )}
          </div>
        )}

        {tab === 'EXP' && (
          <div style={{ padding: 12 }}>
            {note(
              'Works out which inputs an exported quantity used, through the customs-approved recipe valid on the export date, with losses, scrap and by-products, and deducts them from the import declarations (ICD) in custody: hand-picked ICDs first, then the nearest deadline. PREVIEW changes nothing; SAVE freezes it.',
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 12 }}>
              <Field label="EXPORTED GOODS" required>
                <Search
                  rpc="fn_bom_item_search"
                  supabase={supabase}
                  value={ex.item_code}
                  placeholder="Code or name"
                  keyOf={h => h.item_code}
                  render={h => `${h.item_code} · ${nameOf(h)}${h.has_recipe ? '' : ' · NO RECIPE'}`}
                  onPick={h => {
                    setEx(x => ({ ...x, item_code: h.item_code }))
                    setRes(null)
                  }}
                />
              </Field>
              <Field label="QUANTITY" required>
                <Input value={ex.qty} onChange={e => setEx(x => ({ ...x, qty: e.target.value }))} />
              </Field>
              <Field label="EXPORT DATE">
                <Input type="date" value={ex.as_of} onChange={e => setEx(x => ({ ...x, as_of: e.target.value }))} />
              </Field>
              <Field label="BATCH SIZE">
                <Input
                  value={ex.batch_qty}
                  placeholder="Same as quantity"
                  onChange={e => setEx(x => ({ ...x, batch_qty: e.target.value }))}
                />
              </Field>
              <Field label="VARIANT CHOICES">
                <Input
                  value={ex.choices}
                  placeholder="SIZE=XL, WIDTH=150"
                  onChange={e => setEx(x => ({ ...x, choices: e.target.value }))}
                />
              </Field>
              <Field label="EXPORTED LOT">
                <Input
                  value={ex.output_lot}
                  onChange={e => setEx(x => ({ ...x, output_lot: e.target.value.toUpperCase() }))}
                />
              </Field>
              <Field label="HAND-PICKED ICDS">
                <Input
                  value={ex.pick}
                  placeholder="ITEM=ICD/1, ICD/2; ITEM2=ICD/3"
                  onChange={e => setEx(x => ({ ...x, pick: e.target.value }))}
                />
              </Field>
              <Field label="SCHEMES">
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', paddingTop: 6 }}>
                  {schemes.map((s: Row) => (
                    <label
                      key={s.scheme_code}
                      style={{
                        fontFamily: mono,
                        fontSize: 12,
                        color: C.text,
                        display: 'flex',
                        gap: 4,
                        alignItems: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={ex.schemes.includes(s.scheme_code ?? '')}
                        onChange={e =>
                          setEx(x => ({
                            ...x,
                            schemes: e.target.checked
                              ? [...x.schemes, s.scheme_code ?? '']
                              : x.schemes.filter((c: string) => c !== s.scheme_code),
                          }))
                        }
                      />
                      {s.scheme_code}
                    </label>
                  ))}
                </div>
              </Field>
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                <Btn variant="ghost" disabled={busy} onClick={() => build(false)}>
                  {busy ? 'WORKING…' : 'PREVIEW'}
                </Btn>
                {canEdit && (
                  <Btn
                    disabled={busy || !res}
                    onClick={() => {
                      if (window.confirm('Freeze this export consumption and write the custody off?')) build(true)
                    }}
                  >
                    SAVE
                  </Btn>
                )}
              </div>
            </div>

            {res && (
              <div style={{ marginTop: 16 }}>
                <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginBottom: 6 }}>
                  {res.committed ? `SAVED AS #${res.consumption_id}` : 'PREVIEW'} · {res.item_code} · {qty(res.qty)}{' '}
                  {res.uom} · RECIPE {res.recipe_id} V{res.recipe_version}
                  {res.approval_id ? ` · CUSTOMS NORM ${res.approval_id}` : ' · ENGINEERING RECIPE'}
                </div>
                <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '10px 0 6px' }}>
                  TOTALS PER INPUT
                </div>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr>
                        {['GOODS/SERVICE', 'UNIT', 'TREATMENT'].map(h => (
                          <Th key={h}>{h}</Th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(res.totals_by_item || {}).map(([code, t]) => {
                        const { uom, ...rest } = t
                        return (
                          <tr key={code}>
                            <Td style={monoTd}>{code}</Td>
                            <Td style={monoTd}>{uom}</Td>
                            <Td>{tr(rest as Row['treatment'])}</Td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '14px 0 6px' }}>
                  LOTS TAKEN FROM CUSTODY
                </div>
                {allocTable(res.allocations || [])}
                {(res.not_in_custody || []).length > 0 && (
                  <>
                    <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '14px 0 6px' }}>
                      NOT IN CUSTODY
                    </div>
                    {note(
                      (res.not_in_custody || [])
                        .map((n: Row) => `${n.item_code}: ${qty(n.qty_not_in_custody)}`)
                        .join(' · '),
                    )}
                  </>
                )}
                <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '14px 0 6px' }}>ALL LEVELS</div>
                {linesTable(res.lines || [], true)}
              </div>
            )}

            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '24px 0 8px' }}>
              SAVED EXPORT CONSUMPTIONS
            </div>
            {(homeV.consumptions || []).length === 0 ? (
              <Empty>NONE SAVED YET</Empty>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      {['#', 'GOODS/SERVICE', 'LOT', 'QTY', 'DATE', 'SCHEMES', 'LINES', 'STATUS'].map(h => (
                        <Th key={h}>{h}</Th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(homeV.consumptions || []).map((c: Row) => (
                      <tr
                        key={c.consumption_id}
                        onClick={() => openView(Number(c.consumption_id))}
                        style={{ cursor: 'pointer' }}
                      >
                        <Td style={monoTd}>{c.consumption_id}</Td>
                        <Td>
                          <div style={monoTd}>{c.output_item}</div>
                          <div style={{ fontFamily: exo, fontSize: 11, color: C.faint }}>{nameOf(c)}</div>
                        </Td>
                        <Td style={monoTd}>{c.output_lot || ''}</Td>
                        <Td style={numTd}>
                          {qty(c.qty)} {c.uom}
                        </Td>
                        <Td>{dt(c.as_of)}</Td>
                        <Td style={monoTd}>{(c.scheme_codes || []).join(', ')}</Td>
                        <Td style={numTd}>{c.lines as unknown as number /* a count in this list */}</Td>
                        <Td>
                          {c.kind === 'REVERSAL' ? (
                            <Badge color={C.muted}>{`REVERSAL OF #${c.reverses_id}`}</Badge>
                          ) : c.reversed ? (
                            <Badge color={C.muted}>REVERSED</Badge>
                          ) : (
                            <Badge color="#22C55E">ACTIVE</Badge>
                          )}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
        {orgSeen && (
          <div style={{ display: tab === 'ORG' ? undefined : 'none' }}>
            <OriginTab supabase={supabase} flash={flash} home={homeV} canEdit={canEdit} />
          </div>
        )}
      </Panel>
    </>
  )
}
