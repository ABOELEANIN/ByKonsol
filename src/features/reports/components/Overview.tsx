'use client'
// Report "Overview": the totals, the shipments of each type and those started per month.
import { useModulesOff } from '@/features/company/features'
import { C, Empty, Panel, mono } from '@/shared/ui/kit'
import type { Rep } from '../data/reports'
import { MODULES } from '../lib/format'

function Tile({ label, value, sub, color = C.text }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <div
      style={{
        background: C.surface,
        border: `1px solid ${C.border}`,
        borderRadius: 10,
        padding: '14px 18px',
        minWidth: 150,
        flex: 1,
      }}
    >
      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginBottom: 6 }}>{label}</div>
      <div style={{ fontFamily: mono, fontWeight: 700, fontSize: 26, color }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: C.faint, marginTop: 2 }}>{sub}</div>}
    </div>
  )
}

const totalOf = (rep: Rep, code: string) => rep.by_module.find(x => x.module === code)?.total || 0

export default function Overview({ rep, test }: { rep: Rep; test: boolean }) {
  const off = useModulesOff()
  const s = rep.summary
  const maxMonth = Math.max(1, ...rep.by_month.map(m => m.created))
  const maxMod = Math.max(1, ...rep.by_module.map(m => m.total))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {s.total === 0 && (
        <div style={{ fontSize: 14, color: C.sec }}>
          No shipments in this period.{!test && ' Tick “Include test runs” to see the test shipments.'}
        </div>
      )}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <Tile label="SHIPMENTS" value={String(s.total)} />
        <Tile label="OPEN" value={String(s.open)} color={C.blue} />
        <Tile label="COMPLETED" value={String(s.completed)} color={C.green} />
        <Tile
          label="AVERAGE LEAD TIME"
          value={s.avg_days === null ? '—' : `${s.avg_days} d`}
          sub="start to completion"
        />
        <Tile label="LATE" value={String(s.late)} color={s.late ? C.red : C.text} sub="past the shipment due date" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))', gap: 16 }}>
        <Panel title="BY SHIPMENT TYPE">
          <div style={{ padding: 16, display: 'grid', gap: 10 }}>
            {MODULES.filter(m => !off.includes(m.code) || totalOf(rep, m.code)).map(m => {
              const r = rep.by_module.find(x => x.module === m.code)
              const tot = totalOf(rep, m.code)
              return (
                <div
                  key={m.code}
                  title={`${m.label}: ${tot} shipments, ${r?.open || 0} open, ${r?.completed || 0} completed`}
                  style={{ display: 'grid', gridTemplateColumns: '150px 1fr 120px', gap: 10, alignItems: 'center' }}
                >
                  <span style={{ fontSize: 13, color: C.sec }}>
                    <span
                      style={{
                        display: 'inline-block',
                        width: 8,
                        height: 8,
                        borderRadius: 2,
                        background: m.color,
                        marginInlineEnd: 6,
                      }}
                    />
                    {m.code} · {m.label}
                  </span>
                  <div style={{ height: 14, background: C.bg, borderRadius: 4 }}>
                    <div
                      style={{
                        width: `${(tot / maxMod) * 100}%`,
                        height: '100%',
                        background: m.color,
                        borderRadius: 4,
                        minWidth: tot ? 4 : 0,
                      }}
                    />
                  </div>
                  <span style={{ fontSize: 13, color: C.text, textAlign: 'end' }}>
                    {tot} · {r?.avg_days ?? '—'} d avg
                  </span>
                </div>
              )
            })}
          </div>
        </Panel>

        <Panel title="SHIPMENTS STARTED PER MONTH">
          {rep.by_month.length === 0 ? (
            <Empty>NO DATA</Empty>
          ) : (
            <div style={{ padding: 16 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-end',
                  gap: 6,
                  height: 140,
                  borderBottom: `1px solid ${C.border}`,
                }}
              >
                {rep.by_month.map(m => (
                  <div
                    key={m.month}
                    title={`${m.month}: ${m.created} started, ${m.completed} completed`}
                    style={{
                      flex: 1,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'flex-end',
                      height: '100%',
                    }}
                  >
                    <span style={{ fontSize: 11, color: C.sec, marginBottom: 3 }}>{m.created}</span>
                    <div
                      style={{
                        width: '70%',
                        maxWidth: 36,
                        height: `${(m.created / maxMonth) * 100}%`,
                        background: C.blue,
                        borderRadius: '4px 4px 0 0',
                        minHeight: 2,
                      }}
                    />
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                {rep.by_month.map(m => (
                  <span key={m.month} style={{ flex: 1, textAlign: 'center', fontSize: 11, color: C.faint }}>
                    {m.month}
                  </span>
                ))}
              </div>
            </div>
          )}
        </Panel>
      </div>
    </div>
  )
}
