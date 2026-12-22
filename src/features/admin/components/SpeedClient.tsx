'use client'
// Speed: the database calls and jobs that took most time in the last 7 days, taken every night by
// audit.fn_query_speed_take. A call on a screen should stay under 1 second on average, a job under 5.
import { useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useT } from '@/infra/i18n/client'
import { C, Empty, PageHeader, Panel, Td, Th, errMsg, mono } from '@/shared/ui/kit'
import { querySpeed } from '../data/admin'
import RealSpeedPanels from './RealSpeedPanels'

type Row = {
  day: string
  kind: string
  name: string
  calls: number
  avg_ms: number
  max_ms: number
  total_ms: number
  before_ms: number | null
  limit_ms: number
}
const number = { fontVariantNumeric: 'tabular-nums' } as const
const seconds = (ms: number) =>
  `${(ms / 1000).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} s`

export default function SpeedClient() {
  const t = useT()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    querySpeed(createClient()).then(({ data, error }) => {
      if (error) setErr(errMsg(error))
      else setRows((data ?? []) as Row[])
    })
  }, [])

  const day = rows?.[0]?.day
  return (
    <div style={{ padding: '24px 32px', maxWidth: 1100 }}>
      <PageHeader
        kicker={t('ADMIN')}
        title={t('SPEED')}
        sub={t('Database calls that took most time in the last 7 days, measured every night.')}
      />
      {err && <div style={{ color: C.red, fontFamily: mono, fontSize: 13, marginBottom: 12 }}>{err}</div>}
      <Panel title={day ? `${t('MEASURED ON')} ${day}` : t('SPEED')}>
        {rows && rows.length === 0 ? (
          <Empty>{t('No measurement yet. It runs every night.')}</Empty>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <Th>{t('DATABASE CALL')}</Th>
                  <Th>{t('USED BY')}</Th>
                  <Th>{t('CALLS')}</Th>
                  <Th>{t('AVERAGE TIME')}</Th>
                  <Th>{t('7 DAYS BEFORE')}</Th>
                  <Th>{t('SLOWEST CALL')}</Th>
                  <Th>{t('LIMIT')}</Th>
                </tr>
              </thead>
              <tbody>
                {(rows ?? []).map(r => {
                  const over = r.avg_ms > r.limit_ms
                  return (
                    <tr key={r.kind + r.name}>
                      <Td>
                        <span className="byk-ltr" translate="no">
                          {r.name}
                        </span>
                      </Td>
                      <Td>{r.kind === 'app' ? t('SCREENS') : t('BACKGROUND JOB')}</Td>
                      <Td style={number}>{Number(r.calls).toLocaleString('en-US')}</Td>
                      <Td style={{ ...number, color: over ? C.red : C.green, fontWeight: 600 }}>
                        {seconds(r.avg_ms)}
                        {over && ` · ${t('OVER THE LIMIT')}`}
                      </Td>
                      <Td style={number}>{r.before_ms == null ? '—' : seconds(r.before_ms)}</Td>
                      <Td style={number}>{seconds(r.max_ms)}</Td>
                      <Td style={number}>{seconds(r.limit_ms)}</Td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <RealSpeedPanels />
    </div>
  )
}
