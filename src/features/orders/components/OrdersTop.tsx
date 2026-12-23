'use client'
import type { OrdersM } from './useOrders'
import { Btn, C, PageHeader, exo, mono } from '@/shared/ui/kit'
import { OrderEntryNote } from './OrderEntry'
import { Order, STATUS } from '../lib/ordersShared'

export default function OrdersTop({ m }: { m: OrdersM }) {
  const {
    kind,
    canEdit,
    isManager,
    isPlatform,
    companies,
    L,
    company,
    setCompany,
    orders,
    q,
    setQ,
    status,
    setStatus,
    originFilter,
    setOriginFilter,
    busy,
    shared,
    src,
    setSrc,
    T,
    companyLabel,
    pending,
    editable,
    entryMode,
    bulk,
    temps,
    startNew,
    decide,
    downloadForm,
    exportShown,
    fileRef,
    readFile,
    reading,
    verify,
    setVerify,
    verifyParty,
    sel,
  } = m
  return (
    <>
      <PageHeader
        kicker={company ? companyLabel(company).toUpperCase() : 'ALL ORGANIZATIONS'}
        title={L.many.toUpperCase()}
        sub={`${orders.length} ${orders.length === 1 ? 'ORDER' : 'ORDERS'}${shared.length ? ` · ${shared.length} FROM ${T.who}S ON THE PORTAL` : ''}${pending.length ? ` · ${pending.length} EXTERNAL ORGANIZATION${pending.length === 1 ? '' : 'S'} AWAITING APPROVAL` : ''}`}
        right={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Btn
              variant="ghost"
              color={C.sec}
              onClick={downloadForm}
              title="Excel form with a Header tab and a Detail tab"
            >
              DOWNLOAD FORM
            </Btn>
            {editable && entryMode.source && (
              <Btn
                variant="ghost"
                color={C.blue}
                disabled={!!reading}
                onClick={() => fileRef.current?.click()}
                title={
                  bulk
                    ? 'Any file: Excel (also old .xls), CSV, text, Word, PDF or a picture. Reports are matched column by column; documents are read by AI.'
                    : 'The filled-in order form'
                }
              >
                {bulk ? 'BULK UPLOAD (ANY FORMAT)' : 'UPLOAD FILLED FORM'}
              </Btn>
            )}
            {orders.length > 0 && (
              <Btn
                variant="ghost"
                color={C.sec}
                onClick={() => exportShown('xlsx')}
                title="The orders on screen, in the form layout"
              >
                DOWNLOAD EXCEL
              </Btn>
            )}
            {orders.length > 0 && (
              <Btn variant="ghost" color={C.sec} onClick={() => exportShown('csv')} title="One row per goods/service">
                DOWNLOAD CSV
              </Btn>
            )}
            {editable && entryMode.manual && <Btn onClick={startNew}>NEW {kind}</Btn>}
            <input
              ref={fileRef}
              type="file"
              hidden
              accept={
                bulk ? '.xlsx,.xlsm,.csv,.tsv,.txt,.json,.xml,.docx,.pdf,.png,.jpg,.jpeg,.webp,.gif,.xls,.doc' : '.xlsx'
              }
              onChange={e => e.target.files?.[0] && readFile(e.target.files[0])}
            />
          </div>
        }
      />

      {isPlatform && (
        <div style={{ marginBottom: 14, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>ORGANIZATION</span>
          <select aria-label="Organization" value={company} onChange={e => setCompany(e.target.value)} style={sel}>
            <option value="">All organizations (view only)</option>
            {companies.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {!company && (
            <span style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>
              Pick an organization to add, upload or approve.
            </span>
          )}
        </div>
      )}
      {!canEdit && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, marginBottom: 12 }}>
          You can view your organization&apos;s {L.many.toLowerCase()}. {kind === 'PO' ? 'Purchasing' : 'Sales'} and the
          Logistics Manager create and change them.
        </div>
      )}

      {!!company && <OrderEntryNote mode={entryMode.mode} kind={kind} />}

      {reading && (
        <div
          role="status"
          style={{
            background: 'rgba(56,189,248,0.08)',
            border: '1px solid rgba(56,189,248,0.35)',
            borderRadius: 10,
            padding: '10px 16px',
            marginBottom: 14,
            fontFamily: exo,
            fontSize: 14,
            color: C.blue,
          }}
        >
          {reading}
        </div>
      )}

      {/* External organizations with a temporary ID */}
      {temps.length > 0 && (
        <div
          style={{
            background: 'rgba(168,85,247,0.06)',
            border: '1px solid rgba(168,85,247,0.35)',
            borderRadius: 10,
            padding: '12px 16px',
            marginBottom: 14,
          }}
        >
          <div style={{ fontFamily: mono, fontSize: 12, color: C.purple, letterSpacing: '0.03em', marginBottom: 4 }}>
            TEMPORARY EXTERNAL ORGANIZATION IDS TO VERIFY
          </div>
          <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginBottom: 8 }}>
            These came without a tax ID. Type the real one; their orders' keys update, and a tax ID already in the
            portal joins that external organization.
          </div>
          {temps.map(p => (
            <div
              key={p.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '6px 0',
                flexWrap: 'wrap',
                borderTop: '1px solid rgba(168,85,247,0.15)',
              }}
            >
              <span style={{ fontFamily: exo, fontSize: 14, color: C.text, fontWeight: 600, minWidth: 180 }}>
                {p.name}
              </span>
              <span style={{ fontFamily: mono, fontSize: 12, color: C.purple }}>{p.tax_id}</span>
              <span style={{ flex: 1 }} />
              {editable ? (
                <>
                  <input
                    aria-label={`Tax ID for ${p.name}`}
                    placeholder="Real tax ID"
                    value={verify[p.id]?.tax || ''}
                    onChange={e =>
                      setVerify(s => ({
                        ...s,
                        [p.id]: { tax: e.target.value, country: s[p.id]?.country ?? p.country_code },
                      }))
                    }
                    style={{ ...sel, width: 160 }}
                  />
                  <input
                    aria-label={`Country for ${p.name}`}
                    maxLength={2}
                    value={verify[p.id]?.country ?? p.country_code}
                    onChange={e =>
                      setVerify(s => ({
                        ...s,
                        [p.id]: { tax: s[p.id]?.tax || '', country: e.target.value.toUpperCase() },
                      }))
                    }
                    style={{ ...sel, width: 52 }}
                  />
                  <Btn small color={C.purple} disabled={busy} onClick={() => verifyParty(p)}>
                    VERIFY
                  </Btn>
                </>
              ) : (
                <span style={{ fontFamily: mono, fontSize: 12, color: C.purple }}>NOT VERIFIED</span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* External organizations waiting for the Logistics Manager */}
      {pending.length > 0 && (
        <div
          style={{
            background: 'rgba(251,191,36,0.06)',
            border: '1px solid rgba(251,191,36,0.35)',
            borderRadius: 10,
            padding: '12px 16px',
            marginBottom: 14,
          }}
        >
          <div style={{ fontFamily: mono, fontSize: 12, color: C.amber, letterSpacing: '0.03em', marginBottom: 8 }}>
            NEW EXTERNAL ORGANIZATIONS AWAITING THE LOGISTICS MANAGER
          </div>
          {pending.map(p => (
            <div
              key={p.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '6px 0',
                flexWrap: 'wrap',
                borderTop: '1px solid rgba(251,191,36,0.15)',
              }}
            >
              <span style={{ fontFamily: exo, fontSize: 14, color: C.text, fontWeight: 600 }}>{p.name}</span>
              <span style={{ fontFamily: mono, fontSize: 12, color: C.sec }}>
                TAX {p.tax_id} · {p.country_code} · {p.category}
              </span>
              {p.requested_by && (
                <span style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>asked by {p.requested_by}</span>
              )}
              <span style={{ flex: 1 }} />
              {isManager && company ? (
                <>
                  <Btn small color={C.green} disabled={busy} onClick={() => decide(p, true)}>
                    APPROVE
                  </Btn>
                  <Btn small variant="ghost" color={C.red} disabled={busy} onClick={() => decide(p, false)}>
                    REJECT
                  </Btn>
                </>
              ) : (
                <span style={{ fontFamily: mono, fontSize: 12, color: C.amber }}>WAITING</span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <input
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Filter by order number, external organization, tax ID, goods/service code, description or HS code"
          aria-label="Filter orders"
          style={{ ...sel, flex: '1 1 320px' }}
        />
        <select
          aria-label="Status"
          value={status}
          onChange={e => setStatus(e.target.value as '' | Order['status'])}
          style={sel}
        >
          <option value="">All statuses</option>
          {(Object.keys(STATUS) as Order['status'][]).map(s => (
            <option key={s} value={s}>
              {STATUS[s].label}
            </option>
          ))}
        </select>
        <select aria-label="Origin" value={originFilter} onChange={e => setOriginFilter(e.target.value)} style={sel}>
          <option value="">All origins</option>
          <option value="MANUAL">Manual entry</option>
          <option value="SOURCE">From a source</option>
          <option value="NONE">Not marked</option>
        </select>
        {shared.length > 0 && (
          <select
            aria-label="Whose orders"
            value={src}
            onChange={e => setSrc(e.target.value as 'all' | 'ours' | 'shared')}
            style={sel}
          >
            <option value="all">Ours and {T.who.toLowerCase()}s&apos;</option>
            <option value="ours">Ours only</option>
            <option value="shared">
              From {T.who.toLowerCase()}s only ({shared.length})
            </option>
          </select>
        )}
      </div>
    </>
  )
}
