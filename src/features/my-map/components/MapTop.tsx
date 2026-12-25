'use client'
import type { MyMap } from './useMyMap'
import { FilterPanel } from './top/FilterPanel'
import { KpiTiles } from './top/KpiTiles'
import { OrganizationChips } from './top/OrganizationChips'
import { SearchRow } from './top/SearchRow'
import { StatusChips } from './top/StatusChips'
import { TopHead } from './top/TopHead'

export default function MapTop({ m }: { m: MyMap }) {
  const { err, narrow, filtersOpen, multi, picksCustomer, perCompany } = m
  return (
    <>
      <TopHead m={m} />
      <KpiTiles m={m} />
      {picksCustomer && multi && perCompany.length > 1 && !narrow && <OrganizationChips m={m} />}
      <SearchRow m={m} />
      {filtersOpen && <FilterPanel m={m} />}
      {!narrow && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <StatusChips m={m} />
        </div>
      )}
      {err && (
        <div role="alert" style={{ color: '#EF4444', fontSize: 13 }}>
          {err}
        </div>
      )}
    </>
  )
}
