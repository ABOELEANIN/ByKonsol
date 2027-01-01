import { Fragment } from 'react'
import Link from '@/shared/lib/nav'
import { Fields } from '@/features/customs/fields'
import { labelIn, PAPER_KINDS } from '@/features/industrial/parts'
import { ALL_REGIMES } from '@/features/obligations/parts'
import { todayIso } from '@/shared/lib/format'
import { inGroups } from '@/shared/lib/moduleGroups'
import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { ModuleGroupTitle } from '@/shared/ui/ModuleGroupTitle'
import { PaperList } from '@/shared/ui/PaperList'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, RecordWindow, Table, Value, Word } from '@/shared/ui/register'
import type { Opened } from '../hooks/useFiles'
import {
  codeWords,
  eventName,
  factFields,
  factOptions,
  isFact,
  itemFields,
  itemOf,
  itemsByStage,
  MODULE_PAGES,
  notGone,
  type Item,
  say,
} from '../lib/files'
import { MODULES, ONLY_WHEN, STAGES, STEPS, WHO } from '../lib/words'
import { BrokerCard } from './BrokerCard'
import { Plain } from './parts'

const pad = { padding: '10px 14px' }
const STATUS = {
  OPEN: { word: 'Open', color: C.amber },
  DONE: { word: 'Done', color: C.green },
  NOT_NEEDED: { word: 'Not needed', color: C.faint },
}

function ItemRow({ m, i }: { m: Opened; i: Item }) {
  const until = i.valid_until ?? '—'
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Word>{say(STEPS, i.step)}</Word>
        {i.only_when && <Hint>{say(ONLY_WHEN, i.step)}</Hint>}
      </Td>
      <Td>
        <Word>{i.kind === 'DOC' ? 'Paper' : 'Task'}</Word>
      </Td>
      <Td>
        <Word>{say(WHO, i.who)}</Word>
      </Td>
      <Td>
        <Badge color={STATUS[i.status].color}>{STATUS[i.status].word}</Badge>
      </Td>
      <Td>
        <Value>{[i.reference, i.note].filter(Boolean).join(' · ') || '—'}</Value>
      </Td>
      <Td style={{ ...nowrap, color: until < todayIso() ? C.red : undefined }}>
        <Value>{until}</Value>
      </Td>
      <Plain>{i.by ? `${i.by} · ${i.on}` : null}</Plain>
      <Td>
        <Btn small variant="ghost" disabled={m.busy || !m.home.may_prepare} onClick={() => m.item.open(itemOf(i))}>
          WRITE DOWN
        </Btn>
      </Td>
    </tr>
  )
}

export function ChecklistPart({ m }: { m: Opened }) {
  const stages = itemsByStage(m.file.items)
  if (!stages.length) return <Empty>The checklist comes with the route. Choose the route first.</Empty>
  return (
    <>
      {stages.map(s => (
        <Card key={s.stage} title={say(STAGES, s.stage)}>
          <Table heads={['WHAT', 'KIND', 'WHO', 'STATUS', 'NUMBER OR NAME', 'VALID UNTIL', 'BY', '']}>
            {s.items.map(i => (
              <ItemRow key={i.id} m={m} i={i} />
            ))}
          </Table>
        </Card>
      ))}
    </>
  )
}
export function ItemWindow({ m }: { m: Opened }) {
  const v = m.item.row
  const item = m.file.items.find(i => String(i.id) === v?.id)
  if (!v || !item) return null
  return (
    <RecordWindow
      kicker="CUSTOMS FILES"
      title={say(STEPS, item.step)}
      busy={m.busy}
      close={m.item.close}
      save={() => void m.saveItem(v)}
    >
      <Fields specs={itemFields(item)} values={v} set={more => m.item.change(was => ({ ...was, ...more }))} />
    </RecordWindow>
  )
}

function Declarations({ m }: { m: Opened }) {
  const { declarations, file } = m.file
  return (
    <Card title="DECLARATIONS OF THIS SHIPMENT">
      {declarations.length ? (
        <Table heads={['NUMBER', 'KIND', 'CUSTOMS REGIME', 'STATUS']}>
          {declarations.map(d => (
            <tr key={d.id}>
              <Plain>{d.no}</Plain>
              <Plain>{d.type}</Plain>
              <Td style={{ color: d.fits ? undefined : C.red }}>
                <Word>{labelIn(ALL_REGIMES, d.regime)}</Word>
                {!d.fits && file.regime && <Hint>This is not the regime of the route.</Hint>}
              </Td>
              <Td>
                <Word>{d.status}</Word>
              </Td>
            </tr>
          ))}
        </Table>
      ) : (
        <div style={pad}>
          <Hint>No declaration of this shipment is in the app yet. It is made on the page CUSTOMS.</Hint>
        </div>
      )}
    </Card>
  )
}

export function CustomsPart({ m }: { m: Opened }) {
  const facts = m.file.events.filter(e => isFact(e.kind) || e.kind === 'CANCELLED')
  const rest = notGone(m.file)
  const options = factOptions(m.file)
  return (
    <>
      <Card
        title="WHAT CUSTOMS DID"
        right={
          options.length > 0 && (
            <Btn
              small
              disabled={m.busy || !m.home.may_prepare}
              onClick={() => m.fact.open({ kind: '', happened_on: todayIso(), reference: '', packages: '', note: '' })}
            >
              + WRITE DOWN WHAT HAPPENED
            </Btn>
          )
        }
      >
        <div style={pad}>
          <Hint>
            The app sends nothing to customs. Each step of the authority is written down here by a person, with the
            number or the paper that proves it.
          </Hint>
          {rest !== null && rest > 0 && (
            <div style={{ color: C.amber, fontSize: 13, marginTop: 8 }}>
              <Word>Packages released by customs that have not left:</Word> <Value>{rest}</Value>
            </div>
          )}
        </div>
        {facts.length > 0 && (
          <Table heads={['DAY', 'WHAT HAPPENED', 'PROOF', 'PACKAGES', 'NOTE', 'BY', '']}>
            {facts.map(e => (
              <tr key={e.id} style={{ opacity: e.back ? 0.5 : 1 }}>
                <Plain>{e.on}</Plain>
                <Td style={{ color: C.text }}>
                  <Word>{eventName(e.kind)}</Word>
                  {e.back && <Hint>Taken back</Hint>}
                </Td>
                <Plain>{e.reference}</Plain>
                <Plain>{e.packages}</Plain>
                <Plain>{e.note}</Plain>
                <Plain>{e.by}</Plain>
                <Td>
                  {!e.back && isFact(e.kind) && m.home.may_prepare && (
                    <ReasonButton
                      busy={m.busy}
                      label="TAKE BACK"
                      run={note => m.step('TAKEN_BACK', note, { event: e.id })}
                    />
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <BrokerCard m={m} />
      <Declarations m={m} />
    </>
  )
}
export function FactWindow({ m }: { m: Opened }) {
  const v = m.fact.row
  if (!v) return null
  return (
    <RecordWindow
      kicker="CUSTOMS FILES"
      title="WHAT CUSTOMS DID"
      busy={m.busy}
      close={m.fact.close}
      save={() => void m.saveFact(v)}
    >
      <Fields specs={factFields(m.file)} values={v} set={more => m.fact.change(was => ({ ...was, ...more }))} />
    </RecordWindow>
  )
}

/** Customs is the start: its modules and those of compliance and finance go on from the file */
export function ModulesPart({ m }: { m: Opened }) {
  const applyFirst = (rows: typeof m.file.modules) => [...rows].sort((a, b) => Number(b.applies) - Number(a.applies))
  return (
    <Card title="MODULES OF THIS FILE">
      <div style={pad}>
        <Hint>
          The route decides which modules go on from here. They take the goods, the regime and the numbers from the
          declaration of this shipment.
        </Hint>
      </div>
      <Table heads={['MODULE', 'WHAT IT DOES', 'FOR THIS ROUTE', '']}>
        {inGroups(m.file.modules).map(({ group, rows }) => (
          <Fragment key={group.code}>
            <tr>
              <td colSpan={4} style={{ padding: '12px 14px 0' }}>
                <ModuleGroupTitle group={group} />
              </td>
            </tr>
            {applyFirst(rows).map(x => (
              <tr key={x.code} style={{ opacity: x.applies ? 1 : 0.55 }}>
                <Plain>{x.code}</Plain>
                <Td style={{ color: C.text }}>
                  <Word>{say(MODULES, x.code)}</Word>
                </Td>
                <Td>
                  <Badge color={x.applies ? C.green : C.faint}>{x.applies ? 'Applies' : 'Not for this route'}</Badge>
                  {x.applies && !x.on && <Hint>Switched off in the settings</Hint>}
                </Td>
                <Td>
                  {x.applies && x.on && (
                    <Link href={MODULE_PAGES[x.code] ?? '/customs'} style={{ color: C.blue, fontSize: 12 }}>
                      OPEN
                    </Link>
                  )}
                </Td>
              </tr>
            ))}
          </Fragment>
        ))}
      </Table>
    </Card>
  )
}

export function PapersPart({ m }: { m: Opened }) {
  return (
    <Card title="PAPERS">
      <div style={pad}>
        <PaperList
          papers={m.file.papers}
          kinds={PAPER_KINDS}
          work={m.papers('CUSTOMS_FILE', m.file.file.id)}
          label="Paper of the customs file"
          empty="No papers yet. Add the letters, receipts and decisions this file stands on."
          closed={m.file.state === 'CLOSED' || !m.home.may_prepare}
        />
      </div>
    </Card>
  )
}

/** What the database wrote as codes is read as words, one per line; what a person typed stays as it is */
function Words({ of, text }: { of: string[] | null; text: string | null }) {
  if (!of) return <Value>{text ?? '—'}</Value>
  return of.map(w => (
    <div key={w}>
      <Word>{w}</Word>
    </div>
  ))
}

/** The answers are codes and the name of a zone procedure comes from a list: both are read in the language of the person */
const noteWords = (kind: string, note: string | null) =>
  kind === 'ANSWERED' ? codeWords(note) : kind === 'PERMIT' && note ? [note] : null

export function HistoryPart({ m }: { m: Opened }) {
  return (
    <Card title="HISTORY">
      <Table heads={['DAY', 'WHAT HAPPENED', 'REFERENCE', 'NOTE', 'BY']}>
        {m.file.events.map(e => (
          <tr key={e.id}>
            <Plain>{e.on}</Plain>
            <Td style={{ color: C.text }}>
              <Word>{eventName(e.kind)}</Word>
            </Td>
            <Td>
              <Words of={e.kind === 'CHOSEN' ? codeWords(e.reference) : null} text={e.reference} />
            </Td>
            <Td>
              <Words of={noteWords(e.kind, e.note)} text={e.note} />
            </Td>
            <Plain>{e.by}</Plain>
          </tr>
        ))}
      </Table>
    </Card>
  )
}
