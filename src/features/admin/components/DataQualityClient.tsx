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

const Score = ({ score }: { score: number | null }) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
    <span
      style={{ width: 80, height: 6, borderRadius: 3, background: C.border, overflow: 'hidden' }}
      aria-hidden="true"
    >
      <span
        style={{
          display: 'block',
          height: '100%',
          width: `${Math.max(0, Math.min(100, score ?? 0))}%`,
          background: colour(score),
        }}
      />
    </span>
    <span style={{ color: colour(score), fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
      {score == null ? '—' : `${score}%`}
    </span>
  </span>
)
/** What changed since the night before; "—" also when one of the two was not measured */
function Change({ now, was }: { now: number | null; was: number | null }) {
  const diff = now == null || was == null ? 0 : +(now - was).toFixed(1)
  if (!diff) return <Td style={{ color: C.faint }}>—</Td>
  return <Td style={{ color: diff > 0 ? C.green : C.red }}>{`${diff > 0 ? '+' : ''}${diff}`}</Td>
}
function RuleRow({ r }: { r: Row }) {
  const t = useT()
  return (
    <tr>
      <Td>{t(AREA[r.area] ?? r.area)}</Td>
      <Td>{t(RULE[r.rule] ?? r.rule)}</Td>
      <Td style={{ fontVariantNumeric: 'tabular-nums' }}>{Number(r.total).toLocaleString()}</Td>
      <Td style={{ fontVariantNumeric: 'tabular-nums' }}>{Number(r.passing).toLocaleString()}</Td>
      <Td>
        <Score score={r.score} />
      </Td>
      <Change now={r.score} was={r.prev_score} />
    </tr>
  )
}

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
                {rows.map(r => (
                  <RuleRow key={r.area + r.rule} r={r} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  )
}
