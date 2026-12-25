'use client'
// ENGINEERING HEALTH: the measured state of the app for the Portal Super Admin. The numbers of the source code come with the
// page, the others from public.fn_engineering_health.
import { useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useT } from '@/infra/i18n/client'
import { C, PageHeader, Panel, errMsg, mono } from '@/shared/ui/kit'
import { engineeringHealth } from '../../data/admin'
import { countOf, healthRows, healthText, worstOf, type Measured, type State } from '../../lib/health'
import { HealthTable, StateBadge } from './HealthTable'

const MISSED: State[] = ['HIGH', 'MEDIUM', 'LOW']

export default function EngineeringHealthClient({ code }: { code: Measured[] }) {
  const t = useT()
  const [live, setLive] = useState<Measured[] | null>(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    engineeringHealth(createClient()).then(({ data, error }) => {
      if (error) setErr(errMsg(error))
      setLive((data ?? []) as Measured[])
    })
  }, [])

  const sections = healthRows([...code, ...(live ?? [])])
  const all = sections.flatMap(s => s.rows)
  const tiles: [string, string][] = [
    ['VERIFIED SCORE', `${healthText('', code.find(m => m.key === 'score.total')?.value ?? null)} / 100`],
    ['ON TARGET', String(countOf(all, ['ON TARGET']))],
    ['TARGET MISSED', String(countOf(all, MISSED))],
    ['NOT MEASURED', String(countOf(all, ['NOT MEASURED']))],
  ]
  return (
    <div style={{ padding: '24px 32px', maxWidth: 1400 }}>
      <PageHeader
        kicker={t('ADMIN')}
        title={t('ENGINEERING HEALTH')}
        sub={t('Only measured values. Where nothing is measured yet, the screen says so.')}
      />
      {err && <div style={{ color: C.red, fontFamily: mono, fontSize: 13, marginBottom: 12 }}>{err}</div>}
      {!live ? (
        <div style={{ color: C.muted, fontFamily: mono, fontSize: 13 }}>{t('Loading…')}</div>
      ) : (
        <>
          <dl
            className="byk-kpi"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: 12,
              margin: '0 0 16px',
            }}
          >
            {tiles.map(([name, value]) => (
              <div
                key={name}
                style={{
                  background: C.surface,
                  border: `1px solid ${C.border}`,
                  borderRadius: 10,
                  padding: '14px 16px',
                  fontFamily: mono,
                }}
              >
                <dt style={{ fontSize: 12, color: C.muted }}>{t(name)}</dt>
                <dd className="byk-ltr" style={{ margin: '6px 0 0', fontSize: 24, fontWeight: 700, color: C.text }}>
                  {value}
                </dd>
              </div>
            ))}
          </dl>
          <div style={{ display: 'grid', gap: 12 }}>
            {sections.map(s => (
              <Panel key={s.title} id={s.title} title={t(s.title)} right={<StateBadge state={worstOf(s.rows)} />}>
                <HealthTable title={t(s.title)} rows={s.rows} />
              </Panel>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
