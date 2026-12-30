'use client'
import { useCallback, useEffect, useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { Badge, Btn, C, Input, Panel, Td, Th, errMsg, exo, mono } from '@/shared/ui/kit'
import { unread } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { dayText } from '@/shared/lib/when'
import { aiManagerSet, aiManagerStatus } from '../../../data/platform'
import { planDone, type AiPlan } from '../../../lib/aiManager'
import { Stat } from './parts'

function PlanStats({ a }: { a: AiPlan }) {
  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        borderTop: `1px solid ${C.border}`,
        borderBottom: `1px solid ${C.border}`,
      }}
    >
      <Stat label="SOURCES WATCHED" value={a.sources.length} note="portal tables recorded on every change" />
      <Stat label="RAW HISTORY KEPT" value={`${a.retention_days} d`} note="the whole 2-year window" />
      <Stat
        label="CROSS-ORGANIZATION BENCHMARKS"
        value={a.platform_benchmarks}
        note={`${a.platform_ready} ready (3+ organizations)`}
      />
      <Stat
        label="KNOWLEDGE AREAS"
        value={Object.keys(a.domains).length}
        note={
          Object.entries(a.domains)
            .map(([k, v]) => `${k} ${v}`)
            .join(' · ') || 'none yet'
        }
      />
    </div>
  )
}

function GrowthTable({ growth }: { growth: AiPlan['growth'] }) {
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          <Th>MONTH</Th>
          <Th>RAW EVENTS</Th>
          <Th>FACTS</Th>
          <Th>BENCHMARKS</Th>
          <Th>EMAILS READ</Th>
          <Th>ORGANIZATIONS</Th>
        </tr>
      </thead>
      <tbody>
        {growth.map(g => (
          <tr key={g.month}>
            <Td>{g.month}</Td>
            <Td>{g.raw_events}</Td>
            <Td>{g.facts}</Td>
            <Td>{g.benchmarks}</Td>
            <Td>{g.emails_read}</Td>
            <Td>{g.companies}</Td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** The two years in which the AI only learns: how far, what it keeps, and what it may read */
export function SilentPlan({ supabase, flash }: { supabase: Db; flash: (m: string, ok?: boolean) => void }) {
  const [a, setA] = useState<AiPlan | null>(null)
  const [why, setWhy] = useState('')
  const [cap, setCap] = useState<string | null>(null)
  const load = useCallback(async () => {
    const answer = await aiManagerStatus(supabase)
    setWhy(unread(answer))
    if (!answer.data) return
    const plan = answer.data as AiPlan
    setA(plan)
    setCap(c => c ?? String(plan.email_cap)) // what is being typed stays
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])
  if (!a) return <NoAnswer why={why} again={load} />
  const save = async (all: boolean | null, c: number | null) => {
    const { error } = await aiManagerSet(supabase, { p_all_shared_email: all, p_email_cap: c })
    if (error) flash(errMsg(error), false)
    else {
      flash('Saved')
      load()
    }
  }
  return (
    <Panel title="SILENT LEARNING PLAN · 2 YEARS">
      <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <Badge color={a.silent ? C.purple : C.green}>{a.silent ? '🔇 SILENT' : 'SILENCE ENDED'}</Badge>
          <span style={{ fontFamily: exo, fontSize: 14, color: C.text }}>
            Learning only, until{' '}
            <b>{dayText(a.silent_until, undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</b> ·{' '}
            {a.days_left} days left
          </span>
        </div>
        <div style={{ height: 8, background: C.border, borderRadius: 4, overflow: 'hidden' }}>
          <div style={{ width: `${planDone(a.days_left)}%`, height: '100%', background: C.purple }} />
        </div>
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.6 }}>
          Nothing learned is shown, suggested or sent to any organization or user while silent. It watches, records and
          builds knowledge only; any future feature that would use it must pass the silence check first.
        </div>
        <PlanStats a={a} />
        <div
          style={{
            display: 'flex',
            gap: 14,
            alignItems: 'center',
            flexWrap: 'wrap',
            fontFamily: exo,
            fontSize: 13,
            color: C.sec,
          }}
        >
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={a.all_shared_email} onChange={e => save(e.target.checked, null)} />
            Read every shared-mailbox email (not only shipment-linked)
          </label>
          <span>Daily limit</span>
          <Input
            value={cap ?? ''}
            onChange={e => setCap(e.target.value.replace(/[^0-9]/g, ''))}
            style={{ width: 80, padding: '4px 8px', fontSize: 13 }}
          />
          <Btn small variant="ghost" disabled={!cap} onClick={() => save(null, Number(cap))}>
            SAVE
          </Btn>
          {!a.ai_key_saved && <Badge color={C.amber}>AI KEY NOT SAVED · EMAIL READING WAITS</Badge>}
        </div>
        {a.growth.length > 0 && <GrowthTable growth={a.growth} />}
        <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.03em' }}>
          WATCHING: {a.sources.join(' · ').toUpperCase()}
        </div>
      </div>
    </Panel>
  )
}
