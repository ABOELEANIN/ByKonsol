'use client'
import dynamic from 'next/dynamic'
import { PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs } from '@/shared/ui/register'
import { useFiles, type Loaded, type Tab } from '../hooks/useFiles'
import { FilesList } from './FilesList'

// One file, and the tabs that are opened less often, are fetched when somebody opens them. Without `loading` the tab before would stay in view.
const loading = () => null
const FileDetail = dynamic(() => import('./FileDetail').then(m => m.FileDetail), { loading })
const Register = dynamic(() => import('@/features/rules/parts').then(m => m.RulesTab), { loading })
const RulesTab = dynamic(() => import('./RulesTab').then(m => m.RulesTab), { loading })
const StockTab = dynamic(() => import('./StockTab').then(m => m.StockTab), { loading })

const ProfileTab = dynamic(() => import('./ProfileTab').then(m => m.ProfileTab), { loading })

const TABS: [Tab, string][] = [
  ['FILES', 'CUSTOMS FILES'],
  ['STOCK', 'UNDER CUSTOMS CONTROL'],
  ['RULES', 'ROUTES AND RULES'],
  ['REGISTER', 'CUSTOMS RULES'],
  ['PROFILE', 'CUSTOMS PROFILE'],
]
const Rules = ({ m }: { m: Loaded }) => <Register flash={m.flash} />
const Profile = ({ m }: { m: Loaded }) => <ProfileTab flash={m.flash} />
const PAGES = { FILES: FilesList, STOCK: StockTab, RULES: RulesTab, REGISTER: Rules, PROFILE: Profile }

function Shown({ m }: { m: Loaded }) {
  if (m.file) return <FileDetail m={{ ...m, file: m.file }} />
  const Page = PAGES[m.tab]
  const go = {
    ...{ FILES: m.showFiles, STOCK: m.showControl, RULES: () => void m.showRules() },
    ...{ REGISTER: m.showRegister, PROFILE: m.showProfile },
  }
  return (
    <>
      <Tabs tabs={TABS} at={m.tab} go={tab => go[tab]()} />
      <Page m={m} />
    </>
  )
}

/** CUSTOMS FILES: every shipment that customs has to clear, from the first question to the closed file */
export function FilesClient({ way = '' }: { way?: string }) {
  const { flash, node } = useToast()
  const m = useFiles(flash, way)
  const { home } = m
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="MYCUSTOMS"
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
