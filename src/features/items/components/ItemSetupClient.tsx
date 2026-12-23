'use client'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/infra/supabase/client'
import { itemxMeta } from '../data/items'
import { orgLabel } from '../lib/itemForm'
import { useLatest } from '@/shared/lib/useLatest'
import { C, Empty, PageHeader, Panel, Select, errMsg, mono, useToast } from '@/shared/ui/kit'
import { type Any, type Tab, s } from './setup/shared'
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
  const flashRef = useRef(flash)
  flashRef.current = flash
  const [company, setCompany] = useState<string>(initialCompany || '')
  // the setup with the organization it belongs to: nothing of one is shown or saved under another
  const [got, setGot] = useState<{ company: string; meta: Any } | null>(null)
  const meta = got?.company === company ? got.meta : null
  const ask = useLatest()
  const [tab, setTab] = useState<Tab>(
    ((['details', 'categories', 'prices', 'stock', 'variants', 'routings', 'tax'] as Tab[]).includes(initialTab as Tab)
      ? initialTab
      : 'details') as Tab,
  )
  const tenant = company || null

  const loadMeta = useCallback(async () => {
    const latest = ask()
    const { data, error } = await itemxMeta(supabase, { p_tenant: company || null })
    if (!latest()) return
    if (error) {
      flashRef.current(errMsg(error), false)
      return
    }
    setGot({ company, meta: data as Any })
  }, [ask, supabase, company])
  useEffect(() => {
    loadMeta()
  }, [loadMeta])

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
        borderBottom: `2px solid ${tab === k ? '#38BDF8' : 'transparent'}`,
        color: tab === k ? C.text : C.faint,
      }}
    >
      {label}
    </button>
  )
  const noCompany = !meta?.company_uid
  const p = { meta: meta as Any, supabase, tenant, flash, reloadMeta: loadMeta }

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {toast}
      <PageHeader
        kicker={s(meta?.company_name).toUpperCase()}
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
                options={((got?.meta.companies || []) as Any[]).map(c => ({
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
      {!meta ? (
        <Panel>
          <Empty>LOADING…</Empty>
        </Panel>
      ) : noCompany ? (
        <Panel>
          <Empty>PICK AN ORGANIZATION</Empty>
        </Panel>
      ) : (
        <Fragment key={company}>
          {tab === 'details' && (
            <DetailsTab {...p} initialItem={company === (initialCompany || '') ? initialItem : undefined} />
          )}
          {tab === 'categories' && <CategoriesTab {...p} />}
          {tab === 'prices' && <PricesTab {...p} />}
          {tab === 'stock' && <StockTab {...p} />}
          {tab === 'variants' && <VariantsTab {...p} />}
          {tab === 'routings' && <RoutingsTab {...p} />}
          {tab === 'tax' && <TaxTab {...p} />}
        </Fragment>
      )}
    </div>
  )
}
