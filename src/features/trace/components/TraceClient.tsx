'use client'
import { Btn, Input, PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs } from '@/shared/ui/register'
import { useTrace, type Tab, type Trace } from '../hooks/useTrace'
import { BalancesTab, ExportsTab, LotsTab } from './Lists'
import { ExportWindow, LotWindow } from './TraceWindows'

const TABS: [Tab, string][] = [
  ['LOTS', 'LOTS'],
  ['EXPORTS', 'EXPORTS'],
  ['BALANCES', 'BALANCE BY CUSTOMS REGIME'],
]
const PAGES = { LOTS: LotsTab, EXPORTS: ExportsTab, BALANCES: BalancesTab }

function Search({ m }: { m: Trace }) {
  return (
    <form
      style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}
      onSubmit={e => {
        e.preventDefault()
        m.look()
      }}
    >
      <Input
        aria-label="Material, lot or declaration"
        placeholder="Material, lot or declaration"
        value={m.typed}
        maxLength={100}
        onChange={e => m.type(e.target.value)}
        style={{ minWidth: 240, flex: '0 1 360px' }}
      />
      <Btn small type="submit">
        SEARCH
      </Btn>
    </form>
  )
}

function Loaded({ m }: { m: Trace }) {
  const Page = PAGES[m.tab]
  return (
    <>
      <NoAnswer why={m.why} again={m.load} />
      <Search m={m} />
      <Tabs tabs={TABS} at={m.tab} go={m.setTab} />
      <Page m={m} />
      {m.shown && 'lot' in m.shown && <LotWindow m={m} t={m.shown.lot} />}
      {m.shown && 'exported' in m.shown && <ExportWindow m={m} x={m.shown.exported} />}
    </>
  )
}

/** MATERIAL TRACE: from the purchase order to the books, and from an export back to the lots and regimes it was made of */
export function TraceClient() {
  const { flash, node } = useToast()
  const m = useTrace(flash)
  const { home } = m
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="CUSTOMS CONTROL"
        title="MATERIAL TRACE"
        sub="The way of every lot, from its purchase order through customs and production to the export and the books, and back."
      />
      {home ? <Loaded m={{ ...m, home }} /> : <Waiting why={m.why} again={m.load} />}
      {node}
    </div>
  )
}
