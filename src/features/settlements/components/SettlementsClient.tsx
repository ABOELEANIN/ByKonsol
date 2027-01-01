'use client'
import { useModulesOff } from '@/features/company/modulesOff'
import { PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs } from '@/shared/ui/register'
import { useSettlements, type Loaded, type Tab } from '../hooks/useSettlements'
import { DifferenceWindow } from './DifferenceWindow'
import { ExceptionsTab } from './ExceptionsTab'
import { FoundTab } from './FoundTab'
import { RuleForm, RulesTab } from './RulesTab'
import { AnswerForm, SettlementForm, StepForm } from './SettlementForms'
import { SettlementsList } from './SettlementsList'
import { SettlementWindow } from './SettlementWindow'

const TABS: [Tab, string][] = [
  ['LIST', 'SETTLEMENTS'],
  ['FOUND', 'FOUND BY THE YEARLY REPORT'],
  ['RULES', 'RULES OF THE MONTHLY CHARGE'],
  ['EXCEPTIONS', 'EXCEPTIONS'],
]
const PAGES = { LIST: SettlementsList, FOUND: FoundTab, RULES: RulesTab, EXCEPTIONS: ExceptionsTab }

function Loadable({ m }: { m: Loaded }) {
  const Page = PAGES[m.tab]
  return (
    <>
      <NoAnswer why={m.why} again={m.load} />
      <Tabs tabs={TABS} at={m.tab} go={m.setTab} />
      <Page m={m} />
      {m.shown && <SettlementWindow m={m} s={m.shown} />}
      <DifferenceWindow m={m} />
      <SettlementForm m={m} />
      <AnswerForm m={m} />
      <StepForm m={m} />
      <RuleForm m={m} />
    </>
  )
}

/** CUSTOMS SETTLEMENTS: the duty to settle on an import line, the charge for each month, and the VAT on that charge */
export function SettlementsClient() {
  const { flash, node } = useToast()
  const m = useSettlements(flash)
  const { home } = m
  // without Customs only export support has something here: the exception that lets a claim go out
  const alone = useModulesOff().includes('CST')
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="MYCOMPLIANCE"
        title="CUSTOMS SETTLEMENTS"
        sub="Duty that has to be settled, the charge for each month since the import was registered, and the VAT on that charge, each on its own."
      />
      {alone ? (
        <ExceptionsTab m={m} />
      ) : home ? (
        <Loadable m={{ ...m, home }} />
      ) : (
        <Waiting why={m.why} again={m.load} />
      )}
      {node}
    </div>
  )
}
