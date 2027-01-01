'use client'
import { useMemo, useState } from 'react'
import Link from '@/shared/lib/nav'
import { createClient } from '@/infra/supabase/client'
import { useSetupMeta } from '../hooks/useSetupMeta'
import { orgLabel } from '../lib/itemForm'
import { C, Empty, PageHeader, Panel, Select, mono, useToast } from '@/shared/ui/kit'
import { type Any, type P, type Tab, s } from './setup/shared'
import { DetailsTab } from './setup/DetailsTab'
import { CategoriesTab } from './setup/CategoriesTab'
import { PricesTab } from './setup/PricesTab'
import { StockTab } from './setup/StockTab'
import { VariantsTab } from './setup/VariantsTab'
import { RoutingsTab } from './setup/RoutingsTab'
import { TaxTab } from './setup/TaxTab'

// Item setup (owner 17-18 Dec 2026): one goods_services.goods_services table + optional side tables goods_services.goods_services_manufacture, goods_services.goods_services_trade, goods_services.goods_services_service;
// categories (goods_services.goods_services_category), price lists (goods_services.price_list, goods_services.sales_price), stock (goods_services.site, goods_services.stock_move, goods_services.stock_balance),
// tax (md.tax_code), routings (item.routing), garment variants (item.variant_scale, item.variant_axis, item.size_pack, item.recipe_line_variant_qty).

export default function ItemSetupClient({
  isPlatformAdmin,
  initialCompany,
  initialItem,
  initialTab,
}: {
  isPlatformAdmin: boolean
  initialCompany?: string
  initialItem?: string
  initialTab?: string
}) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node: toast } = useToast()
  const [company, setCompany] = useState<string>(initialCompany || '')
  const { meta, companies, reload } = useSetupMeta(supabase, company, flash)
  const [tab, setTab] = useState<Tab>(initialTab && Object.hasOwn(TABS, initialTab) ? (initialTab as Tab) : 'details')
  const tenant = company || null

  const tabBtn = (k: Tab, label: string) => (
    <button
      key={k}
      onClick={() => setTab(k)}
      style={{
        fontFamily: mono,
        fontSize: 12,
        letterSpacing: '0.04em',
        padding: '8px 14px',
        cursor: 'pointer',
        background: 'transparent',
        border: 'none',
        borderBottom: `2px solid ${tab === k ? '#129AF1' : 'transparent'}`,
        color: tab === k ? C.text : C.faint,
      }}
    >
      {label}
    </button>
  )

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {toast}
      <PageHeader
        kicker={s(meta?.organization_name).toUpperCase()}
        title="GOODS & SERVICES SETUP"
        sub="PRICES · TAX · STOCK · CATEGORIES · TRADING, MANUFACTURING AND SERVICE DETAILS · VARIANTS"
        right={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {isPlatformAdmin && (
              <Select
                value={company}
                onChange={(v: string) => setCompany(v)}
                style={{ width: 380, maxWidth: '100%' }}
                placeholder="Pick an organization"
                options={companies.map(c => ({
                  value: c.tenant_id,
                  label: orgLabel(c),
                }))}
              />
            )}
            <Link
              href="/admin/goods&services"
              style={{ fontFamily: mono, fontSize: 12, color: C.sec, textDecoration: 'none', letterSpacing: '0.03em' }}
            >
              ← GOODS &amp; SERVICES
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
              RECIPES (BOM) →
            </Link>
          </div>
        }
      />
      <div
        className="byk-tabs"
        style={{ display: 'flex', gap: 4, borderBottom: `1px solid ${C.border}`, marginBottom: 14, flexWrap: 'wrap' }}
      >
        {tabBtn('details', 'GOODS/SERVICE DETAILS')}
        {tabBtn('categories', 'CATEGORIES')}
        {tabBtn('prices', 'SALES PRICES')}
        {tabBtn('stock', 'STOCK')}
        {tabBtn('variants', 'SIZES & COLOURS')}
        {tabBtn('routings', 'ROUTINGS')}
        {tabBtn('tax', 'TAX & ACCOUNTS')}
      </div>
      <SetupTab
        key={company}
        tab={tab}
        initialItem={company === (initialCompany || '') ? initialItem : undefined}
        meta={meta}
        supabase={supabase}
        tenant={tenant}
        flash={flash}
        reloadMeta={reload}
      />
    </div>
  )
}

const TABS = {
  details: DetailsTab,
  categories: CategoriesTab,
  prices: PricesTab,
  stock: StockTab,
  variants: VariantsTab,
  routings: RoutingsTab,
  tax: TaxTab,
}

/** The open tab, or why there is none. Its key is the organization: another one starts with nothing of the one before. */
function SetupTab({
  tab,
  meta,
  initialItem,
  ...rest
}: Omit<P, 'meta'> & { tab: Tab; meta: Any | null; initialItem?: string }) {
  if (!meta?.organization_uid)
    return (
      <Panel>
        <Empty>{meta ? 'PICK AN ORGANIZATION' : 'LOADING…'}</Empty>
      </Panel>
    )
  const Shown = TABS[tab]
  return <Shown {...rest} meta={meta} initialItem={initialItem} />
}
