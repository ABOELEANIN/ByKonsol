'use client'
import type { OrdersM } from './useOrders'
import CurrencySelect from '@/shared/ui/CurrencySelect'
import { Btn, C, Drawer, Field, Input, exo, mono } from '@/shared/ui/kit'
import ItemCell from './ItemCell'
import CompanyColumnsButton, { CompanyCellInput, CompanyFields } from '@/features/master-data/companyColumns'
import { LinkPicker } from './OrderLinks'
import { CATEGORIES, money } from '../lib/ordersShared'

export default function OrderEditor({ m }: { m: OrdersM }) {
  const {
    kind,
    isManager,
    incoterms,
    uoms,
    supabase,
    flash,
    L,
    company,
    headCols,
    reloadHead,
    lineCols,
    reloadLine,
    orders,
    busy,
    linking,
    setLinking,
    loadLinks,
    lock,
    draft,
    setDraft,
    newParty,
    setNewParty,
    partyLabel,
    partyText,
    pickParty,
    closeDraft,
    setLine,
    addLine,
    removeLine,
    saveDraft,
    rejecting,
    setRejecting,
    confirmReject,
    cellIn,
    th,
    td,
    num,
    draftTotal,
    approvedParties,
  } = m
  return (
    <>
      <LinkPicker
        supabase={supabase}
        order={linking}
        myKind={kind}
        flash={flash}
        onClose={() => setLinking(null)}
        onLinked={loadLinks}
        myOrders={orders.map(o => ({
          id: o.id,
          order_no: o.order_no,
          order_date: o.order_date,
          partner: o.stakeholders?.name || '',
          status: o.status,
        }))}
      />

      <Drawer
        open={!!rejecting}
        onClose={() => setRejecting(null)}
        width={460}
        kicker="REJECT LINK"
        title={
          rejecting
            ? `${rejecting.k.company.toUpperCase()} · ${rejecting.k.their_kind} ${rejecting.k.their_order_no}`
            : ''
        }
        footer={
          <>
            <Btn variant="ghost" color={C.muted} onClick={() => setRejecting(null)}>
              KEEP THE LINK
            </Btn>
            <Btn color={C.red} disabled={busy} onClick={confirmReject}>
              {busy ? 'SAVING…' : 'NOT THIS ORDER'}
            </Btn>
          </>
        }
      >
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.6 }}>
          {rejecting?.k.company} linked their {rejecting?.k.their_kind} {rejecting?.k.their_order_no} to this order. If
          that is wrong, say so and they can link the right one.
        </div>
        <Field label="WHY (OPTIONAL)">
          <Input
            value={rejecting?.note || ''}
            onChange={e => setRejecting(r => r && { ...r, note: e.target.value })}
            placeholder="It belongs to our PO-1022"
          />
        </Field>
      </Drawer>

      {/* New / edit order */}
      <Drawer
        open={!!draft}
        onClose={closeDraft}
        kicker={draft?.id ? `EDIT ${kind}` : `NEW ${kind}`}
        title={(draft?.order_no || L.one).toUpperCase()}
        footer={
          <>
            <span style={{ marginRight: 'auto', fontFamily: mono, fontSize: 13, color: C.text, alignSelf: 'center' }}>
              TOTAL {money(draftTotal)}
              {draft?.currency ? ` ${draft.currency}` : ''}
            </span>
            <Btn variant="ghost" color={C.muted} onClick={closeDraft}>
              CANCEL
            </Btn>
            <Btn disabled={busy || lock.lost} onClick={saveDraft}>
              {busy ? 'SAVING…' : `SAVE ${kind}`}
            </Btn>
          </>
        }
      >
        {draft && (
          <>
            {lock.lost && (
              <div
                role="alert"
                style={{
                  fontFamily: exo,
                  fontSize: 13,
                  color: C.amber,
                  border: `1px solid ${C.amber}`,
                  borderRadius: 6,
                  padding: '10px 14px',
                }}
              >
                Another person opened or changed this order while you were away. Close it and open it again to see the
                latest.
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>HEADER</div>
              <CompanyColumnsButton code={kind} small onChanged={reloadHead} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
              <Field label="EXTERNAL ORGANIZATION" required>
                {newParty ? (
                  <Btn small variant="ghost" color={C.sec} onClick={() => setNewParty(null)}>
                    CHOOSE AN EXISTING ONE INSTEAD
                  </Btn>
                ) : (
                  <>
                    <input
                      aria-label="External organization"
                      list="partner-list"
                      value={partyText}
                      style={cellIn}
                      placeholder={`Search ${approvedParties.length.toLocaleString()} external organizations by name, tax ID or code…`}
                      onChange={e => pickParty(e.target.value)}
                    />
                    <datalist id="partner-list">
                      {approvedParties.map(p => (
                        <option key={p.key} value={partyLabel(p)}>
                          {p.approval === 'pending' ? 'Awaiting approval' : p.category}
                        </option>
                      ))}
                    </datalist>
                    <button
                      type="button"
                      onClick={() =>
                        setNewParty({
                          name: partyText.split(' · ')[0] || '',
                          tax_id: '',
                          country: 'EG',
                          category: kind === 'PO' ? 'VENDOR' : 'CLIENT',
                        })
                      }
                      style={{
                        marginTop: 6,
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        color: C.amber,
                        fontFamily: mono,
                        fontSize: 12,
                        letterSpacing: '0.03em',
                        cursor: 'pointer',
                      }}
                    >
                      NOT IN THE LIST? + CREATE A NEW EXTERNAL ORGANIZATION
                    </button>
                  </>
                )}
              </Field>
              <Field label={L.no.toUpperCase()} required>
                <Input value={draft.order_no} onChange={e => setDraft({ ...draft, order_no: e.target.value })} />
              </Field>
              <Field label={L.date.toUpperCase()} required>
                <Input
                  type="date"
                  value={draft.order_date}
                  onChange={e => setDraft({ ...draft, order_date: e.target.value })}
                />
              </Field>
              <Field label="INCOTERM">
                <select
                  aria-label="Incoterm"
                  value={draft.incoterm}
                  onChange={e => setDraft({ ...draft, incoterm: e.target.value })}
                  style={cellIn}
                >
                  <option value="">Select…</option>
                  {incoterms.map(i => (
                    <option key={i.code} value={i.code}>
                      {i.code} · {i.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="CURRENCY">
                <CurrencySelect
                  value={draft.currency}
                  onChange={v => setDraft({ ...draft, currency: v })}
                  style={cellIn}
                />
              </Field>
            </div>

            {newParty && (
              <div
                style={{
                  border: `1px dashed ${C.amber}`,
                  borderRadius: 8,
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ fontFamily: exo, fontSize: 13, color: C.amber }}>
                  {isManager
                    ? 'New external organization. It is added to your organization when you save.'
                    : 'New external organization. The Logistics Manager has to approve it; the order shows as awaiting approval until then.'}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                  <Field label="NAME" required>
                    <Input value={newParty.name} onChange={e => setNewParty({ ...newParty, name: e.target.value })} />
                  </Field>
                  <Field label="TAX ID" required>
                    <Input
                      value={newParty.tax_id}
                      onChange={e => setNewParty({ ...newParty, tax_id: e.target.value })}
                    />
                  </Field>
                  <Field label="COUNTRY">
                    <Input
                      value={newParty.country}
                      maxLength={2}
                      onChange={e => setNewParty({ ...newParty, country: e.target.value.toUpperCase() })}
                    />
                  </Field>
                  <Field label="CATEGORY">
                    <select
                      aria-label="Category"
                      value={newParty.category}
                      onChange={e => setNewParty({ ...newParty, category: e.target.value })}
                      style={cellIn}
                    >
                      {CATEGORIES.map(c => (
                        <option key={c} value={c}>
                          {c.replace('_', ' ')}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              </div>
            )}

            <CompanyFields
              cols={headCols}
              values={draft.extra || {}}
              onChange={v => setDraft(d => d && { ...d, extra: v })}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6 }}>
              <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>DETAIL</div>
              <CompanyColumnsButton code={kind + '_LINE'} small onChanged={reloadLine} />
            </div>
            <div style={{ overflowX: 'auto', border: '1px solid var(--byk-border)', borderRadius: 8 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1100 }}>
                <thead>
                  <tr>
                    {[
                      'NO',
                      'GOODS/SERVICE CODE *',
                      'DESCRIPTION (ARABIC)',
                      'DESCRIPTION (ENGLISH)',
                      'UOM *',
                      'QTY *',
                      'HS CODE',
                      'UNIT PRICE *',
                      'TOTAL',
                      ...lineCols.map(c => `${c.label.toUpperCase()}${c.is_required ? ' *' : ''}`),
                      '',
                    ].map((h, k) => (
                      <th key={k} style={th}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {draft.lines.map((l, i) => (
                    <tr key={i}>
                      <td style={{ ...td, width: 60 }}>
                        <input
                          aria-label="Line number"
                          type="number"
                          min={1}
                          value={l.line_no}
                          onChange={e => setLine(i, { line_no: parseInt(e.target.value) || 0 })}
                          style={{ ...cellIn, width: 56 }}
                        />
                      </td>
                      <td style={td}>
                        <ItemCell
                          kind={kind}
                          company={company}
                          line={l}
                          uoms={uoms}
                          onPatch={p => setLine(i, p)}
                          style={cellIn}
                        />
                      </td>
                      <td style={td}>
                        <input
                          aria-label="Description Arabic"
                          dir="rtl"
                          lang="ar"
                          value={l.description_ar}
                          onChange={e => setLine(i, { description_ar: e.target.value })}
                          style={cellIn}
                        />
                      </td>
                      <td style={td}>
                        <input
                          aria-label="Description English"
                          value={l.description_en}
                          onChange={e => setLine(i, { description_en: e.target.value })}
                          style={cellIn}
                        />
                      </td>
                      <td style={{ ...td, width: 100 }}>
                        <select
                          aria-label="UOM"
                          value={l.uom}
                          onChange={e => setLine(i, { uom: e.target.value })}
                          style={cellIn}
                        >
                          <option value="">—</option>
                          {uoms.map(u => (
                            <option key={u.code} value={u.code}>
                              {u.code}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td style={{ ...td, width: 110 }}>
                        <input
                          aria-label="Quantity"
                          type="number"
                          min={0}
                          step="any"
                          value={l.qty || ''}
                          onChange={e => setLine(i, { qty: parseFloat(e.target.value) || 0 })}
                          style={{ ...cellIn, textAlign: 'right' }}
                        />
                      </td>
                      <td style={{ ...td, width: 120 }}>
                        <input
                          aria-label="HS code"
                          value={l.hs_code}
                          onChange={e => setLine(i, { hs_code: e.target.value })}
                          style={cellIn}
                        />
                      </td>
                      <td style={{ ...td, width: 130 }}>
                        <input
                          aria-label="Unit price"
                          type="number"
                          min={0}
                          step="any"
                          value={l.unit_price || ''}
                          onChange={e => setLine(i, { unit_price: parseFloat(e.target.value) || 0 })}
                          style={{ ...cellIn, textAlign: 'right' }}
                        />
                      </td>
                      <td style={{ ...td, ...num, width: 120, color: C.text }}>
                        {money(Math.round((l.qty || 0) * (l.unit_price || 0) * 100) / 100)}
                      </td>
                      {lineCols.map(c => (
                        <td key={c.col_key} style={{ ...td, minWidth: 130 }}>
                          <CompanyCellInput
                            col={c}
                            value={l.extra?.[c.col_key]}
                            style={cellIn}
                            onChange={v => setLine(i, { extra: { ...(l.extra || {}), [c.col_key]: v } })}
                          />
                        </td>
                      ))}
                      <td style={{ ...td, width: 40 }}>
                        {draft.lines.length > 1 && (
                          <button
                            type="button"
                            aria-label={`Remove line ${l.line_no}`}
                            onClick={() => removeLine(i)}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: C.red,
                              cursor: 'pointer',
                              fontSize: 14,
                            }}
                          >
                            ×
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <Btn small variant="ghost" color={C.blue} onClick={addLine}>
                + ADD GOODS/SERVICE
              </Btn>
            </div>
            <Field label="NOTES">
              <Input value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })} />
            </Field>
          </>
        )}
      </Drawer>
    </>
  )
}
