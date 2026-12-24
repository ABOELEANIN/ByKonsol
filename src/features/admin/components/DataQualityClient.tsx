'use client'
// Data quality (ISO/IEC 25012, ISO 8000): share of records passing each rule, measured nightly by
// public.fn_data_quality_measure into public.data_quality_score. Rules are described in docs/data/quality.md.
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useT } from '@/infra/i18n/client'
import { C, Empty, PageHeader, Panel, Td, Th, errMsg } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { dataQualityLatest } from '../data/admin'

type Row = {
  measured_on: string
  area: string
  rule: string
  total: number
  passing: number
  score: number | null
  prev_score: number | null
}

const AREA: Record<string, string> = {
  organizations: 'ORGANIZATIONS',
  partner_terms: 'EXTERNAL ORGANIZATION TERMS',
  items: 'GOODS & SERVICES',
  order_lines: 'ORDER LINES',
  declaration_lines: 'DECLARATION LINES',
  traceability: 'TRACEABILITY',
}
const RULE: Record<string, string> = {
  org_name_en: 'NAME IN ENGLISH',
  org_country: 'COUNTRY',
  org_identifier: 'IDENTIFIER',
  org_location: 'LOCATION',
  terms_currency: 'CURRENCY',
  terms_payment: 'PAYMENT TERMS',
  terms_incoterm: 'INCOTERM',
  item_name: 'GOODS/SERVICE NAME',
  item_unit: 'UNIT',
  item_hs_code: 'HS CODE',
  item_type: 'GOODS/SERVICE TYPE',
  line_item: 'GOODS/SERVICE',
  line_qty: 'QUANTITY',
  line_unit: 'UNIT',
  line_price: 'PRICE',
  decl_hs_code: 'HS CODE',
  decl_origin: 'ORIGIN COUNTRY',
  decl_value: 'CUSTOMS VALUE',
  table_change_logged: 'TABLES WITH CHANGE HISTORY',
}

const colour = (s: number | null) => (s == null ? C.faint : s >= 95 ? C.green : s >= 70 ? C.amber : C.red)

export default function DataQualityClient() {
  const t = useT()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await dataQualityLatest(createClient())
    setErr(error ? errMsg(error) : '')
    if (!error) setRows((data ?? []) as Row[])
  }, [])
  useEffect(() => void load(), [load])

  const day = rows?.[0]?.measured_on
  return (
    <div style={{ padding: '24px 32px', maxWidth: 1100 }}>
      <PageHeader
        kicker={t('ADMIN')}
        title={t('DATA QUALITY')}
        sub={t('Share of records that pass each rule, measured every night (ISO/IEC 25012).')}
      />
      <Panel title={day ? `${t('MEASURED ON')} ${day}` : t('DATA QUALITY')}>
        {!rows ? (
          <Waiting why={err} again={load} />
        ) : rows.length === 0 ? (
          <Empty>{t('No measurement yet. It runs every night.')}</Empty>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <Th>{t('AREA')}</Th>
                  <Th>{t('RULE')}</Th>
                  <Th>{t('CHECKED')}</Th>
                  <Th>{t('PASSING')}</Th>
                  <Th>{t('SCORE')}</Th>
                  <Th>{t('CHANGE')}</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => {
                  const diff = r.score != null && r.prev_score != null ? +(r.score - r.prev_score).toFixed(1) : null
                  return (
                    <tr key={r.area + r.rule}>
                      <Td>{t(AREA[r.area] ?? r.area)}</Td>
                      <Td>{t(RULE[r.rule] ?? r.rule)}</Td>
                      <Td style={{ fontVariantNumeric: 'tabular-nums' }}>{Number(r.total).toLocaleString()}</Td>
                      <Td style={{ fontVariantNumeric: 'tabular-nums' }}>{Number(r.passing).toLocaleString()}</Td>
                      <Td>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <span
                            style={{ width: 80, height: 6, borderRadius: 3, background: C.border, overflow: 'hidden' }}
                            aria-hidden="true"
                          >
                            <span
                              style={{
                                display: 'block',
                                height: '100%',
                                width: `${Math.max(0, Math.min(100, r.score ?? 0))}%`,
                                background: colour(r.score),
                              }}
                            />
                          </span>
                          <span style={{ color: colour(r.score), fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                            {r.score == null ? '—' : `${r.score}%`}
                          </span>
                        </span>
                      </Td>
                      <Td style={{ color: diff == null || diff === 0 ? C.faint : diff > 0 ? C.green : C.red }}>
                        {diff == null || diff === 0 ? '—' : `${diff > 0 ? '+' : ''}${diff}`}
                      </Td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  )
}
