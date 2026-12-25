import { PaperList } from '@/shared/ui/PaperList'
import { todayIso } from '@/shared/lib/format'
import { Btn, C, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Calculation } from '@/shared/ui/Calculation'
import { grid, Hint, num, Table, Value, Word } from '@/shared/ui/register'
import type { Ica } from '../hooks/useIca'
import { editFigures, labelIn, LAYERS, lineSteps, LOSS_BASES, METHODS, nextLayer, nextVersion } from '../lib/ica'
import { PAPER_KINDS, qty, type Figures } from '../lib/ica'
import { StatusBadge } from './Figures'
import { FormWindow, Named, Part } from './parts'

type Props = { m: Ica; f: Figures }

/** One fact with its name above it; left out when there is none */
const Fact = ({ name, value }: { name: string; value: string | null }) =>
  value ? (
    <div>
      <div style={{ color: C.faint, fontSize: 11 }}>
        <Word>{name}</Word>
      </div>
      <div style={{ color: C.text, fontSize: 13 }}>
        <Value>{value}</Value>
      </div>
    </div>
  ) : null

function Facts({ f }: { f: Figures }) {
  return (
    <div style={{ ...grid, marginTop: 10 }}>
      <Fact name="FACTORY" value={f.site_code} />
      <Fact name="VALID FROM" value={f.valid_from} />
      <Fact name="VALID TO" value={f.valid_to} />
      <Fact name="APPLICATION NUMBER" value={f.application_no} />
      <Fact name="SUBMITTED ON" value={f.submitted_on} />
      <Fact name="DOCUMENT NUMBER" value={f.document_no} />
      <Fact name="DOCUMENT DATE" value={f.document_on} />
      <Fact name="TECHNICAL STUDY" value={f.study_ref} />
      <Fact name="CONDITIONS" value={f.conditions} />
      <Fact name="TECHNICAL JUSTIFICATION" value={f.justification} />
      <Fact name="PREPARED BY" value={f.prepared_by} />
      <Fact name="APPROVED BY" value={f.approved_by} />
      <Fact name="CHECKED BY" value={f.verified_by} />
      <Fact name="HOW IT WAS CHECKED" value={f.verified_how} />
      <Fact name="REASON" value={f.reason} />
    </div>
  )
}

function Lines({ f }: { f: Figures }) {
  return (
    <Table heads={['MATERIAL', 'COUNTED', 'THE LOSS IS', 'NET', 'GROSS', 'LOSSES', '']}>
      {f.lines.map(l => (
        <tr key={l.line_no}>
          <Named code={l.item_code} below={l.description} />
          <Td>
            <Word>{labelIn(METHODS, l.method)}</Word> {l.batch_qty && <Value>({qty(l.batch_qty)})</Value>}
          </Td>
          <Td>
            <Word>{labelIn(LOSS_BASES, l.loss_basis)}</Word>
          </Td>
          <Td style={num}>
            <Value>
              {qty(l.net_qty)} {l.uom}
            </Value>
          </Td>
          <Td style={num}>
            <Value>
              {qty(l.gross_qty)} {l.uom}
            </Value>
          </Td>
          <Td>
            {l.losses.map(x => (
              <div key={x.code}>
                <Value>
                  {x.code} {qty(x.pct)} %
                </Value>
              </div>
            ))}
          </Td>
          <Td>
            <Calculation steps={lineSteps(l, f)} />
          </Td>
        </tr>
      ))}
    </Table>
  )
}

/** What can be done with a draft: change it, and approve or send it, or check it against the document */
function DraftSteps({ m, f }: Props) {
  const step = (action: string, note?: string) => m.figuresStep(f.id, action, note)
  return (
    <>
      <Btn
        small
        variant="ghost"
        onClick={() => {
          m.showFigures(null)
          m.edit.open(editFigures(f))
        }}
      >
        CHANGE
      </Btn>
      {f.layer === 'STANDARD' && (
        <Btn small disabled={m.busy} onClick={() => void step('APPROVE')}>
          APPROVE
        </Btn>
      )}
      {f.layer === 'SUBMITTED' && (
        <Btn small disabled={m.busy} onClick={() => void step('SEND')}>
          MARK AS SENT
        </Btn>
      )}
      {f.layer === 'ACCEPTED' && (
        <ReasonButton busy={m.busy} label="CHECKED AGAINST THE DOCUMENT" run={note => step('VERIFY', note)} />
      )}
    </>
  )
}

function Steps({ m, f }: Props) {
  const copy = (make: typeof nextVersion) => () => {
    m.showFigures(null)
    m.edit.open(make(f, todayIso()))
  }
  const sent = f.layer === 'SUBMITTED' && f.status === 'SENT'
  const passes = sent || (f.layer === 'STANDARD' && f.status === 'APPROVED')
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14, alignItems: 'center' }}>
      {f.status === 'DRAFT' && <DraftSteps m={m} f={f} />}
      {passes && (
        <Btn small onClick={copy(nextLayer)}>
          {f.layer === 'STANDARD' ? 'MAKE A SUBMISSION' : 'ENTER THE ANSWER'}
        </Btn>
      )}
      {sent && <ReasonButton busy={m.busy} label="REFUSED" run={note => m.figuresStep(f.id, 'REFUSED', note)} />}
      {!['DRAFT', 'WITHDRAWN'].includes(f.status) && (
        <Btn small variant="ghost" onClick={copy(nextVersion)}>
          NEW VERSION
        </Btn>
      )}
      {['DRAFT', 'APPROVED', 'SENT'].includes(f.status) && (
        <ReasonButton busy={m.busy} label="WITHDRAW" run={note => m.figuresStep(f.id, 'WITHDRAW', note)} />
      )}
    </div>
  )
}

export function FiguresWindow({ m, f }: Props) {
  return (
    <FormWindow title={`${f.norm_no} · v${f.version}`} busy={m.busy} close={() => m.showFigures(null)}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', color: C.text }}>
        <StatusBadge f={f} />
        <Word>{labelIn(LAYERS, f.layer)}</Word>
        <Value>{f.item_code}</Value>
      </div>
      <Facts f={f} />
      <Part title="MATERIAL">
        <Hint>{`Quantities for ${qty(f.basis_qty)} units of the product.`}</Hint>
        <Lines f={f} />
      </Part>
      <Part title="PAPERS">
        <PaperList
          papers={f.papers}
          kinds={PAPER_KINDS}
          work={m.papersOf(f)}
          label="Paper of these figures"
          empty="No papers yet."
        />
      </Part>
      <Steps m={m} f={f} />
    </FormWindow>
  )
}
