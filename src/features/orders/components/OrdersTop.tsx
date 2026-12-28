'use client'
import type { ReactNode } from 'react'
import type { OrdersM } from './useOrders'
import { Btn, C, PageHeader, exo, mono } from '@/shared/ui/kit'
import { OrderEntryNote } from './OrderEntryNote'
import { PendingParties, TemporaryIds } from './OrderParties'
import { sel } from './orderStyles'
import { Order, STATUS } from '../lib/ordersShared'

function TopButtons({ m }: { m: OrdersM }) {
  const { kind, orders, editable, entryMode, bulk, reading, fileRef } = m
  const { startNew, downloadForm, exportShown, readFile } = m
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <Btn variant="ghost" color={C.sec} onClick={downloadForm} title="Excel form with a Header tab and a Detail tab">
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
  )
}

function PickOrganization({ m: { company, setCompany, companies } }: { m: OrdersM }) {
  return (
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
  )
}

function Reading({ text }: { text: string }) {
  return (
    <div
      role="status"
      style={{
        background: 'rgba(18,154,241,0.08)',
        border: '1px solid rgba(18,154,241,0.35)',
        borderRadius: 10,
        padding: '10px 16px',
        marginBottom: 14,
        fontFamily: exo,
        fontSize: 14,
        color: C.blue,
      }}
    >
      {text}
    </div>
  )
}

function OrderFilters({ m }: { m: OrdersM }) {
  const { q, setQ, status, setStatus, originFilter, setOriginFilter, shared, src, setSrc, T } = m
  return (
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
          <option value="all">{`Ours and ${T.who.toLowerCase()}s'`}</option>
          <option value="ours">Ours only</option>
          <option value="shared">{`From ${T.who.toLowerCase()}s only (${shared.length})`}</option>
        </select>
      )}
    </div>
  )
}

/** How many orders are shown, how many come from others, and how many organizations wait for approval. */
function countsText({ orders, shared, pending, T }: OrdersM) {
  const parts = [`${orders.length} ${orders.length === 1 ? 'ORDER' : 'ORDERS'}`]
  if (shared.length) parts.push(`${shared.length} FROM ${T.who}S ON THE PORTAL`)
  if (pending.length)
    parts.push(`${pending.length} EXTERNAL ORGANIZATION${pending.length === 1 ? '' : 'S'} AWAITING APPROVAL`)
  return parts.join(' · ')
}

/** Name, buttons and tabs of the page; with the list of orders also what belongs to it */
export default function OrdersTop({ m, tabs, list }: { m: OrdersM; tabs: ReactNode; list: boolean }) {
  const { L, company, companyLabel } = m
  return (
    <>
      <PageHeader
        kicker={company ? companyLabel(company).toUpperCase() : 'ALL ORGANIZATIONS'}
        title={L.many.toUpperCase()}
        sub={countsText(m)}
        right={<TopButtons m={m} />}
      />
      {tabs}
      {list && <ListTop m={m} />}
    </>
  )
}

function ListTop({ m }: { m: OrdersM }) {
  const { kind, canEdit, isPlatform, L, company, entryMode, reading } = m
  return (
    <>
      {isPlatform && <PickOrganization m={m} />}
      {!canEdit && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, marginBottom: 12 }}>
          You can view your organization&apos;s {L.many.toLowerCase()}. {kind === 'PO' ? 'Purchasing' : 'Sales'} and the
          Logistics Manager create and change them.
        </div>
      )}
      {!!company && <OrderEntryNote mode={entryMode.mode} kind={kind} />}
      {reading && <Reading text={reading} />}
      <TemporaryIds m={m} />
      <PendingParties m={m} />
      <OrderFilters m={m} />
    </>
  )
}
