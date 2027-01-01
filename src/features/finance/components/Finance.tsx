'use client'
import { Empty, PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs } from '@/shared/ui/register'
import { type Loaded, type Tab, useFinance } from '../hooks/useFinance'
import type { Home } from '../lib/finance'
import { Decisions } from './Decisions'
import { Declarations } from './Declarations'
import { FileView } from './FileView'
import { RulesView } from './RulesView'
import { Windows } from './Windows'

function Part({ m }: { m: Loaded }) {
  if (m.tab === 'DECISIONS') return <Decisions m={m} />
  if (m.tab === 'RULES')
    return m.rules ? <RulesView m={m} rules={m.rules} /> : <Waiting why={m.why} again={() => m.setTab('FIGURES')} />
  return (
    <>
      <Declarations m={m} />
      {m.file && <FileView f={m.file} m={m} />}
    </>
  )
}
const tabs = (home: Home): [Tab, string][] => [
  ['FIGURES', 'FIGURES'],
  ['DECISIONS', `HS CODE DECISIONS (${home.decisions.length})`],
  ['RULES', 'TARIFF AND EXTRA DUTIES'],
]

/** CUSTOMS FINANCE: estimate, broker, customs and payment, never one in place of another */
export function Finance({ declaration }: { declaration?: string }) {
  const { flash, node } = useToast()
  const m = useFinance(flash, declaration)
  const { home } = m
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="MYFINANCES"
        title="CUSTOMS FINANCE"
        sub="What was estimated, worked out by the broker, assessed by customs and paid, side by side."
      />
      {!home ? (
        <Waiting why={m.why} again={m.load} />
      ) : !home.rows ? (
        <Empty>Customs is switched off for this organization.</Empty>
      ) : (
        <>
          <NoAnswer why={m.why} again={m.load} />
          <Tabs tabs={tabs(home)} at={m.tab} go={m.setTab} />
          <Part m={{ ...m, home }} />
          <Windows m={{ ...m, home }} />
        </>
      )}
      {node}
    </div>
  )
}
