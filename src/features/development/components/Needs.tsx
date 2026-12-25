import { useState } from 'react'
import { Fields } from '@/features/customs/fields'
import { labelIn, Named, Part } from '@/features/industrial/parts'
import { recordOf } from '@/shared/lib/answers'
import { todayIso } from '@/shared/lib/format'
import { Calculation } from '@/shared/ui/Calculation'
import { Btn, C, Empty, errMsg, Td } from '@/shared/ui/kit'
import { PaperList } from '@/shared/ui/PaperList'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import { plan } from '../data/ida'
import type { Loaded } from '../hooks/useIda'
import {
  editNeed,
  followNeed,
  needFields,
  needLineFields,
  needState,
  newNeed,
  nextNeed,
  type NeedForm,
} from '../lib/forms'
import { CATEGORIES, NEED_LAYERS, type Need, type Plan } from '../lib/ida'
import { needSteps } from '../lib/steps'
import { IDA_PAPERS } from './Licences'
import { Amount, Facts, FormWindow, Rows, Status } from './parts'

export function Needs({ m }: { m: Loaded }) {
  const open = (layer: Need['layer']) => () => m.need.open(newNeed(layer, todayIso().slice(0, 4)))
  return (
    <Card
      title="IMPORTATION REQUIREMENTS"
      right={
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Btn small onClick={open('INTERNAL')}>
            + NEW REQUIREMENT
          </Btn>
          <Btn small variant="ghost" onClick={open('SUBMITTED')}>
            + NEW SUBMISSION
          </Btn>
          <Btn small variant="ghost" onClick={open('APPROVED')}>
            + APPROVAL OF THE AUTHORITY
          </Btn>
        </div>
      }
    >
      {!m.home.needs.length ? (
        <Empty>No importation requirements yet.</Empty>
      ) : (
        <Table list="import-needs" heads={['NUMBER', 'WHOSE FIGURES', 'PERIOD', 'FACTORY', 'MATERIALS', 'STATUS', '']}>
          {m.home.needs.map(n => (
            <tr key={n.id}>
              <Td style={{ ...nowrap, color: C.text }}>
                <Value>
                  {n.need_no} · v{n.version}
                </Value>
              </Td>
              <Td>
                <Word>{labelIn(NEED_LAYERS, n.layer)}</Word>
              </Td>
              <Td style={nowrap}>
                <Value>
                  {n.first_day} – {n.last_day}
                </Value>
              </Td>
              <Td>
                <Value>{n.site_code || ''}</Value>
              </Td>
              <Td>
                <Value>{n.lines.length}</Value>
              </Td>
              <Td>
                <Status of={n.status} />
              </Td>
              <Td>
                <Btn small variant="ghost" onClick={() => m.show(n.id)}>
                  SHOW
                </Btn>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

function Lines({ n }: { n: Need }) {
  return (
    <Table heads={['MATERIAL', 'WHAT IT IS FOR', 'GROSS NEED', 'TO BUY', 'TO IMPORT', 'QUANTITY', 'VALUE', '']}>
      {n.lines.map(l => (
        <tr key={l.id}>
          <Named code={l.item_code} below={l.description} />
          <Td>
            <Word>{labelIn(CATEGORIES, l.category)}</Word>
          </Td>
          <Amount n={l.gross} uom={l.uom} />
          <Amount n={l.net_procurement} uom={l.uom} />
          <Amount n={l.net_import} uom={l.uom} />
          <Amount n={l.qty} uom={l.uom} />
          <Amount n={l.value} uom={l.currency ?? ''} />
          <Td>{needSteps(l).length > 0 && <Calculation steps={needSteps(l)} />}</Td>
        </tr>
      ))}
    </Table>
  )
}

function Acknowledge({ m, n }: { m: Loaded; n: Need }) {
  return (
    <ReasonButton
      busy={m.busy}
      label="ACKNOWLEDGED (NUMBER)"
      run={reference => m.needStep({ id: n.id, action: 'ACKNOWLEDGE', reference })}
    />
  )
}

function DraftSteps({ m, n, change }: { m: Loaded; n: Need; change: () => void }) {
  const send = n.layer === 'SUBMITTED'
  return (
    <>
      <Btn small variant="ghost" onClick={change}>
        CHANGE
      </Btn>
      <Btn
        small
        disabled={m.busy}
        onClick={() => void m.needStep({ id: n.id, action: send ? 'SEND' : 'APPROVE', note: '' })}
      >
        {send ? 'MARK AS SENT' : 'APPROVE'}
      </Btn>
    </>
  )
}

function Steps({ m, n }: { m: Loaded; n: Need }) {
  const step = (action: string) => (note: string) => m.needStep({ id: n.id, action, note })
  const open = (make: (n: Need) => NeedForm) => () => {
    m.show('')
    m.need.open(make(n))
  }
  const { waits, follows } = needState(n)
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14, alignItems: 'center' }}>
      {n.status === 'DRAFT' && <DraftSteps m={m} n={n} change={open(editNeed)} />}
      {follows && (
        <Btn small onClick={open(followNeed)}>
          {n.layer === 'INTERNAL' ? 'MAKE A SUBMISSION' : 'ENTER THE APPROVAL'}
        </Btn>
      )}
      {n.status === 'SENT' && <Acknowledge m={m} n={n} />}
      {waits && <ReasonButton busy={m.busy} label="REFUSED" run={step('REFUSED')} />}
      {['APPROVED', 'REFUSED'].includes(n.status) && (
        <Btn small variant="ghost" onClick={open(nextNeed)}>
          NEW VERSION
        </Btn>
      )}
      {['DRAFT', 'APPROVED'].includes(n.status) && (
        <ReasonButton busy={m.busy} label="WITHDRAW" run={step('WITHDRAW')} />
      )}
    </div>
  )
}

export function NeedWindow({ m, n }: { m: Loaded; n: Need }) {
  return (
    <FormWindow title={`${n.need_no} · v${n.version}`} busy={m.busy} close={() => m.show('')}>
      <Status of={n.status} /> <Word>{labelIn(NEED_LAYERS, n.layer)}</Word>
      <Facts
        facts={[
          ['PERIOD', `${n.first_day} – ${n.last_day}`],
          ['FACTORY', n.site_code],
          ['APPLICATION NUMBER', n.application_no],
          ['SUBMITTED ON', n.submitted_on],
          ['ACKNOWLEDGED', [n.acknowledged_no, n.acknowledged_on].filter(Boolean).join(' · ')],
          ['DOCUMENT NUMBER', n.document_no],
          ['DOCUMENT DATE', n.document_on],
          ['ONLY FOR INVOICE', n.invoice_no],
          ['CONDITIONS', n.conditions],
          ['NOTE', n.note],
          ['PREPARED BY', n.prepared_by],
          ['APPROVED BY', n.approved_by],
          ['REASON', n.reason],
        ]}
      />
      {n.layer === 'APPROVED' && !n.binding && <Hint>The quantities of this paper are no limit.</Hint>}
      <Part title="MATERIAL">
        <Lines n={n} />
      </Part>
      <Part title="PAPERS">
        <PaperList
          papers={n.papers}
          kinds={IDA_PAPERS}
          work={m.papers('IDA_NEED', n.id)}
          label="Paper of this requirement"
          empty="No papers yet."
        />
      </Part>
      <Steps m={m} n={n} />
    </FormWindow>
  )
}

/** The production plan, worked out into its material with the consumption figures that count */
function FromPlan({ m, f }: { m: Loaded; f: NeedForm }) {
  const [busy, setBusy] = useState(false)
  const [without, setWithout] = useState<string[]>([])
  const count = async () => {
    setBusy(true)
    const { data, error } = await plan(m.db, { plan: f.plan, first_day: f.head.first_day, site_code: f.head.site_code })
    setBusy(false)
    if (error) return m.flash(errMsg(error), false)
    const p = recordOf<Plan>(data)
    if (!p) return
    setWithout(p.without)
    m.need.change(x => ({
      ...x,
      lines: p.lines.map(l => {
        const typedLine = x.lines.find(o => o.item_code === l.item_code) ?? { category: 'RAW_MATERIAL' }
        return { ...typedLine, item_code: l.item_code, gross: String(l.gross) }
      }),
      parts: Object.fromEntries(p.lines.map(l => [l.item_code, l.parts])),
    }))
  }
  return (
    <>
      <Rows
        title="PRODUCTION PLAN"
        add="+ ADD PRODUCT"
        rows={f.plan}
        specs={[
          { key: 'item_code', label: 'PRODUCT', kind: 'goods', required: true },
          { key: 'qty', label: 'PLANNED QUANTITY', kind: 'number', required: true },
        ]}
        fresh={() => ({ item_code: '', qty: '' })}
        set={rows =>
          m.need.change(x => ({ ...x, plan: rows.map(r => ({ item_code: r.item_code ?? '', qty: r.qty ?? '' })) }))
        }
      />
      {f.plan.length > 0 && (
        <Btn small disabled={busy} onClick={() => void count()}>
          WORK OUT THE MATERIAL
        </Btn>
      )}
      <Hint>
        The figures accepted by the Industrial Control Authority count first, then your own standard. Losses are in them
        already.
      </Hint>
      {without.length > 0 && (
        <p role="status" style={{ color: C.orange, fontSize: 13 }}>
          {`No consumption figures for: ${without.join(', ')}`}
        </p>
      )}
    </>
  )
}

const TITLES = { INTERNAL: 'REQUIREMENT', SUBMITTED: 'SUBMISSION TO THE AUTHORITY', APPROVED: 'APPROVAL' }

export function NeedFormWindow({ m }: { m: Loaded }) {
  const f = m.need.row
  if (!f) return null
  const first = !f.head.id && !f.head.previous_id
  return (
    <FormWindow title={TITLES[f.layer]} busy={m.busy} close={m.need.close} save={() => m.saveNeed(f)}>
      <Fields
        specs={needFields(m.sites, f.layer, first)}
        values={f.head}
        set={part => m.need.change(x => ({ ...x, head: { ...x.head, ...part } }))}
      />
      {f.layer === 'INTERNAL' && <FromPlan m={m} f={f} />}
      <Rows
        title="MATERIAL"
        add="+ ADD MATERIAL"
        rows={f.lines}
        specs={needLineFields(f.layer)}
        fresh={() => ({ category: 'RAW_MATERIAL' })}
        set={lines => m.need.change(x => ({ ...x, lines }))}
      />
    </FormWindow>
  )
}
