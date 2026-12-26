import { useRef, useState } from 'react'
import { PrintButton } from '@/features/documents/print'
import { downloadCsv } from '@/shared/lib/download'
import { Badge, Btn, C, Empty, Select, Td } from '@/shared/ui/kit'
import type { Claims } from '../hooks/useClaims'
import { EVIDENCE, labelIn, MODULES, STATUS, type Home, type Source } from '../lib/claims'
import { changed, sourcesFile, sourcesToShow } from '../lib/files'
import { Card, Hint, Table, Value, Word } from '@/shared/ui/register'
import { MissingEvidence } from './MissingEvidence'
import { newReading, Readings, ReadingWindow } from './Readings'
import { SourceWindow } from './SourceWindow'

const SHOWN = [{ value: '', label: 'All sources' }, { value: 'OPEN', label: 'Not confirmed' }, ...MODULES]

/** Where each customs rule comes from. A rule nobody confirmed says so. */
export function Sources({ m, home, flash }: { m: Claims; home: Home; flash: (msg: string, ok?: boolean) => void }) {
  const [shown, setShown] = useState('')
  const area = useRef<HTMLDivElement>(null)
  const list = sourcesToShow(home.sources, shown)
  return (
    <>
      <Card
        title="LEGAL SOURCES"
        right={
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <Select value={shown} onChange={setShown} options={SHOWN} />
            {list.length > 0 && (
              <>
                <PrintButton area={area} title="Legal sources to confirm" flash={flash} />
                <Btn small variant="ghost" onClick={() => downloadCsv('legal-sources', sourcesFile(list))}>
                  DOWNLOAD
                </Btn>
              </>
            )}
            {home.is_admin && (
              <Btn small onClick={() => m.source.open({ module: 'CST', jurisdiction: 'EG', evidence: 'NONE' })}>
                + NEW SOURCE
              </Btn>
            )}
          </div>
        }
      >
        <div style={{ padding: '10px 14px' }}>
          <Hint>
            Texts of laws are kept in the language in which they were read. A source counts as confirmed only after a
            person has compared it with the law.
          </Hint>
        </div>
        <div ref={area}>
          <List m={m} list={list} admin={home.is_admin} />
        </div>
      </Card>
      <MissingEvidence m={m} home={home} />
      <SourceWindow m={m} />
      <ReadingWindow m={m} />
    </>
  )
}

const GOOD = ['VERIFIED', 'APPROVED']

/** How far the evidence goes, who signed, and what the source said before */
function Status({ s }: { s: Source }) {
  const status = s.status ?? 'UNVERIFIED'
  const versions = s.versions ?? []
  return (
    <div style={{ display: 'grid', gap: 4, fontSize: 12 }}>
      <div>
        <Badge color={GOOD.includes(status) ? C.green : C.amber}>{STATUS[status]}</Badge>
      </div>
      {s.verified_on && <Value>{s.verified_on}</Value>}
      {s.approved_name && <Value>{`${s.approved_name}, ${s.approved_as} · ${s.approval_ref}`}</Value>}
      <Readings list={s.checks ?? []} />
      {versions.length > 0 && (
        <details>
          <summary>
            <Word>Earlier versions</Word> <Value>{versions.length}</Value>
          </summary>
          {versions.map(v => (
            <div key={v.id} style={{ color: C.faint }}>
              <Value>{[v.day, v.why, changed(v.was)].filter(Boolean).join(' · ')}</Value>
            </div>
          ))}
        </details>
      )}
    </div>
  )
}

/** For whom and how the rule counts */
function Counts({ s }: { s: Source }) {
  const parts = [s.organization_type, s.regime, s.product_category, s.basis, s.formula, s.rate]
  const said = [...parts, s.exceptions, s.date_convention].filter(Boolean)
  if (!said.length) return null
  return (
    <div style={{ color: C.sec, fontSize: 12 }}>
      <Value>{said.join(' · ')}</Value>
    </div>
  )
}

function List({ m, list, admin }: { m: Claims; list: Source[]; admin: boolean }) {
  if (list.length === 0) return <Empty>No legal sources yet.</Empty>
  return (
    <Table list="legal-sources" ownFile heads={['FOR', 'LAW AND ARTICLE', 'WHAT IT SAYS', 'WHERE FROM', 'STATUS', '']}>
      {list.map(s => (
        <tr key={s.id}>
          <Td>
            <Word>{labelIn(MODULES, s.module)}</Word>
          </Td>
          <Td style={{ color: C.text }}>
            <Value>{s.regulation + (s.article ? ` · ${s.article}` : '')}</Value>
            <div style={{ color: C.faint, fontSize: 12 }}>
              <Value>
                {s.authority} · {s.jurisdiction}
              </Value>
            </div>
          </Td>
          <Td>
            <Value>{s.says}</Value>
            <Counts s={s} />
            {s.note && (
              <div style={{ color: C.faint, fontSize: 12 }}>
                <Value>{s.note}</Value>
              </div>
            )}
          </Td>
          <Td>
            {s.url ? (
              <a href={s.url} target="_blank" rel="noreferrer noopener" style={{ color: C.blue }}>
                {labelIn(EVIDENCE, s.evidence)}
              </a>
            ) : (
              <Word>{labelIn(EVIDENCE, s.evidence)}</Word>
            )}
          </Td>
          <Td>
            <Status s={s} />
          </Td>
          <Td>
            {admin && (
              <div style={{ display: 'grid', gap: 6 }}>
                <Btn small variant="ghost" onClick={() => m.source.open(s)}>
                  EDIT
                </Btn>
                <Btn small variant="ghost" onClick={() => m.reading.open(newReading(s))}>
                  READ AGAIN
                </Btn>
              </div>
            )}
          </Td>
        </tr>
      ))}
    </Table>
  )
}
