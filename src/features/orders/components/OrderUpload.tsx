'use client'
import type { OrdersM } from './useOrders'
import { Btn, C, Drawer, exo, mono } from '@/shared/ui/kit'
import ImportMapper from './ImportMapper'
import { money } from '../lib/ordersShared'

const COLS = ['ORDER NO', 'DATE', 'EXTERNAL ORGANIZATION', 'TAX ID', 'INCOTERM', 'GOODS & SERVICES', 'TOTAL', 'CHECK']

export default function OrderUpload({ m }: { m: OrdersM }) {
  const {
    kind,
    isManager,
    incoterms,
    uoms,
    flash,
    node,
    company,
    parties,
    busy,
    editPreview,
    importPreview,
    mapper,
    mapperAi,
    mapperDone,
    onExisting,
    onlyProblems,
    preview,
    reading,
    setMapper,
    setOnExisting,
    setOnlyProblems,
    setPreview,
    cellIn,
    th,
    td,
    num,
  } = m
  return (
    <>
      {/* Upload preview */}
      <Drawer
        open={!!preview}
        onClose={() => setPreview(null)}
        kicker="UPLOAD"
        title={(preview?.file || '').toUpperCase()}
        footer={
          <>
            <Btn variant="ghost" color={C.muted} onClick={() => setPreview(null)}>
              CLOSE
            </Btn>
            <Btn disabled={busy || !preview?.orders.some(o => !o.problems.length)} onClick={importPreview}>
              {busy
                ? reading || 'IMPORTING…'
                : `IMPORT ${(preview?.orders.filter(o => !o.problems.length).length || 0).toLocaleString()} ${kind === 'PO' ? 'POS' : 'SOS'}`}
            </Btn>
          </>
        }
      >
        {preview && (
          <>
            {preview.problems.map(p => (
              <div key={p} style={{ color: C.red, fontFamily: exo, fontSize: 13 }}>
                ✗ {p}
              </div>
            ))}
            {preview.ai && (
              <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.5 }}>
                AI organised this file into {preview.orders.length} {preview.orders.length === 1 ? 'order' : 'orders'}.
                Check it before importing: fix the header values here if needed. An external organization without a tax
                ID gets a temporary ID (TMP-…) that you verify later.
              </div>
            )}
            {preview.notes.length > 0 && (
              <div
                style={{
                  border: `1px solid ${C.amber}55`,
                  borderRadius: 8,
                  padding: '8px 12px',
                  fontFamily: exo,
                  fontSize: 13,
                  color: C.amber,
                }}
              >
                {preview.notes.map(n => (
                  <div key={n}>• {n}</div>
                ))}
              </div>
            )}
            {preview.stats && (
              <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontFamily: exo, fontSize: 13, color: C.sec }}>
                <span>
                  <b style={{ color: C.text }}>{preview.stats.rows.toLocaleString()}</b> rows read
                </span>
                <span>
                  <b style={{ color: C.text }}>{preview.orders.length.toLocaleString()}</b> orders,{' '}
                  <b style={{ color: C.text }}>{preview.stats.lines.toLocaleString()}</b> items
                </span>
                {preview.stats.noOrder > 0 && (
                  <span>{preview.stats.noOrder.toLocaleString()} rows without an order number left out</span>
                )}
                {preview.stats.noItem > 0 && (
                  <span>{preview.stats.noItem.toLocaleString()} lines without a goods/service code skipped</span>
                )}
                {preview.stats.duplicates > 0 && (
                  <span>{preview.stats.duplicates.toLocaleString()} repeated rows counted once</span>
                )}
              </div>
            )}
            {preview.failures && preview.failures.length > 0 && (
              <div
                style={{
                  border: `1px solid ${C.red}55`,
                  borderRadius: 8,
                  padding: '8px 12px',
                  fontFamily: exo,
                  fontSize: 13,
                  color: C.red,
                }}
              >
                <div style={{ marginBottom: 4 }}>
                  {`${preview.failures.length} ${preview.failures.length === 1 ? 'order was' : 'orders were'} not imported:`}
                </div>
                {preview.failures.slice(0, 15).map((x, i) => (
                  <div key={i}>• {x}</div>
                ))}
                {preview.failures.length > 15 && <div>{`…and ${preview.failures.length - 15} more`}</div>}
              </div>
            )}
            {preview.orders.length > 0 && (
              <div
                style={{
                  display: 'flex',
                  gap: 16,
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  fontFamily: exo,
                  fontSize: 13,
                  color: C.sec,
                }}
              >
                <span>
                  {preview.orders.filter(o => !o.problems.length).length.toLocaleString()} ready ·{' '}
                  {preview.orders.filter(o => o.problems.length).length.toLocaleString()} with a problem (skipped)
                </span>
                <span style={{ flex: 1 }} />
                <span>If an order is already in the portal:</span>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="onexisting"
                    checked={onExisting === 'skip'}
                    onChange={() => setOnExisting('skip')}
                  />{' '}
                  Skip it
                </label>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="onexisting"
                    checked={onExisting === 'update'}
                    onChange={() => setOnExisting('update')}
                  />{' '}
                  Update it from the file
                </label>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                  <input type="checkbox" checked={onlyProblems} onChange={e => setOnlyProblems(e.target.checked)} />{' '}
                  Show only problems
                </label>
              </div>
            )}
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 980 }}>
                <thead>
                  <tr>
                    {COLS.map(h => (
                      <th key={h} style={th}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.orders
                    .filter(o => !onlyProblems || o.problems.length)
                    .slice(0, 200)
                    .map(o => {
                      const p = parties.find(
                        x =>
                          (o.partner_key && x.key === o.partner_key) ||
                          (!!o.stakeholder_id && x.id === o.stakeholder_id),
                      )
                      const ok = !o.problems.length
                      return (
                        <tr key={o.row} style={{ background: ok ? undefined : 'rgba(239,68,68,0.04)' }}>
                          <td style={td}>
                            <input
                              aria-label="Order number"
                              value={o.order_no}
                              onChange={e => editPreview(o.row, { order_no: e.target.value })}
                              style={{ ...cellIn, minWidth: 120 }}
                            />
                          </td>
                          <td style={td}>
                            <input
                              aria-label="Order date"
                              type="date"
                              value={o.order_date}
                              onChange={e => editPreview(o.row, { order_date: e.target.value })}
                              style={{ ...cellIn, minWidth: 130 }}
                            />
                          </td>
                          <td style={td}>
                            {p ? (
                              <span style={{ color: C.text }}>{p.name}</span>
                            ) : (
                              <input
                                aria-label="External organization name"
                                value={o.stakeholder?.name || ''}
                                onChange={e =>
                                  editPreview(o.row, x => ({
                                    stakeholder: {
                                      ...(x.stakeholder || { tax_id: '', country: 'EG' }),
                                      name: e.target.value,
                                    },
                                  }))
                                }
                                style={{ ...cellIn, minWidth: 160 }}
                              />
                            )}
                            {!p && (
                              <div style={{ fontFamily: mono, fontSize: 11, color: C.amber, marginTop: 3 }}>
                                NEW{isManager ? '' : ' · NEEDS APPROVAL'}
                              </div>
                            )}
                          </td>
                          <td style={td}>
                            {p ? (
                              <span style={{ fontFamily: mono, fontSize: 13 }}>{p.tax_id}</span>
                            ) : (
                              <input
                                aria-label="External organization tax ID"
                                placeholder="Empty = temporary ID"
                                value={o.stakeholder?.tax_id || ''}
                                onChange={e =>
                                  editPreview(o.row, x => ({
                                    stakeholder: {
                                      ...(x.stakeholder || { name: '', country: 'EG' }),
                                      tax_id: e.target.value,
                                    },
                                  }))
                                }
                                style={{ ...cellIn, minWidth: 140 }}
                              />
                            )}
                            {!p && !o.stakeholder?.tax_id && (
                              <div style={{ fontFamily: mono, fontSize: 11, color: C.purple, marginTop: 3 }}>
                                TEMP ID UNTIL VERIFIED
                              </div>
                            )}
                          </td>
                          <td style={td}>
                            <select
                              aria-label="Incoterm"
                              value={o.incoterm}
                              onChange={e => editPreview(o.row, { incoterm: e.target.value })}
                              style={{ ...cellIn, minWidth: 80 }}
                            >
                              <option value="">—</option>
                              {incoterms.map(i => (
                                <option key={i.code} value={i.code}>
                                  {i.code}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td style={{ ...td, ...num }}>{o.lines.length}</td>
                          <td style={{ ...td, ...num }}>
                            {money(
                              o.lines.reduce(
                                (s, l) => s + Math.round((l.qty || 0) * (l.unit_price || 0) * 100) / 100,
                                0,
                              ),
                            )}
                            {o.currency ? ` ${o.currency}` : ''}
                          </td>
                          <td style={{ ...td, color: ok ? C.green : C.red, fontSize: 13, maxWidth: 260 }}>
                            {ok ? 'Ready' : o.problems.map(x => <div key={x}>{x}</div>)}
                          </td>
                        </tr>
                      )
                    })}
                </tbody>
              </table>
            </div>
            {preview.orders.filter(o => !onlyProblems || o.problems.length).length > 200 && (
              <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>
                Showing the first 200 orders. All{' '}
                {preview.orders.filter(o => !onlyProblems || o.problems.length).length.toLocaleString()} are included
                when you import.
              </div>
            )}
          </>
        )}
      </Drawer>
      {mapper && (
        <ImportMapper
          open
          rows={mapper.rows}
          fileName={mapper.fileName}
          note={mapper.note}
          kind={kind}
          company={company}
          uomCodes={uoms.map(u => u.code)}
          onClose={() => setMapper(null)}
          onApply={mapperDone}
          onAi={mapper.rows.length <= 600 ? mapperAi : undefined}
          flash={flash}
        />
      )}
      {node}
    </>
  )
}
