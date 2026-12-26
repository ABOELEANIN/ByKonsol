'use client'
import { Fields } from '@/features/customs/fields'
import { PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { RecordWindow, Tabs } from '@/shared/ui/register'
import { useBooks, type Loaded, type Tab } from '../hooks/useBooks'
import { ruleFields, stepFields } from '../lib/books'
import { DifferencesTab } from './DifferencesTab'
import { PartsTab } from './PartsTab'
import { RulesTab } from './RulesTab'

const TABS: [Tab, string][] = [
  ['PARTS', 'AMOUNTS AND THE BOOKS'],
  ['DIFFERENCES', 'EXCHANGE DIFFERENCES'],
  ['RULES', 'RULES OF FINANCE'],
]
const PAGES = { PARTS: PartsTab, DIFFERENCES: DifferencesTab, RULES: RulesTab }
const KICKER = 'CHECK AGAINST THE BOOKS'

function Windows({ m }: { m: Loaded }) {
  const { rule, posting } = m
  const [r, p] = [rule.row, posting.row]
  if (r)
    return (
      <RecordWindow
        {...{ kicker: KICKER, title: 'NEW RULE OF FINANCE', busy: m.busy, close: rule.close }}
        save={() => m.saveRule(r)}
      >
        <Fields specs={ruleFields} values={r} set={part => rule.change(x => ({ ...x, ...part }))} />
      </RecordWindow>
    )
  if (!p) return null
  return (
    <RecordWindow
      {...{ kicker: KICKER, title: 'WRITTEN IN THE BOOKS', busy: m.busy, close: posting.close }}
      save={() => m.savePosting(p)}
    >
      <Fields specs={stepFields('POSTED')} values={p} set={part => posting.change(x => ({ ...x, ...part }))} />
    </RecordWindow>
  )
}

function Loadable({ m }: { m: Loaded }) {
  const Page = PAGES[m.tab]
  return (
    <>
      <NoAnswer why={m.why} again={m.load} />
      <Tabs tabs={TABS} at={m.tab} go={m.setTab} />
      <Page m={m} />
      <Windows m={m} />
    </>
  )
}

/** CHECK AGAINST THE BOOKS: what Finance confirmed and booked, amount by amount, and the exchange differences */
export function BooksClient() {
  const { flash, node } = useToast()
  const m = useBooks(flash)
  const { home } = m
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="LANDED COST MANAGEMENT"
        title="CHECK AGAINST THE BOOKS"
        sub="Every amount that customs asked for beside the entry of the accounting program, and the exchange differences that Finance books under its own rule."
      />
      {home ? <Loadable m={{ ...m, home }} /> : <Waiting why={m.why} again={m.load} />}
      {node}
    </div>
  )
}
