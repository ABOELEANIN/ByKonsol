'use client'
import { C, PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { useClaims, type Claims, type Tab } from '../hooks/useClaims'
import type { Home } from '../lib/claims'
import { ClaimsList } from './ClaimsList'
import { ClaimWindow } from './ClaimWindow'
import { Guarantees, GuaranteeWindow, MoveWindow } from './Guarantees'
import { Overview } from './Overview'
import { PaidDuty, PaymentWindow } from './PaidDuty'
import { Sources, SourceWindow } from './Sources'
import { StepWindow } from './StepWindow'

const TABS: [Tab, string][] = [
  ['OVERVIEW', 'OVERVIEW'],
  ['GUARANTEES', 'GUARANTEES'],
  ['CLAIMS', 'CLAIMS'],
  ['PAID', 'PAID DUTY'],
  ['SOURCES', 'LEGAL SOURCES'],
]

function Tabs({ m }: { m: Claims }) {
  return (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', borderBottom: `1px solid ${C.border}`, marginBottom: 14 }}>
      {TABS.map(([key, label]) => (
        <button
          key={key}
          type="button"
          aria-pressed={m.tab === key}
          onClick={() => m.setTab(key)}
          style={{
            background: 'none',
            border: 'none',
            borderBottom: `2px solid ${m.tab === key ? C.orange : 'transparent'}`,
            padding: '8px 12px',
            color: m.tab === key ? C.text : C.muted,
            fontSize: 12,
            cursor: 'pointer',
          }}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

function Content({ m, home }: { m: Claims; home: Home }) {
  return (
    <>
      {m.tab === 'OVERVIEW' && <Overview m={m} home={home} />}
      {m.tab === 'GUARANTEES' && <Guarantees m={m} list={home.guarantees} />}
      {m.tab === 'CLAIMS' && <ClaimsList m={m} home={home} />}
      {m.tab === 'PAID' && <PaidDuty m={m} />}
      {m.tab === 'SOURCES' && <Sources m={m} home={home} />}
      <GuaranteeWindow m={m} />
      <MoveWindow m={m} />
      <ClaimWindow m={m} home={home} />
      <StepWindow m={m} />
      <PaymentWindow m={m} />
      <SourceWindow m={m} />
    </>
  )
}

/** GUARANTEES & CLAIMS: what customs holds, what customs owes, and by when something has to be done */
export function ClaimsClient() {
  const { flash, node } = useToast()
  const m = useClaims(flash)
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="OPERATIONS"
        title="GUARANTEES & CLAIMS"
        sub="Customs guarantees, duty that was paid, claims for duty back and export support, and the days that count."
      />
      {!m.home ? (
        <Waiting why={m.why} again={m.load} />
      ) : (
        <>
          <NoAnswer why={m.why} again={m.load} />
          <Tabs m={m} />
          <Content m={m} home={m.home} />
        </>
      )}
      {node}
    </div>
  )
}
