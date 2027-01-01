'use client'
import Link from '@/shared/lib/nav'
import CompanyColumnsButton from '@/features/master-data/companyColumns'
import { Btn, C, Input, PageHeader, Select, mono } from '@/shared/ui/kit'
import type { ItemsList } from '../../hooks/useItemsList'
import { NEXT_STATUS, orgLabel } from '../../lib/itemForm'
import { lab } from '../itemStyles'

const PickOrganization = ({ m }: { m: ItemsList }) => (
  <Select
    value={m.company}
    onChange={m.chooseCompany}
    style={{ width: 380, maxWidth: '100%' }}
    options={[
      { value: '', label: 'All organizations' },
      ...(m.meta?.companies || []).map(c => ({ value: c.tenant_id, label: orgLabel(c) })),
    ]}
  />
)

/** The title of the screen, whose list it is, the related screens, and the button for a new one */
export function ItemsHeader({ m }: { m: ItemsList }) {
  const { isPlatformAdmin, allView, meta, canAdd } = m
  return (
    <PageHeader
      kicker={(allView ? 'ALL ORGANIZATIONS' : meta?.organization_name || '').toUpperCase()}
      title="GOODS & SERVICES"
      sub="GOODS & SERVICES MASTER · CODE, TYPE, UNIT, HS CODE, WEIGHT AND YOUR ORGANIZATION'S COLUMNS"
      right={
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {isPlatformAdmin && <PickOrganization m={m} />}
          <Link
            href="/admin/goods&services?view=classes"
            style={{ fontFamily: mono, fontSize: 12, color: C.sec, textDecoration: 'none', letterSpacing: '0.03em' }}
          >
            CLASSIFICATIONS &amp; UNITS →
          </Link>
          <Link
            href="/admin/goods&services/recipes"
            style={{
              fontFamily: mono,
              fontSize: 12,
              color: '#22C55E',
              textDecoration: 'none',
              letterSpacing: '0.03em',
            }}
          >
            BILL OF MATERIAL &amp; GOODS/SERVICE TYPES →
          </Link>
          <Link
            href="/admin/goods&services/setup"
            style={{
              fontFamily: mono,
              fontSize: 12,
              color: '#129AF1',
              textDecoration: 'none',
              letterSpacing: '0.03em',
            }}
          >
            GOODS &amp; SERVICES SETUP, PRICES &amp; STOCK →
          </Link>
          {!isPlatformAdmin && meta?.can_write && <CompanyColumnsButton code="ITM" onChanged={m.columnsChanged} />}
          {m.canUpload && (
            <Btn variant="ghost" color={C.blue} onClick={() => m.setUploading(true)}>
              UPLOAD
            </Btn>
          )}
          {canAdd && <Btn onClick={() => m.open(null)}>+ NEW GOODS/SERVICE</Btn>}
        </div>
      }
    />
  )
}

/** The filters of the list and how many there are */
export function ItemsFilters({ m }: { m: ItemsList }) {
  const { q, setQ, allView, type, meta, status, loading, total } = m
  return (
    <div
      style={{
        padding: '12px 16px',
        display: 'flex',
        gap: 10,
        alignItems: 'center',
        flexWrap: 'wrap',
        borderBottom: `1px solid ${C.border}`,
      }}
    >
      <Input
        value={q}
        onChange={e => setQ(e.target.value)}
        placeholder="Search code, description, barcode or HS…"
        style={{ width: 320 }}
      />
      {!allView && (
        <Select
          value={type}
          onChange={m.chooseType}
          style={{ width: 220 }}
          options={[
            { value: '', label: 'All types' },
            ...(meta?.types || []).map(t => ({ value: t.code, label: t.name })),
          ]}
        />
      )}
      <Select
        value={status}
        onChange={m.chooseStatus}
        style={{ width: 190 }}
        options={[
          { value: '', label: 'Any status' },
          ...Object.keys(NEXT_STATUS).map(k => ({ value: k, label: k.replace('_', ' ') })),
        ]}
      />
      <span style={{ ...lab, marginInlineStart: 'auto' }}>
        {loading ? 'LOADING…' : `${total.toLocaleString()} ${total === 1 ? 'GOODS/SERVICE' : 'GOODS & SERVICES'}`}
      </span>
    </div>
  )
}
