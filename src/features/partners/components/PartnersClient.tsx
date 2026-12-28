'use client'

import { useCallback, useMemo, useState } from 'react'
import { useLocale, useT } from '@/infra/i18n/client'
import { useOrgCategories, useOrgTypes } from '@/features/company/orgTypes'
import { Btn, C, Empty, Input, PageHeader, Panel, useToast } from '@/shared/ui/kit'
import { usePartnerList, type PartnerList } from '../hooks/usePartnerList'
import { EntryNote } from '@/shared/ui/EntryNote'
import { useEntryMode } from '@/shared/ui/useEntryMode'
import { AddPartner } from './list/AddPartner'
import { PartnerUpload } from './list/PartnerUpload'
import { CategoryFilter, ListFilters, RoleChips } from './list/ListFilters'
import { PartnerTable, type Names } from './list/PartnerTable'
import { ReviewList } from './list/ReviewList'
import { PartnerDrawer } from './PartnerDrawer'
import { ROLE_LABEL, SOURCE_ONLY, select } from './partnersShared'

function ListBody({ m, names, onOpen }: { m: PartnerList; names: Names; onOpen: (id: string) => void }) {
  const t = useT()
  if (m.failed && m.rows.length === 0)
    return (
      <Empty>
        <span role="alert">{m.failed}</span>{' '}
        <Btn small variant="ghost" color={C.sec} disabled={m.loading} onClick={m.retry}>
          {t('Try again')}
        </Btn>
      </Empty>
    )
  if (m.rows.length === 0) return <Empty>{m.loading ? t('Loading…') : t('No external organizations match')}</Empty>
  return (
    <>
      <div style={{ overflowX: 'auto' }}>
        <PartnerTable rows={m.rows} {...names} onOpen={onOpen} sorting={m.sorting} />
      </div>
      {m.canLoadMore && (
        <div style={{ padding: 12, textAlign: 'center' }}>
          <Btn small variant="ghost" color={C.sec} disabled={m.loading} onClick={m.loadMore}>
            {m.loading ? t('Loading…') : t('Load more')}
          </Btn>
        </div>
      )}
    </>
  )
}

/** A Portal Admin chooses whose external organizations are shown. */
function PickTenant({ m, onPicked }: { m: ReturnType<typeof usePartnerList>; onPicked: () => void }) {
  const t = useT()
  if (!m.tenants.length) return null
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', marginBottom: 12 }}>
      <select
        aria-label={t('Tenant')}
        value={m.filter.tenant}
        onChange={e => {
          m.setTenant(e.target.value)
          onPicked()
        }}
        style={select}
      >
        {m.tenants.map(x => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
    </div>
  )
}

type TopProps = {
  m: PartnerList
  ways: { manual: boolean; source: boolean }
  canEdit: boolean
  isPlatformAdmin: boolean
  review: () => void
  upload: () => void
  add: () => void
}
function TopButtons({ m, ways, canEdit, isPlatformAdmin, review, upload, add }: TopProps) {
  const t = useT()
  return (
    <span style={{ display: 'flex', gap: 8 }}>
      {isPlatformAdmin && m.counts?.review ? (
        <Btn variant="ghost" color={C.amber} onClick={review}>
          {t('Review list')} · {m.counts.review}
        </Btn>
      ) : null}
      {canEdit && ways.source && (
        <Btn variant="ghost" color={C.blue} onClick={upload}>
          {t('UPLOAD')}
        </Btn>
      )}
      {ways.manual && (
        <Btn onClick={add}>{canEdit ? t('Add external organization') : t('Request external organization')}</Btn>
      )}
    </span>
  )
}

export default function PartnersClient({
  companyName,
  tenantId,
  isPlatformAdmin,
  canEdit,
  initialQ,
}: {
  companyName: string
  tenantId: string
  isPlatformAdmin: boolean
  canEdit: boolean
  initialQ?: string
}) {
  const t = useT()
  const locale = useLocale()
  const { flash, node: toast } = useToast()
  const m = usePartnerList({ tenantId, isPlatformAdmin, initialQ: initialQ || '', flash })
  const { types, nameOf } = useOrgTypes()
  const { categories, labelOf } = useOrgCategories()
  const [openId, setOpenId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [uploading, setUploading] = useState(false)
  const ways = useEntryMode(m.filter.tenant, 'EXT', flash)
  const [reviewOpen, setReviewOpen] = useState(false)
  const regionNames = useMemo(() => {
    try {
      return new Intl.DisplayNames([locale], { type: 'region' })
    } catch {
      return null
    }
  }, [locale])
  const cname = useCallback(
    (c: string | null) => {
      if (!c) return '—'
      try {
        return regionNames?.of(c) || c
      } catch {
        return c
      }
    },
    [regionNames],
  )
  const roleLabel = (r: string) => t(ROLE_LABEL[r] || r)

  return (
    <div style={{ padding: '28px 32px', maxWidth: 1400 }}>
      {toast}
      <PageHeader
        kicker={t('MY ORGANIZATION')}
        title={t('External Organizations')}
        sub={t('Organizations {company} works with: vendors, customers and logistics providers.', {
          company: companyName,
        })}
        right={
          <TopButtons
            {...{ m, ways, canEdit, isPlatformAdmin }}
            review={() => setReviewOpen(true)}
            upload={() => setUploading(true)}
            add={() => setAdding(true)}
          />
        }
      />

      <EntryNote
        mode={ways.mode}
        manual={t('External organizations are entered by hand only. Uploading is switched off in Settings.')}
        source={t(SOURCE_ONLY)}
      />
      {isPlatformAdmin && <PickTenant m={m} onPicked={() => setOpenId(null)} />}

      <RoleChips m={m} roleLabel={roleLabel} />
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <Input
          value={m.typed}
          onChange={e => m.setTyped(e.target.value)}
          placeholder={t('Search name, code or tax ID…')}
          style={{ maxWidth: 340 }}
        />
        <ListFilters
          counts={m.counts}
          cname={cname}
          country={m.filter.country}
          setCountry={m.setCountry}
          orgType={m.filter.orgType}
          setOrgType={code => {
            m.setOrgType(code)
            m.setCategory('') // another type has other categories
          }}
          types={types}
        />
        <CategoryFilter m={m} types={types} categories={categories} />
      </div>

      <Panel>
        <ListBody m={m} names={{ cname, roleLabel, nameOf, labelOf }} onOpen={setOpenId} />
      </Panel>

      {openId && (
        <PartnerDrawer
          id={openId}
          byHand={ways.manual}
          onClose={() => setOpenId(null)}
          onChanged={m.refresh}
          roleTypes={m.assignable}
          cname={cname}
          roleLabel={roleLabel}
          flash={flash}
        />
      )}
      {uploading && (
        <PartnerUpload
          tenant={m.filter.tenant}
          company={m.nameOfTenant || companyName}
          roleTypes={m.assignable}
          types={types}
          onClose={() => setUploading(false)}
          onDone={m.refresh}
        />
      )}
      {adding && (
        <AddPartner
          tenant={m.filter.tenant}
          canEdit={canEdit}
          roleTypes={m.assignable}
          roleLabel={roleLabel}
          flash={flash}
          onClose={() => setAdding(false)}
          onDone={id => {
            setAdding(false)
            m.refresh()
            setOpenId(id)
          }}
        />
      )}
      {reviewOpen && (
        <ReviewList
          onClose={() => {
            setReviewOpen(false)
            m.loadCounts()
          }}
          flash={flash}
        />
      )}
      <style>{'.byk-row:hover td{background:rgba(18,154,241,0.05)}'}</style>
    </div>
  )
}
