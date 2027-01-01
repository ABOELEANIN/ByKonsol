import { useRef } from 'react'
import { PrintButton } from '@/features/documents/print'
import { downloadCsv } from '@/shared/lib/download'
import { Btn, C, Empty, Field, Input, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, nowrap, num, Table, Value, Word } from '@/shared/ui/register'
import { useTadReport } from '../hooks/useTadReport'
import { labelIn, money, STATUSES, toReceive, undecided, type Claim, type Home } from '../lib/claims'
import { claimsFile } from '../lib/files'
import { claimTotals, tadFile, type TadReport } from '../lib/reports'

type Flash = (msg: string, ok?: boolean) => void
const qty = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 3 })

function Numbers({ of }: { of: (string | null)[] }) {
  return of.map((n, i) => (
    <Td key={i} style={num}>
      <Value>{n ?? '—'}</Value>
    </Td>
  ))
}
const Text = ({ children }: { children: string | null }) => (
  <Td style={nowrap}>
    <Value>{children || '—'}</Value>
  </Td>
)
const amount = (n: number | null) => (n === null ? null : money(n))

function TadTables({ r }: { r: TadReport }) {
  return (
    <>
      <p style={{ padding: '0 16px', color: C.sec, fontSize: 13 }}>
        <Word>From</Word> <Value>{r.from}</Value> · <Word>To</Word> <Value>{r.to}</Value>
      </p>
      <Table
        heads={[
          'CURRENCY',
          'SUSPENDED DUTY AND TAXES',
          'COVERED BY GUARANTEES',
          'GUARANTEES THAT ENDED',
          'NOT COVERED',
        ]}
      >
        {r.money.map(m => (
          <tr key={m.currency}>
            <Td>
              <Value>{m.currency}</Value>
              {m.unknown > 0 && (
                <div style={{ color: C.orange, fontSize: 12 }}>{`Lots without a value: ${m.unknown}`}</div>
              )}
            </Td>
            <Numbers of={[money(m.suspended), money(m.covered), money(m.expired), money(m.uncovered)]} />
          </tr>
        ))}
      </Table>
      <Table
        heads={[
          ...[
            'DECLARATION',
            'GOODS',
            'LOT',
            'UNIT',
            'OPENING',
            'RECEIVED',
            'USED',
            'RELEASED',
            'DESTROYED',
            'REMAINING',
          ],
          ...['WAITS FOR THE LETTER', 'CUSTOMS VALUE', 'SUSPENDED DUTY AND TAXES', 'CURRENCY', 'LAST DAY'],
        ]}
      >
        {r.lots.map(l => (
          <tr key={l.item_code + l.lot_no}>
            <Text>{l.declaration_no}</Text>
            <Text>{l.item_code}</Text>
            <Text>{l.lot_no}</Text>
            <Text>{l.uom}</Text>
            <Numbers of={[l.opening, l.received, l.used, l.released, l.destroyed, l.book, l.waits ?? 0].map(qty)} />
            <Numbers of={[amount(l.value), amount(l.suspended)]} />
            <Text>{l.currency}</Text>
            <Text>{l.deadline}</Text>
          </tr>
        ))}
      </Table>
      {r.guarantees.length > 0 && (
        <Table heads={['GUARANTEE', 'GIVEN BY', 'CURRENCY', 'AMOUNT', 'IN USE', 'LAST DAY']}>
          {r.guarantees.map(g => (
            <tr key={g.guarantee_no}>
              <Text>{g.guarantee_no}</Text>
              <Text>{g.issuer}</Text>
              <Text>{g.currency}</Text>
              <Numbers of={[money(g.amount), money(g.used)]} />
              <Text>{g.last_day}</Text>
            </tr>
          ))}
        </Table>
      )}
      <div style={{ padding: '0 16px 14px' }}>
        <Hint>
          Used means used in production or written off for an export. A guarantee for another regime counts only with
          what was used for a temporary admission.
        </Hint>
      </div>
    </>
  )
}

function Tad({ flash }: { flash: Flash }) {
  const area = useRef<HTMLDivElement>(null)
  const { days, set, report, busy, show } = useTadReport(flash)
  const some = report && report.lots.length + report.guarantees.length > 0
  return (
    <Card
      title="TEMPORARY ADMISSION"
      right={
        some && (
          <div style={{ display: 'flex', gap: 6 }}>
            <PrintButton area={area} title="Temporary admission: goods, duty and guarantees" flash={flash} />
            <Btn small variant="ghost" onClick={() => downloadCsv('temporary-admission', tadFile(report))}>
              DOWNLOAD
            </Btn>
          </div>
        )
      }
    >
      <div style={{ ...grid, padding: 16, alignItems: 'end' }}>
        <Field label="FROM">
          <Input type="date" value={days.from} max={days.to} onChange={e => set({ from: e.target.value })} />
        </Field>
        <Field label="TO">
          <Input type="date" value={days.to} min={days.from} onChange={e => set({ to: e.target.value })} />
        </Field>
        <div>
          <Btn disabled={busy || !days.from || !days.to} onClick={() => void show()}>
            SHOW
          </Btn>
        </div>
      </div>
      {report && !some && <Empty>No goods in temporary admission between these days.</Empty>}
      {some && (
        <div ref={area} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <TadTables r={report} />
        </div>
      )}
    </Card>
  )
}

const CLAIM_HEADS = ['CLAIMED', 'UNDECIDED', 'APPROVED', 'REFUSED', 'RECEIVED', 'WRITTEN OFF', 'TO RECEIVE']

function ClaimRow({ c }: { c: Claim }) {
  return (
    <tr>
      <Text>{c.claim_no}</Text>
      <Td>
        <Word>{labelIn(STATUSES, c.status)}</Word>
      </Td>
      <Text>{c.authority_ref}</Text>
      <Text>{c.submitted_on}</Text>
      <Text>{c.currency}</Text>
      <Numbers
        of={[c.claimed, undecided(c), c.approved, c.rejected, c.received, c.written_off, toReceive(c)].map(money)}
      />
    </tr>
  )
}

function ClaimsMoney({ claims, flash }: { claims: Claim[]; flash: Flash }) {
  const area = useRef<HTMLDivElement>(null)
  return (
    <Card
      title="MONEY OF THE CLAIMS"
      right={
        claims.length > 0 && (
          <div style={{ display: 'flex', gap: 6 }}>
            <PrintButton area={area} title="Money of the claims" flash={flash} />
            <Btn small variant="ghost" onClick={() => downloadCsv('claims', claimsFile(claims))}>
              DOWNLOAD
            </Btn>
          </div>
        )
      }
    >
      {claims.length === 0 ? (
        <Empty>No claims yet.</Empty>
      ) : (
        <div ref={area} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Table heads={['KIND', 'CURRENCY', 'NOT SENT YET', ...CLAIM_HEADS]}>
            {claimTotals(claims).map(t => (
              <tr key={t.kind + t.currency}>
                <Td>
                  <Word>{t.kind}</Word>
                </Td>
                <Text>{t.currency}</Text>
                <Numbers
                  of={[
                    ...[t.notSent, t.claimed, t.undecided, t.approved, t.refused, t.received, t.writtenOff],
                    t.toReceive,
                  ].map(money)}
                />
              </tr>
            ))}
          </Table>
          <Table heads={['CLAIM', 'STATUS', 'NUMBER OF THE AUTHORITY', 'SENT', 'CURRENCY', ...CLAIM_HEADS]}>
            {claims.map(c => (
              <ClaimRow key={c.id} c={c} />
            ))}
          </Table>
          <div style={{ padding: '0 16px 14px' }}>
            <Hint>The totals leave cancelled claims out.</Hint>
          </div>
        </div>
      )}
    </Card>
  )
}

/** What a bank, an auditor or the authority asks for, on paper or as a file */
export function Reports({ home, flash }: { home: Home; flash: Flash }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Tad flash={flash} />
      <ClaimsMoney claims={home.claims} flash={flash} />
    </div>
  )
}
