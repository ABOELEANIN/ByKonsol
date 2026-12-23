'use client'
import { C } from '@/shared/ui/kit'
import { useLocale, useT } from '@/infra/i18n/client'
import { rolesByNumber } from '../../lib/partnerList'
import type { PartnerList } from '../../hooks/usePartnerList'
import { Chip, ROLE_COLOR, select, type Counts } from '../partnersShared'

/** The roles with their numbers, and the ones that wait for approval. */
export function RoleChips({ m, roleLabel }: { m: PartnerList; roleLabel: (r: string) => string }) {
  const t = useT()
  const locale = useLocale()
  const { counts } = m
  const { role } = m.filter
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
      <Chip on={!role} onClick={() => m.setRole('')} color={C.sec}>
        {t('All roles')} · {(counts?.total ?? 0).toLocaleString(locale)}
      </Chip>
      {rolesByNumber(counts).map(([r, n]) => (
        <Chip key={r} on={role === r} onClick={() => m.setRole(role === r ? '' : r)} color={ROLE_COLOR[r] || C.sec}>
          {roleLabel(r)} · {n.toLocaleString(locale)}
        </Chip>
      ))}
      {(counts?.pending || 0) > 0 && (
        <Chip on={m.pendingOnly} onClick={() => m.setPendingOnly(p => !p)} color={C.amber}>
          {t('Waiting for approval')} · {counts!.pending}
        </Chip>
      )}
    </div>
  )
}

/** Country and organization type, each with its number of organizations. */
export function ListFilters({
  counts,
  cname,
  country,
  setCountry,
  orgType,
  setOrgType,
  types,
}: {
  counts: Counts | null
  cname: (c: string | null) => string
  country: string
  setCountry: (c: string) => void
  orgType: string
  setOrgType: (c: string) => void
  types: { code: string; name: string }[]
}) {
  const t = useT()
  const n = counts?.types || {}
  return (
    <>
      <select aria-label={t('Country')} value={country} onChange={e => setCountry(e.target.value)} style={select}>
        <option value="">{t('All countries')}</option>
        {(counts?.countries || [])
          .filter(c => c.code)
          .map(c => (
            <option key={c.code!} value={c.code!}>
              {cname(c.code)} · {c.n}
            </option>
          ))}
      </select>
      <select
        aria-label={t('Organization type')}
        value={orgType}
        onChange={e => setOrgType(e.target.value)}
        style={select}
      >
        <option value="">{t('All organization types')}</option>
        {[...types, { code: 'NONE', name: t('No type yet') }].map(x => (
          <option key={x.code} value={x.code}>
            {x.name} · {n[x.code] || 0}
          </option>
        ))}
      </select>
    </>
  )
}
