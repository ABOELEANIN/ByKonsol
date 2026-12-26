import { Field, Input, inputStyle, Select, TextArea } from '@/shared/ui/kit'
import { grid } from '@/shared/ui/register'
import type { Claims } from '../hooks/useClaims'
import { EVIDENCE, MODULES, STATED, type Source } from '../lib/claims'
import { FormWindow } from './parts'

type Key = Exclude<keyof Source, 'versions' | 'checks'> | 'why'

/** A legal source: what it is, for whom and how it counts, and who confirmed and signed it */
export function SourceWindow({ m }: { m: Claims }) {
  const { row: s, change, close } = m.source
  if (!s) return null
  const set = (part: Partial<Source> & { why?: string }) => change(x => ({ ...x, ...part }))
  const box = (key: Key, max: number, type?: string) => (
    <Input
      type={type}
      value={s[key] || ''}
      maxLength={type ? undefined : max}
      onChange={e => set({ [key]: e.target.value })}
    />
  )
  const text = (key: Key, rows: number) => (
    <TextArea
      style={inputStyle}
      value={s[key] || ''}
      maxLength={2000}
      rows={rows}
      onChange={e => set({ [key]: e.target.value })}
    />
  )
  return (
    <FormWindow
      title={s.id ? 'EDIT SOURCE' : 'NEW SOURCE'}
      busy={m.busy}
      close={close}
      save={() => {
        const { versions: _v, checks: _c, status: _s, ...row } = s
        m.saveSource({ ...row, verified: !!s.verified_on })
      }}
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
        <Field label="OFFICIAL TITLE">{box('official_title', 500)}</Field>
        <Field label="DOCUMENT">{box('source_document', 500)}</Field>
        <Field label="LINK">{box('url', 500)}</Field>
        <Field label="WHERE FROM">
          <Select value={s.evidence || ''} onChange={evidence => set({ evidence })} options={EVIDENCE} />
        </Field>
        <Field label="PUBLISHED">{box('published_on', 0, 'date')}</Field>
        <Field label="VALID FROM">{box('effective_from', 0, 'date')}</Field>
        <Field label="VALID TO">{box('effective_to', 0, 'date')}</Field>
        <Field label="CHECK AGAIN ON">{box('review_on', 0, 'date')}</Field>
      </div>
      <Field label="WHAT IT SAYS" required>
        {text('says', 4)}
      </Field>
      <div style={grid}>
        <Field label="KIND OF ORGANIZATION">{box('organization_type', 200)}</Field>
        <Field label="CUSTOMS REGIME">{box('regime', 200)}</Field>
        <Field label="GOODS">{box('product_category', 200)}</Field>
        <Field label="COUNTS ON">{box('basis', 500)}</Field>
        <Field label="FORMULA">{box('formula', 500)}</Field>
        <Field label="RATE">{box('rate', 200)}</Field>
        <Field label="HOW DAYS COUNT">{box('date_convention', 500)}</Field>
        <Field label="STATUS">
          <Select value={s.stated || ''} onChange={stated => set({ stated })} options={STATED} />
        </Field>
      </div>
      <Field label="EXCEPTIONS">{text('exceptions', 2)}</Field>
      <Field label="NOTE">{box('note', 2000)}</Field>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
        <input
          type="checkbox"
          checked={!!s.verified_on}
          onChange={e => set({ verified_on: e.target.checked ? 'now' : null })}
        />
        <span>I have read the law itself and it says this</span>
      </label>
      <div style={grid}>
        <Field label="SIGNED BY">{box('approved_name', 200)}</Field>
        <Field label="PROFESSION">{box('approved_as', 200)}</Field>
        <Field label="SIGNED ON">{box('approved_on', 0, 'date')}</Field>
        <Field label="PAPER WITH THE SIGNATURE">{box('approval_ref', 300)}</Field>
      </div>
      {s.id && <Field label="WHY IT CHANGES">{box('why', 1000)}</Field>}
    </FormWindow>
  )
}
