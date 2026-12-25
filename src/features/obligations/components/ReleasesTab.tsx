import { useState } from 'react'
import { Fields } from '@/features/customs/fields'
import { Facts } from '@/features/development/parts'
import { labelIn, Named, PAPER_KINDS, Part, qty } from '@/features/industrial/parts'
import { todayIso } from '@/shared/lib/format'
import { Calculation } from '@/shared/ui/Calculation'
import { Btn, C, Empty, Input, Td } from '@/shared/ui/kit'
import { PaperList } from '@/shared/ui/PaperList'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useObligations'
import { editRelease, newRelease, releaseFields } from '../lib/forms'
import { CHARGES, MODULES, type Release } from '../lib/obligations'
import { money, releaseSteps } from '../lib/steps'
import { FormWindow, Money, Status } from './parts'

const amount = (r: Release) => (r.qty === null ? '' : `${qty(r.qty)} ${r.uom ?? ''}`)

/** Goods and machines that leave a regime and stay in the country */
export function ReleasesTab({ m }: { m: Loaded }) {
  const { moves } = m.releases
  return (
    <Card
      title="RELEASES FOR THE LOCAL MARKET"
      right={
        <Btn small onClick={() => m.release.open(newRelease())}>
          + NEW RELEASE
        </Btn>
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Goods under temporary admission or in a zone, and machines released temporarily, may stay for good: the
          authority approves it, a new declaration for home use is made, its duty and VAT are paid, and only then the
          goods leave the regime. The first declaration stays as it was.
        </Hint>
      </div>
      {!moves.length ? (
        <Empty>No releases for the local market yet.</Empty>
      ) : (
        <Table
          list="local-market-releases"
          heads={['NUMBER', 'GOODS', 'REGIME', 'QUANTITY', 'FIRST DECLARATION', 'NEW DECLARATION', 'STATUS', '']}
        >
          {moves.map(r => (
            <tr key={r.id}>
              <Td style={{ ...nowrap, color: C.text }}>
                <Value>{r.move_no}</Value>
              </Td>
              <Named code={r.machine ?? r.item_code ?? ''} below={r.lot_no} />
              <Td>
                <Word>{labelIn(MODULES, r.module)}</Word>
              </Td>
              <Td style={nowrap}>
                <Value>{amount(r)}</Value>
              </Td>
              <Td style={nowrap}>
                <Value>{r.source_no ?? ''}</Value>
              </Td>
              <Td style={nowrap}>
                <Value>{r.new_no ?? ''}</Value>
              </Td>
              <Td>
                <Status of={r.status} />
              </Td>
              <Td>
                <Btn small variant="ghost" onClick={() => m.show(r.id)}>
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

function Taxes({ r }: { r: Release }) {
  if (!r.taxes.length) return <Empty>The new declaration has no duty or VAT yet.</Empty>
  return (
    <>
      <Table heads={['CHARGE', 'ASSESSED', 'PAID', 'CURRENCY']}>
        {r.taxes.map(t => (
          <tr key={t.tax_type}>
            <Td style={{ color: C.text }}>
              <Word>{labelIn(CHARGES, t.tax_type)}</Word>{' '}
              {t.provisional && (
                <span style={{ color: C.amber }}>
                  <Word>Estimate</Word>
                </span>
              )}
            </Td>
            <Money n={t.amount} />
            <Money n={t.paid} />
            <Td>
              <Value>{r.currency ?? ''}</Value>
            </Td>
          </tr>
        ))}
      </Table>
      <div style={{ marginTop: 8 }}>
        <Calculation steps={releaseSteps(r)} />
      </div>
    </>
  )
}

function Steps({ m, r }: { m: Loaded; r: Release }) {
  const [day, setDay] = useState(todayIso())
  const step = (action: string) => (note: string) => m.releaseStep({ id: r.id, action, note })
  const moving = r.status === 'DRAFT' || r.status === 'APPROVED'
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14, alignItems: 'center' }}>
      {moving && (
        <Btn
          small
          variant="ghost"
          onClick={() => {
            m.show('')
            m.release.open(editRelease(r))
          }}
        >
          CHANGE
        </Btn>
      )}
      {r.status === 'DRAFT' && (
        <Btn small disabled={m.busy} onClick={() => void step('APPROVE')('')}>
          APPROVE
        </Btn>
      )}
      {r.status === 'APPROVED' && (
        <>
          <Input
            type="date"
            aria-label="Day of the release"
            style={{ width: 160 }}
            value={day}
            onChange={e => setDay(e.target.value)}
          />
          <Btn small disabled={m.busy} onClick={() => void m.releaseStep({ id: r.id, action: 'FINISH', day })}>
            RELEASE THE GOODS
          </Btn>
        </>
      )}
      {moving && <ReasonButton busy={m.busy} label="WITHDRAW" run={step('WITHDRAW')} />}
      {r.status === 'DONE' && <ReasonButton busy={m.busy} label="REVERSE" run={step('REVERSE')} />}
    </div>
  )
}

export function ReleaseWindow({ m, r }: { m: Loaded; r: Release }) {
  return (
    <FormWindow title={r.move_no} busy={m.busy} close={() => m.show('')}>
      <Status of={r.status} /> <Word>{labelIn(MODULES, r.module)}</Word>
      <Facts
        facts={[
          ['GOODS', [r.machine ?? r.item_code, r.lot_no].filter(Boolean).join(' · ')],
          ['QUANTITY', amount(r)],
          ['FIRST DECLARATION', r.source_no && `${r.source_no} / ${r.source_line}`],
          ['APPROVAL OF THE AUTHORITY', [r.authority_no, r.authority_on].filter(Boolean).join(' · ')],
          ['NEW DECLARATION', r.new_no && `${r.new_no} / ${r.new_line} · ${r.new_status}`],
          ['DUTY PAID BEFORE THAT COUNTS', r.credit > 0 ? `${money(r.credit)} · ${r.credit_basis}` : null],
          ['RELEASED ON', r.done_on],
          ['PREPARED BY', r.prepared],
          ['APPROVED BY', r.approver],
          ['NOTE', r.note],
          ['REASON', r.reason],
        ]}
      />
      <Part title="DUTY AND VAT OF THE NEW DECLARATION">
        <Taxes r={r} />
      </Part>
      <Part title="PAPERS">
        <PaperList
          papers={r.papers}
          kinds={PAPER_KINDS}
          work={m.papers('REGIME_MOVE', r.id)}
          label="Paper of this release"
          empty="No papers yet."
        />
      </Part>
      <Steps m={m} r={r} />
    </FormWindow>
  )
}

export function ReleaseForm({ m }: { m: Loaded }) {
  const f = m.release.row
  if (!f) return null
  const before = m.releases.moves.find(r => r.id === f.id)
  const machine = m.releases.machines.find(x => x.id === f.goods)
  return (
    <FormWindow
      title="RELEASE FOR THE LOCAL MARKET"
      busy={m.busy}
      close={m.release.close}
      save={() => m.saveRelease(f)}
    >
      <Fields
        specs={releaseFields(m.releases, before)}
        values={f}
        set={part => m.release.change(x => ({ ...x, ...part }))}
      />
      {machine?.credit != null && (
        <Hint>
          {`One month of the charge of this machine is ${money(machine.credit)} ${machine.currency ?? ''}. Enter as credit only what customs accepts.`}
        </Hint>
      )}
    </FormWindow>
  )
}
