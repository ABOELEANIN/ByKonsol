import { useRef, useState } from 'react'
import { PrintButton } from '@/features/documents/print'
import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import type { Claims } from '../hooks/useClaims'
import {
  claimForm,
  CLAIM_KINDS,
  labelIn,
  lineName,
  money,
  newClaim,
  STATUSES,
  stepLabel,
  stepsFor,
  toReceive,
  undecided,
  type Claim,
  type Home,
} from '../lib/claims'
import { claimFile, claimsFile } from '../lib/files'
import { downloadCsv } from '@/shared/lib/download'
import { Papers } from './Papers'
import { Card, nowrap, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import { ReasonButton } from '@/shared/ui/ReasonButton'

const COLOR: Record<string, string> = {
  APPROVED: C.green,
  PART_APPROVED: C.amber,
  REJECTED: C.red,
  CANCELLED: C.faint,
  CLOSED: C.faint,
  DRAFT: C.sec,
}

function Details({ c, m }: { c: Claim; m: Claims }) {
  return (
    <>
      <Table
        heads={[
          'DECLARATION LINE',
          'VALUE CLAIMED',
          'RATE %',
          'TRADEMARK',
          'ADDED',
          'TAKEN OFF',
          'RULE FOR IT',
          'AMOUNT',
        ]}
      >
        {c.lines.map(l => (
          <tr key={l.declaration_line_id}>
            <Td>
              <Value>{lineName(l)}</Value>
            </Td>
            <Td style={num}>
              <Value>{l.basis === null ? '—' : money(l.basis)}</Value>
            </Td>
            <Td style={num}>
              <Value>{l.rate_pct ?? '—'}</Value>
            </Td>
            <Td>
              <Value>{l.trademark ? `${l.trademark} · ${l.trademark_pct} %` : '—'}</Value>
            </Td>
            <Td style={num}>
              <Value>{l.addition ? money(l.addition) : '—'}</Value>
            </Td>
            <Td style={num}>
              <Value>{l.deduction ? money(l.deduction) : '—'}</Value>
            </Td>
            <Td>
              <Value>{l.adjust_rule || '—'}</Value>
            </Td>
            <Td style={num}>
              <Value>{money(l.amount)}</Value>
            </Td>
          </tr>
        ))}
      </Table>
      {c.events.length > 0 && (
        <Table heads={['DAY', 'STEP', 'AMOUNT', 'REFUSED', 'REFERENCE', 'BY', '']}>
          {c.events.map(e => (
            <tr key={e.id} style={{ opacity: e.reversed || e.action === 'REVERSE' ? 0.6 : 1 }}>
              <Td style={nowrap}>
                <Value>{e.happened_on}</Value>
              </Td>
              <Td>
                <Word>{stepLabel(e.action)}</Word> {e.reversed && <Badge>REVERSED</Badge>}
              </Td>
              <Td style={num}>
                <Value>{e.amount === null ? '' : money(e.amount)}</Value>
              </Td>
              <Td style={num}>
                <Value>{e.rejected === null ? '' : money(e.rejected)}</Value>
              </Td>
              <Td>
                <Typed>{[e.reference, e.note].filter(Boolean).join(' · ')}</Typed>
              </Td>
              <Td>
                <Value>{e.by || ''}</Value>
              </Td>
              <Td>
                {['DECIDE', 'RECEIVE', 'WRITE_OFF', 'RECOGNISE'].includes(e.action) &&
                  !e.reversed &&
                  !['CLOSED', 'CANCELLED'].includes(c.status) && (
                    <ReasonButton busy={m.busy} run={note => m.reverseStep(e.id, c.id, note)} />
                  )}
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </>
  )
}

type Flash = (msg: string, ok?: boolean) => void
/** What the authority needs to know the claim by, above its lines */
function Sheet({ c }: { c: Claim }) {
  const facts: [string, string | null][] = [
    ['CLAIM', c.claim_no],
    ['SUPPORT PROGRAMME', c.programme],
    ['AUTHORITY', c.authority],
    ['NUMBER OF THE AUTHORITY', c.authority_ref],
    ['CLAIMED', `${money(c.claimed)} ${c.currency}`],
    ['RECOGNISED BY FINANCE', c.module === 'EDF' ? `${money(c.recognised)} ${c.currency}` : null],
  ]
  return (
    <p style={{ display: 'flex', gap: 14, flexWrap: 'wrap', color: C.sec, fontSize: 13 }}>
      {facts.map(
        ([name, value]) =>
          value && (
            <span key={name}>
              <Word>{name}</Word> <Value>{value}</Value>
            </span>
          ),
      )}
    </p>
  )
}

function Row({ c, m, flash }: { c: Claim; m: Claims; flash: Flash }) {
  const [open, setOpen] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  return (
    <>
      <tr>
        <Td style={{ color: C.text }}>
          <Value>{c.claim_no}</Value>
          <div style={{ color: C.faint, fontSize: 12 }}>
            <Word>{labelIn(CLAIM_KINDS, c.module)}</Word>
            {c.programme && (
              <>
                {' · '}
                <Value>{c.programme}</Value>
              </>
            )}
          </div>
        </Td>
        <Td>
          <Badge color={COLOR[c.status] || C.blue}>{labelIn(STATUSES, c.status)}</Badge>
        </Td>
        <Td style={num}>
          <Value>
            {money(c.claimed)} {c.currency}
          </Value>
        </Td>
        <Td style={num}>
          <Value>{money(undecided(c))}</Value>
        </Td>
        <Td style={num}>
          <Value>{money(c.approved)}</Value>
        </Td>
        <Td style={num}>
          <Value>{money(c.received)}</Value>
        </Td>
        <Td style={{ ...num, color: toReceive(c) ? C.amber : C.sec }}>
          <Value>{money(toReceive(c))}</Value>
        </Td>
        <Td style={nowrap}>
          <Value>{c.due_on || '—'}</Value>
        </Td>
        <Td>
          <Btn small variant="ghost" onClick={() => setOpen(!open)}>
            {open ? 'CLOSE' : 'OPEN'}
          </Btn>
        </Td>
      </tr>
      {open && (
        <tr>
          <td colSpan={9} style={{ background: C.bg, padding: '10px 14px 14px' }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
              {c.status === 'DRAFT' && (
                <Btn small onClick={() => m.claim.open(claimForm(c))}>
                  EDIT
                </Btn>
              )}
              {stepsFor(c).map(s => (
                <Btn
                  key={s.action}
                  small
                  variant="ghost"
                  color={s.danger ? C.red : C.blue}
                  onClick={() => m.step.open({ claim: c, step: s })}
                >
                  {s.label}
                </Btn>
              ))}
              <Btn small variant="ghost" onClick={() => downloadCsv(`claim-${c.claim_no}`, claimFile(c))}>
                DOWNLOAD
              </Btn>
              <PrintButton area={area} title={labelIn(CLAIM_KINDS, c.module)} flash={flash} />
            </div>
            <div ref={area}>
              <Sheet c={c} />
              <Details c={c} m={m} />
              <Papers c={c} m={m} />
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

export function ClaimsList({ m, home, flash }: { m: Claims; home: Home; flash: Flash }) {
  return (
    <Card
      title="CLAIMS"

      right={
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {home.on.DRW && (
            <Btn small onClick={() => m.claim.open(newClaim('DRW'))}>
              + CLAIM DUTY BACK
            </Btn>
          )}
          {home.on.FNL && (
            <Btn small onClick={() => m.claim.open(newClaim('FNL'))}>
              + CLAIM FOR REFUSED GOODS
            </Btn>
          )}
          {home.on.EDF && (
            <Btn small onClick={() => m.claim.open(newClaim('EDF'))}>
              + CLAIM EXPORT SUPPORT
            </Btn>
          )}
          {home.claims.length > 0 && (
            <Btn small variant="ghost" onClick={() => downloadCsv('claims', claimsFile(home.claims))}>
              DOWNLOAD
            </Btn>
          )}
        </div>
      }
    >
      {!home.on.DRW && !home.on.EDF && (
        <Empty>Switch on Drawback or Export support in Settings to make those claims.</Empty>
      )}
      {home.claims.length === 0 ? (
        <Empty>No claims yet.</Empty>
      ) : (
        <Table
          list="claims"
          ownFile
          heads={['CLAIM', 'STATUS', 'CLAIMED', 'UNDECIDED', 'APPROVED', 'RECEIVED', 'TO RECEIVE', 'NEXT DAY', '']}
        >
          {home.claims.map(c => (
            <Row key={c.id} c={c} m={m} flash={flash} />
          ))}
        </Table>
      )}
    </Card>
  )
}
