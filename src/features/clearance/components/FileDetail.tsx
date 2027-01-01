import dynamic from 'next/dynamic'
import { useState } from 'react'
import { Facts } from '@/features/development/parts'
import { Btn, C, Input } from '@/shared/ui/kit'
import { Card, Hint, Tabs, Word } from '@/shared/ui/register'
import type { Opened, Part } from '../hooks/useFiles'
import { say, type State } from '../lib/files'
import { standOf } from '../lib/whole'
import { PURPOSES, ROUTES } from '../lib/words'
import { GoodsPart, LotWindow, MoveWindow } from './GoodsPart'
import { StateBadge, VerdictBadge } from './parts'
import { RoutePart } from './RoutePart'
import { ChecklistPart, CustomsPart, FactWindow, HistoryPart, ItemWindow, ModulesPart, PapersPart } from './WorkParts'

// Parts that are opened less often are fetched when somebody opens them. Without `loading` the part before would stay in view.
const loading = () => null
const CheckedPart = dynamic(() => import('./CheckedPart').then(m => m.CheckedPart), { loading })
const PermitPart = dynamic(() => import('./PermitPart').then(m => m.PermitPart), { loading })
const ShipmentPart = dynamic(() => import('./ShipmentPart').then(m => m.ShipmentPart), { loading })
const WholePart = dynamic(() => import('./WholePart').then(m => m.WholePart), { loading })

const PARTS: [Part, string][] = [
  ['WHOLE', 'WHOLE FILE'],
  ['SHIPMENT', 'FROM THE SHIPMENT'],
  ['ROUTE', 'MOVEMENT AND ROUTE'],
  ['PERMIT', 'PERMIT OF THE ZONE'],
  ['CHECKLIST', 'CHECKLIST'],
  ['CHECKED', 'CHECKED BY CUSTOMS'],
  ['GOODS', 'GOODS'],
  ['CUSTOMS', 'AT CUSTOMS'],
  ['MODULES', 'COMPLIANCE MODULES'],
  ['PAPERS', 'PAPERS'],
  ['HISTORY', 'HISTORY'],
]
const PAGES = {
  ...{ ROUTE: RoutePart, PERMIT: PermitPart, CHECKLIST: ChecklistPart, GOODS: GoodsPart, CUSTOMS: CustomsPart },
  ...{ MODULES: ModulesPart, CHECKED: CheckedPart, PAPERS: PapersPart, HISTORY: HistoryPart },
  ...{ WHOLE: WholePart, SHIPMENT: ShipmentPart },
}

type Step = { action: string; label: string; approves?: boolean }
const NEXT: Record<State, { ask: string; steps: Step[] } | null> = {
  QUESTION: null,
  REVIEW: {
    ask: 'Text or person the decision stands on',
    steps: [
      { action: 'REVIEW_AGREED', label: 'AGREE', approves: true },
      { action: 'REVIEW_REFUSED', label: 'REFUSE', approves: true },
    ],
  },
  PREPARE: {
    ask: 'Who checked the rules of this route',
    steps: [{ action: 'READY', label: 'READY FOR THE DECLARATION', approves: true }],
  },
  READY: { ask: 'Reason', steps: [{ action: 'NOT_READY', label: 'NOT READY YET' }] },
  ...{ SUBMITTED: null, REGISTERED: null, RELEASED: null },
  LEFT: { ask: 'Note', steps: [{ action: 'CLOSED', label: 'CLOSE THE FILE', approves: true }] },
  CLOSED: { ask: 'Reason', steps: [{ action: 'REOPENED', label: 'OPEN AGAIN', approves: true }] },
}
const SPLIT: Step = { action: 'SPLIT', label: 'NEW PART FOR OTHER GOODS' }

/** The decision that is due, with its note; another person than the one who chose the route takes it */
function Decision({ m }: { m: Opened }) {
  const [note, setNote] = useState('')
  const [splits, setSplits] = useState(false)
  const next = splits ? { ask: 'Which goods go into the new part', steps: [SPLIT] } : NEXT[m.file.state]
  const canSplit = ['QUESTION', 'PREPARE', 'READY'].includes(m.file.state)
  const may = (s: Step) => (s.approves ? m.home.may_approve : m.home.may_prepare)
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 12 }}>
      {next && (
        <Input
          aria-label={next.ask}
          placeholder={next.ask}
          value={note}
          maxLength={500}
          onChange={e => setNote(e.target.value)}
          style={{ minWidth: 240, flex: '0 1 360px' }}
        />
      )}
      {next?.steps.map(s => (
        <Btn
          key={s.action}
          small
          disabled={m.busy || !may(s)}
          onClick={async () => {
            if (!(await m.step(s.action, note))) return
            setNote('')
            setSplits(false)
          }}
        >
          {s.label}
        </Btn>
      ))}
      {canSplit && (
        <Btn small variant="ghost" onClick={() => setSplits(!splits)}>
          {splits ? 'CANCEL' : 'SPLIT THE FILE'}
        </Btn>
      )}
    </div>
  )
}

function Head({ m }: { m: Opened }) {
  const { file: f, state, items, rules_changed, whole } = m.file
  const done = items.filter(i => i.status !== 'OPEN').length
  return (
    <Card title={`${f.reference}${f.part_no > 1 ? ` / ${f.part_no}` : ''}`} right={<StateBadge of={state} />}>
      <div style={{ padding: '12px 14px' }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', color: C.text }}>
          <Word>{f.route ? say(ROUTES, f.route) : 'No route chosen yet'}</Word>
          {f.verdict && <VerdictBadge of={f.verdict} />}
        </div>
        {f.purpose && <Hint>{say(PURPOSES, f.purpose)}</Hint>}
        <Facts
          facts={[
            ['Customs file', whole?.no ?? null],
            ['Declarations', whole ? standOf(whole) : null],
            // read from left to right in Arabic too
            ['Checklist', items.length ? `\u2066${done} / ${items.length}\u2069` : null],
            ['To be done by', f.due_on],
            ['Goods of this part', f.covers],
          ]}
        />
        {rules_changed && (
          <div style={{ color: C.amber, fontSize: 13, marginTop: 8 }}>
            The rules of this route changed after it was chosen. Read them again and take the route again.
          </div>
        )}
        <Decision key={`${f.id} ${state}`} m={m} />
      </div>
    </Card>
  )
}

/** One customs file: what it is, what is due, and its parts */
export function FileDetail({ m }: { m: Opened }) {
  // the permit is a part of the file only when a zone is on one side
  const parts = PARTS.filter(([part]) => part !== 'PERMIT' || m.file.permit)
  const at = parts.some(([part]) => part === m.part) ? m.part : 'ROUTE'
  const Page = PAGES[at]
  return (
    <>
      <div style={{ marginBottom: 12 }}>
        <Btn small variant="ghost" onClick={m.close}>
          ALL CUSTOMS FILES
        </Btn>
      </div>
      <Head m={m} />
      <Tabs tabs={parts} at={at} go={m.setPart} />
      <Page m={m} />
      <ItemWindow m={m} />
      <FactWindow m={m} />
      <LotWindow m={m} />
      <MoveWindow m={m} />
    </>
  )
}
