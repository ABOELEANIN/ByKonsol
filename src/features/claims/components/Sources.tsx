import { useRef, useState } from 'react'
import { PrintButton } from '@/features/documents/print'
import { downloadCsv } from '@/shared/lib/download'
import { Badge, Btn, C, Empty, Field, Input, inputStyle, Select, Td, TextArea } from '@/shared/ui/kit'
import type { Claims } from '../hooks/useClaims'
import { EVIDENCE, labelIn, MODULES, type Home, type Source } from '../lib/claims'
import { sourcesFile, sourcesToShow } from '../lib/files'
import { Card, grid, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import { FormWindow } from './parts'

const SHOWN = [{ value: '', label: 'All sources' }, { value: 'OPEN', label: 'Not confirmed' }, ...MODULES]

/** Where each customs rule comes from. A rule nobody confirmed says so. */
export function Sources({ m, home, flash }: { m: Claims; home: Home; flash: (msg: string, ok?: boolean) => void }) {
  const [shown, setShown] = useState('')
  const area = useRef<HTMLDivElement>(null)
  const list = sourcesToShow(home.sources, shown)
  return (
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
  )
}

function List({ m, list, admin }: { m: Claims; list: Source[]; admin: boolean }) {
  if (list.length === 0) return <Empty>No legal sources yet.</Empty>
  return (
    <Table
      list="legal-sources"
      ownFile
      heads={['FOR', 'LAW AND ARTICLE', 'WHAT IT SAYS', 'WHERE FROM', 'CONFIRMED', '']}
    >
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
          <Td style={nowrap}>
            {s.verified_on ? <Value>{s.verified_on}</Value> : <Badge color={C.amber}>Not confirmed</Badge>}
          </Td>
          <Td>
            {admin && (
              <Btn small variant="ghost" onClick={() => m.source.open(s)}>
                EDIT
              </Btn>
            )}
          </Td>
        </tr>
      ))}
    </Table>
  )
}

export function SourceWindow({ m }: { m: Claims }) {
  const { row: s, change, close } = m.source
  if (!s) return null
  const set = (part: Partial<Source>) => change(x => ({ ...x, ...part }))
  const box = (key: keyof Source, max: number, type?: string) => (
    <Input
      type={type}
      value={s[key] || ''}
      maxLength={type ? undefined : max}
      onChange={e => set({ [key]: e.target.value })}
    />
  )
  return (
    <FormWindow
      title={s.id ? 'EDIT SOURCE' : 'NEW SOURCE'}
      busy={m.busy}
      close={close}
      save={() => m.saveSource({ ...s, verified: !!s.verified_on })}
    >
      <div style={grid}>
        <Field label="FOR">
          <Select value={s.module || ''} onChange={module => set({ module })} options={MODULES} />
        </Field>
        <Field label="COUNTRY CODE" required>
          {box('jurisdiction', 2)}
        </Field>
        <Field label="AUTHORITY" required>
          {box('authority', 200)}
        </Field>
        <Field label="LAW" required>
          {box('regulation', 300)}
        </Field>
        <Field label="ARTICLE">{box('article', 100)}</Field>
        <Field label="LINK">{box('url', 500)}</Field>
        <Field label="WHERE FROM">
          <Select value={s.evidence || ''} onChange={evidence => set({ evidence })} options={EVIDENCE} />
        </Field>
        <Field label="VALID FROM">{box('effective_from', 0, 'date')}</Field>
        <Field label="VALID TO">{box('effective_to', 0, 'date')}</Field>
        <Field label="CHECK AGAIN ON">{box('review_on', 0, 'date')}</Field>
      </div>
      <Field label="WHAT IT SAYS" required>
        <TextArea
          style={inputStyle}
          value={s.says || ''}
          maxLength={2000}
          rows={4}
          onChange={e => set({ says: e.target.value })}
        />
      </Field>
      <Field label="NOTE">{box('note', 2000)}</Field>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: C.sec, fontSize: 13 }}>
        <input
          type="checkbox"
          checked={!!s.verified_on}
          onChange={e => set({ verified_on: e.target.checked ? 'now' : null })}
        />
        <span>I have read the law itself and it says this</span>
      </label>
    </FormWindow>
  )
}
