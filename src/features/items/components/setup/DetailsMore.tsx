'use client'
import { CustomerCodes } from './details/CustomerCodes'
import { PriceList, StockList } from './details/PricesAndStock'
import { ServicePart } from './details/ServicePart'
import { Substitutes } from './details/Substitutes'
import { FilesSection } from './DetailsTabParts'
import { grid, s } from './shared'
import type { DetailsM } from './useDetailsTab'

export default function DetailsMore({ m }: { m: DetailsM }) {
  const { meta, supabase, tenant, flash, code, d } = m
  if (!d) return null
  return (
    <>
      <ServicePart m={m} />
      <CustomerCodes m={m} />
      <Substitutes m={m} />
      <div style={grid(2)}>
        <PriceList prices={d.prices || []} />
        <StockList stock={d.stock || []} unit={s(m.i.base_uom)} />
      </div>
      <FilesSection
        d={d}
        meta={meta}
        supabase={supabase}
        tenant={tenant}
        flash={flash}
        code={code}
        onChanged={m.reloadFiles}
      />
    </>
  )
}
