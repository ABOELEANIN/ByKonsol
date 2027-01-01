'use client'
import { RulesTab as Register } from '@/features/rules/parts'
import { PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs } from '@/shared/ui/register'
import { useFiles, type Loaded, type Tab } from '../hooks/useFiles'
import { FileDetail } from './FileDetail'
import { FilesList } from './FilesList'
import { RulesTab } from './RulesTab'
import { StockTab } from './StockTab'

const TABS: [Tab, string][] = [
  ['FILES', 'CUSTOMS FILES'],
  ['STOCK', 'UNDER CUSTOMS CONTROL'],
  ['RULES', 'ROUTES AND RULES'],
  ['REGISTER', 'CUSTOMS RULES'],
]
const Rules = ({ m }: { m: Loaded }) => <Register flash={m.flash} />
const PAGES = { FILES: FilesList, STOCK: StockTab, RULES: RulesTab, REGISTER: Rules }

function Shown({ m }: { m: Loaded }) {
  if (m.file) return <FileDetail m={{ ...m, file: m.file }} />
  const Page = PAGES[m.tab]
  const go = { FILES: m.showFiles, STOCK: m.showControl, RULES: () => void m.showRules(), REGISTER: m.showRegister }
  return (
    <>
      <Tabs tabs={TABS} at={m.tab} go={tab => go[tab]()} />
      <Page m={m} />
    </>
  )
}

/** CUSTOMS FILES: every shipment that customs has to clear, from the first question to the closed file */
export function FilesClient() {
  const { flash, node } = useToast()
  const m = useFiles(flash)
  const { home } = m
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="CUSTOMS MANAGEMENT"
        title="CUSTOMS FILES"
        sub="Every shipment on its way through customs: its route, its papers, what customs did, and the modules that go on from there."
      />
      {home ? (
        <>
          <NoAnswer why={m.why} again={m.load} />
          <Shown m={{ ...m, home }} />
        </>
      ) : (
        <Waiting why={m.why} again={m.load} />
      )}
      {node}
    </div>
  )
}
