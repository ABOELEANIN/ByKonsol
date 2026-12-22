'use client'
// Two tables of /admin/speed: pages and server calls as signed-in people really got them in the last 7 days.
import { useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useT } from '@/infra/i18n/client'
import { C, Empty, Panel, Td, Th, errMsg, mono } from '@/shared/ui/kit'
import { realSpeed } from '../data/admin'
import { speedText } from '../lib/realSpeed'

type Row = {
  kind: string
  name: string
  metric: string
  n: number
  within_ms: number
  good_ms: number
  good_share: number
}
const MEASURE: Record<string, string> = {
  LCP: 'Main content shown',
  INP: 'Answer to a click',
  CLS: 'Layout shift',
  FCP: 'First content shown',
  TTFB: 'First answer of the server',
}
const number = { fontVariantNumeric: 'tabular-nums' } as const

export default function RealSpeedPanels() {
  const t = useT()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    realSpeed(createClient()).then(({ data, error }) => {
      if (error) setErr(errMsg(error))
      else setRows((data ?? []) as Row[])
    })
  }, [])

  const table = (kind: 'page' | 'api') => {
    const mine = (rows ?? []).filter(r => r.kind === kind)
    if (rows && !mine.length) return <Empty>{t('No measurement yet. It starts when people use the app.')}</Empty>
    return (
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <Th>{t(kind === 'page' ? 'PAGE' : 'SERVER CALL')}</Th>
              {kind === 'page' && <Th>{t('MEASURE')}</Th>}
              <Th>{t('MEASUREMENTS')}</Th>
              <Th>{t('3 OF 4 WITHIN')}</Th>
              <Th>{t('LIMIT')}</Th>
              <Th>{t('GOOD')}</Th>
            </tr>
          </thead>
          <tbody>
            {mine.map(r => {
              const over = r.within_ms > r.good_ms
              return (
                <tr key={r.name + r.metric}>
                  <Td>
                    <span className="byk-ltr" translate="no">
                      {r.name}
                    </span>
                  </Td>
                  {kind === 'page' && <Td>{t(MEASURE[r.metric] ?? r.metric)}</Td>}
                  <Td style={number}>{Number(r.n).toLocaleString('en-US')}</Td>
                  <Td style={{ ...number, color: over ? C.red : C.green, fontWeight: 600 }}>
                    {speedText(r.metric, r.within_ms)}
                    {over && ` · ${t('OVER THE LIMIT')}`}
                  </Td>
                  <Td style={number}>{speedText(r.metric, r.good_ms)}</Td>
                  <Td style={number}>{r.good_share}%</Td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    )
  }

  return (
    <>
      <p style={{ color: C.sec, fontSize: 14, margin: '24px 0 12px' }}>
        {t('Measured in the browsers of signed-in people in the last 7 days. No personal data is kept.')}
      </p>
      {err && <div style={{ color: C.red, fontFamily: mono, fontSize: 13, marginBottom: 12 }}>{err}</div>}
      <Panel title={t('PAGES, AS PEOPLE GET THEM')}>{table('page')}</Panel>
      <div style={{ height: 16 }} />
      <Panel title={t('SERVER CALLS, AS PEOPLE GET THEM')}>{table('api')}</Panel>
    </>
  )
}
