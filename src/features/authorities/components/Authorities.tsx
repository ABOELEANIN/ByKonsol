'use client'
import { Empty, PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting as Wait } from '@/shared/ui/NoAnswer'
import { Tabs } from '@/shared/ui/register'
import { type Loaded, type Tab, useAuthorities } from '../hooks/useAuthorities'
import { exemptForm, type Home, type Scope } from '../lib/authorities'
import { Codes } from './Codes'
import { DayRules } from './DayRules'
import { Flows, NotNeeded, Waiting } from './Flows'
import { FlowView } from './FlowView'
import { Windows } from './Windows'

const Lists = (p: { m: Loaded; rows: Scope[] }) => (
  <>
    <Codes {...p} />
    <DayRules m={p.m} />
  </>
)
function Part({ m }: { m: Loaded }) {
  if (m.tab === 'OPEN') return <Waiting m={m} />
  if (m.tab === 'EXEMPT') return <NotNeeded m={m} add={() => m.exempt.open(exemptForm(m.home.authorities))} />
  if (m.tab === 'CODES') return m.scope ? <Lists m={m} rows={m.scope} /> : <Wait why={m.why} again={m.load} />
  return <Flows m={m} />
}
const tabs = (home: Home): [Tab, string][] => [
  ['FLOWS', 'FLOWS'],
  ['OPEN', `WAITING (${home.open.length})`],
  ['EXEMPT', 'NOT NEEDED'],
  ['CODES', 'HS CODES AND LAST DAYS'],
]

/** GOEIC AND NTRA: one flow for each authority that looks at an import before customs releases it */
export function Authorities() {
  const { flash, node } = useToast()
  const m = useAuthorities(flash)
  const { home } = m
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="MYCUSTOMS"
        title="GOEIC AND NTRA"
        sub="Inspections and approvals of imports: what waits, where each one stands, and the last days."
      />
      {!home ? (
        <Wait why={m.why} again={m.load} />
      ) : !home.authorities ? (
        <Empty>Customs is switched off for this organization.</Empty>
      ) : (
        <>
          <NoAnswer why={m.why} again={m.load} />
          <Tabs tabs={tabs(home)} at={m.tab} go={m.setTab} />
          <Part m={{ ...m, home }} />
          {m.at && <FlowView f={m.at} m={{ ...m, home }} />}
          <Windows m={{ ...m, home }} />
        </>
      )}
      {node}
    </div>
  )
}
