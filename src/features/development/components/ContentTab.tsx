import { Fields } from '@/features/customs/fields'
import { labelIn, Named, Part, qty } from '@/features/industrial/parts'
import { Calculation } from '@/shared/ui/Calculation'
import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { PaperList } from '@/shared/ui/PaperList'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, num, nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useIda'
import { contentFields, contentLineFields, editContent, followContent, FOLLOWERS } from '../lib/forms'
import { newContent, newContentLine, nextContent, type ContentForm } from '../lib/forms'
import { CONTENT_KINDS, CONTENT_LAYERS, CONTENT_METHODS, MEASURES, PURPOSES } from '../lib/ida'
import type { Content, ContentLayer } from '../lib/ida'
import { contentSteps } from '../lib/steps'
import { IDA_PAPERS } from './Licences'
import { Amount, Facts, FormWindow, Rows, Status } from './parts'

const pct = (n: number | null) => (n === null ? '—' : `${qty(n)} %`)

export function ContentTab({ m }: { m: Loaded }) {
  return (
    <Card
      title="LOCAL CONTENT"
      right={
        <Btn small onClick={() => m.content.open(newContent('CALCULATION'))}>
          + NEW CALCULATION
        </Btn>
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Local content, Egyptian industrial component, local manufacturing and local value added are four different
          percentages. Your calculation, your declaration, the assessment of the authority and a certificate stay apart.
        </Hint>
      </div>
      {!m.home.contents.length ? (
        <Empty>No local content yet.</Empty>
      ) : (
        <Table
          list="local-content"
          heads={['PRODUCT', 'NUMBER', 'WHOSE FIGURES', 'PERCENTAGE', 'WORKED OUT', 'ON THE PAPER', 'STATUS', '']}
        >
          {m.home.contents.map(c => (
            <tr key={c.id}>
              <Named code={c.item_code} below={c.description} />
              <Td style={nowrap}>
                <Value>
                  {c.content_no} · v{c.version}
                </Value>
              </Td>
              <Td>
                <Word>{labelIn(CONTENT_LAYERS, c.layer)}</Word>
              </Td>
              <Td>
                <Word>{labelIn(MEASURES, c.measure)}</Word>
              </Td>
              <Td style={num}>
                <Value>{pct(c.pct)}</Value>
              </Td>
              <Td style={num}>
                <Value>{pct(c.stated_pct)}</Value>
              </Td>
              <Td>
                <Status of={c.status} />
              </Td>
              <Td>
                <Btn small variant="ghost" onClick={() => m.show(c.id)}>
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

/** Bought from a supplier in Egypt but made abroad, or made nobody knows where: never local */
const foreign = (l: Content['lines'][number]) => l.kind === 'COMPONENT' && l.supplier_local && l.made_in !== 'EG'

function Lines({ c }: { c: Content }) {
  return (
    <Table heads={['WHAT', 'KIND', 'MADE IN', 'SUPPLIER', 'VALUE', 'EGYPTIAN SHARE', 'LOCAL VALUE', 'PROOF']}>
      {c.lines.map(l => (
        <tr key={l.line_no} style={{ opacity: l.in_basis ? 1 : 0.6 }}>
          <Named code={l.name} below={l.item_code} />
          <Td>
            <Word>{labelIn(CONTENT_KINDS, l.kind)}</Word>
          </Td>
          <Td>
            <Value>{l.made_in || '—'}</Value>
          </Td>
          <Td>
            <Value>{l.supplier || ''}</Value>
            {foreign(l) && (
              <div>
                <Badge color={C.amber}>Bought here, not made here</Badge>
              </div>
            )}
          </Td>
          <Amount n={l.value} uom={c.currency} />
          <Td style={num}>
            <Value>{pct(l.local_pct)}</Value>
          </Td>
          <Amount n={l.local_value} uom={c.currency} />
          <Td>
            <Typed>{l.in_basis ? l.evidence || '' : l.left_out_why}</Typed>
          </Td>
        </tr>
      ))}
    </Table>
  )
}

const FOLLOW: Partial<Record<ContentLayer, string>> = {
  DECLARATION: 'MAKE A DECLARATION',
  ASSESSMENT: 'ENTER THE ASSESSMENT',
  CERTIFICATE: 'ENTER THE CERTIFICATE',
}

function Steps({ m, c }: { m: Loaded; c: Content }) {
  const step = (action: string) => (note: string) => m.contentStep({ id: c.id, action, note })
  const open = (f: ContentForm) => () => {
    m.show('')
    m.content.open(f)
  }
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14, alignItems: 'center' }}>
      {c.status === 'DRAFT' && (
        <>
          <Btn small variant="ghost" onClick={open(editContent(c))}>
            CHANGE
          </Btn>
          <Btn small disabled={m.busy} onClick={() => void step('APPROVE')('')}>
            APPROVE
          </Btn>
        </>
      )}
      {c.status === 'APPROVED' && (
        <>
          {FOLLOWERS[c.layer].map(layer => (
            <Btn key={layer} small onClick={open(followContent(c, layer))}>
              {FOLLOW[layer]}
            </Btn>
          ))}
          <Btn small variant="ghost" onClick={open(nextContent(c))}>
            NEW VERSION
          </Btn>
        </>
      )}
      {['DRAFT', 'APPROVED'].includes(c.status) && (
        <ReasonButton busy={m.busy} label="WITHDRAW" run={step('WITHDRAW')} />
      )}
    </div>
  )
}

export function ContentWindow({ m, c }: { m: Loaded; c: Content }) {
  return (
    <FormWindow title={`${c.content_no} · v${c.version} · ${c.item_code}`} busy={m.busy} close={() => m.show('')}>
      <Status of={c.status} /> <Word>{labelIn(CONTENT_LAYERS, c.layer)}</Word>
      <p style={{ color: C.text, fontSize: 15 }}>
        <Word>{labelIn(MEASURES, c.measure)}</Word> <Value>{pct(c.pct)}</Value>
      </p>
      <Calculation steps={contentSteps(c)} />
      <Facts
        facts={[
          ['PERCENTAGE ON THE PAPER', c.stated_pct === null ? null : pct(c.stated_pct)],
          ['REGISTERED PRODUCT', c.product_no],
          ['FACTORY', c.site_code],
          ['BILL OF MATERIAL', c.recipe],
          ['FIGURES OF THE INDUSTRIAL CONTROL AUTHORITY', c.norm],
          ['RULE IT FOLLOWS', c.rule],
          ['DOCUMENT NUMBER', c.document_no],
          ['DOCUMENT DATE', c.document_on],
          ['VALID FROM', c.valid_from],
          ['VALID TO', c.valid_to],
          ['NOTE', c.note],
          ['PREPARED BY', c.prepared_by],
          ['APPROVED BY', c.approved_by],
          ['REASON', c.reason],
        ]}
      />
      <p style={{ color: C.sec, fontSize: 13 }}>
        <Word>{labelIn(PURPOSES, c.purpose)}</Word> · <Word>{labelIn(CONTENT_METHODS, c.method)}</Word>
      </p>
      <Part title="COMPONENTS, SERVICES AND MANUFACTURING">
        <Lines c={c} />
      </Part>
      <Part title="PAPERS">
        <PaperList
          papers={c.papers}
          kinds={IDA_PAPERS}
          work={m.papers('IDA_CONTENT', c.id)}
          label="Paper of this local content"
          empty="No papers yet."
        />
      </Part>
      <Steps m={m} c={c} />
    </FormWindow>
  )
}

const TITLES: Record<ContentLayer, string> = {
  CALCULATION: 'OWN CALCULATION',
  DECLARATION: 'DECLARATION OF THE ORGANIZATION',
  ASSESSMENT: 'ASSESSMENT OF THE AUTHORITY',
  CERTIFICATE: 'CERTIFICATE',
}

export function ContentFormWindow({ m }: { m: Loaded }) {
  const f = m.content.row
  if (!f) return null
  const first = !f.head.id && !f.head.previous_id
  return (
    <FormWindow title={TITLES[f.layer]} busy={m.busy} close={m.content.close} save={() => m.saveContent(f)}>
      <Fields
        specs={contentFields(m.sites, f.layer, first)}
        values={f.head}
        set={part => m.content.change(x => ({ ...x, head: { ...x.head, ...part } }))}
      />
      {!!f.head.item_code && (
        <Btn small variant="ghost" disabled={m.busy} onClick={() => void m.proposeContent(f.head.item_code)}>
          PROPOSE THE LINES FROM THE LOTS IN STOCK
        </Btn>
      )}
      <Rows
        title="COMPONENTS, SERVICES AND MANUFACTURING"
        add="+ ADD LINE"
        rows={f.lines}
        specs={contentLineFields}
        fresh={newContentLine}
        set={lines => m.content.change(x => ({ ...x, lines }))}
      />
      <Hint>Only what was made in Egypt and is proven counts. Goods made abroad stay foreign, whoever sold them.</Hint>
    </FormWindow>
  )
}
