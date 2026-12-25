import { useState } from 'react'
import { todayIso } from '@/shared/lib/format'
import { Badge, Btn, C, Empty, Field, Input, Select, Td, TextArea } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Card, grid, Hint, nowrap, num, RecordWindow, Table, Value, Word } from '@/shared/ui/register'
import { useRules, type RulesPage } from '../hooks/useRules'
import {
  bySchemes,
  inForce,
  ruleForm,
  versionName,
  VERSIONS,
  type AgreementRule,
  type Countries,
  type RuleForm,
} from '../lib/rules'
import { qty } from '../lib/origin'
import { GROUPS, Notes } from './parts'

const small = { color: C.faint, fontSize: 12 }

/** BILATERAL: the parties. DIAGONAL: other countries whose materials count as well. */
function WhoCounts({ list }: { list: Countries[] }) {
  return list.map(c => (
    <div key={`${c.cumulation}${c.protocol_version}${c.effective_from}${c.effective_to}`} style={{ marginTop: 4 }}>
      <Word>{c.cumulation === 'BILATERAL' ? 'Bilateral cumulation' : 'Diagonal cumulation'}</Word>
      <Value>
        {' '}
        {c.effective_from} – {c.effective_to || '…'}: {c.codes}
      </Value>{' '}
      {c.protocol_version && <Word>{versionName(c.protocol_version) || ''}</Word>}
    </div>
  ))
}

function Limit({ r }: { r: AgreementRule }) {
  const name = GROUPS[r.group_code]
  return (
    <>
      <Word>{r.measure === 'MIN_PCT' ? 'at least' : 'at most'}</Word> <Value>{qty(r.pct)} %</Value>
      <div style={small}>
        {name ? <Word>{name}</Word> : <Value>{r.group_code}</Value>} ·{' '}
        <Word>{r.basis === 'VALUE' ? 'by value' : 'by weight'}</Word>
      </div>
    </>
  )
}

function Name({ r }: { r: AgreementRule }) {
  const version = versionName(r.protocol_version)
  return (
    <Td style={{ color: C.text }}>
      {version ? <Word>{version}</Word> : '—'}
      <div style={small}>
        <Value>{r.rule_code}</Value>
      </div>
    </Td>
  )
}

function Row({ m, r }: { m: RulesPage; r: AgreementRule }) {
  const now = inForce(r, todayIso())
  return (
    <tr style={{ opacity: now ? 1 : 0.6 }}>
      <Name r={r} />
      <Td style={nowrap}>{r.hs_prefix ? <Value>{r.hs_prefix}</Value> : <Word>All goods</Word>}</Td>
      <Td style={num}>
        <Limit r={r} />
      </Td>
      <Td style={nowrap}>
        <Value>
          {r.effective_from} – {r.effective_to || '…'}
        </Value>
        {!now && (
          <div style={small}>
            <Word>Not in force today</Word>
          </div>
        )}
      </Td>
      <Td>
        <Notes r={r} />
      </Td>
      <Td>
        <Value>{r.source || '—'}</Value>
        {r.provisional && (
          <div>
            <Badge color={C.amber}>Rule not confirmed</Badge>
          </div>
        )}
      </Td>
      <Td style={nowrap}>
        {m.book?.is_admin && (
          <>
            <Btn small variant="ghost" onClick={() => m.form.open(ruleForm(r))}>
              EDIT
            </Btn>{' '}
            <Btn small variant="ghost" onClick={() => m.form.open(ruleForm(r, true))}>
              COPY
            </Btn>
          </>
        )}
      </Td>
    </tr>
  )
}

function RuleWindow({ m }: { m: RulesPage }) {
  const { row: f, change, close } = m.form
  if (!f) return null
  const set = (part: Partial<RuleForm>) => change(x => ({ ...x, ...part }))
  const box = (k: 'effective_from' | 'effective_to' | 'pct' | 'hs_prefix', type: string) => (
    <Input type={type} step="any" value={f[k]} onChange={e => set({ [k]: e.target.value })} />
  )
  const words = (k: 'requirement' | 'excludes' | 'condition' | 'source') => (
    <TextArea rows={2} maxLength={500} value={f[k]} onChange={e => set({ [k]: e.target.value })} />
  )
  return (
    <RecordWindow
      kicker={f.key.scheme_code}
      title={f.copy ? 'NEW RULE' : 'EDIT RULE'}
      busy={m.busy}
      close={close}
      save={() => m.save(f)}
    >
      <div style={grid}>
        <Field label="CODE" required>
          <Input value={f.rule_code} maxLength={30} onChange={e => set({ rule_code: e.target.value.toUpperCase() })} />
        </Field>
        <Field label="VERSION OF THE RULES">
          <Select
            value={f.protocol_version}
            placeholder="One version only"
            onChange={protocol_version => set({ protocol_version })}
            options={VERSIONS}
          />
        </Field>
        <Field label="HS CODE BEGINS WITH">{box('hs_prefix', 'text')}</Field>
        <Field label="LIMIT IN %" required>
          {box('pct', 'number')}
        </Field>
        <Field label="VALID FROM" required>
          {box('effective_from', 'date')}
        </Field>
        <Field label="VALID TO">{box('effective_to', 'date')}</Field>
      </div>
      <Field label="WORK REQUIRED">{words('requirement')}</Field>
      <Field label="NOT IN THE TOLERANCE">{words('excludes')}</Field>
      <Field label="CONDITION">{words('condition')}</Field>
      <Field label="WHERE IT WAS READ" required>
        {words('source')}
      </Field>
      <label style={{ display: 'flex', gap: 8, color: C.sec, fontSize: 13, marginTop: 8 }}>
        <input type="checkbox" checked={!f.provisional} onChange={e => set({ provisional: !e.target.checked })} />
        <span>A person has compared this rule with the law</span>
      </label>
    </RecordWindow>
  )
}

/** Which tolerance an export gets depends on the agreement, the version of its rules, the HS code and the day of the export */
export function AgreementRules({ flash }: { flash: (msg: string, ok?: boolean) => void }) {
  const m = useRules(flash)
  const [only, setOnly] = useState('')
  if (!m.book) return <Waiting why={m.why} again={m.load} />
  const all = bySchemes(m.book)
  return (
    <>
      <NoAnswer why={m.why} again={m.load} />
      <Card title="AGREEMENT RULES">
        <div style={{ padding: 16 }}>
          <Hint>
            The limit that counts depends on the agreement, the version of its rules, the HS code and the day of the
            export. Where two versions hold at the same time, one of them is enough. A portal admin keeps these rules.
          </Hint>
          <div style={{ maxWidth: 360, marginTop: 10 }}>
            <Field label="AGREEMENT">
              <Select
                value={only}
                onChange={setOnly}
                placeholder="All agreements"
                options={all.map(a => ({ value: a.scheme_code, label: `${a.scheme_code} · ${a.name}` }))}
              />
            </Field>
          </div>
        </div>
        {all.length === 0 && <Empty>No rules yet.</Empty>}
      </Card>
      {bySchemes(m.book, only).map(a => (
        <Card key={a.scheme_code} title={`${a.scheme_code} · ${a.name}`}>
          <div style={{ padding: '10px 16px', color: C.sec, fontSize: 13 }}>
            {a.url ? (
              <a href={a.url} target="_blank" rel="noreferrer noopener" style={{ color: C.blue }}>
                {a.law}
              </a>
            ) : (
              <Value>{a.law || '—'}</Value>
            )}{' '}
            {a.confirmed_on ? <Value>· {a.confirmed_on}</Value> : <Badge color={C.amber}>Not confirmed</Badge>}
            <WhoCounts list={a.countries} />
          </div>
          <Table
            list="agreement-rules"
            heads={['VERSION', 'HS CODE', 'LIMIT', 'VALID', 'REQUIREMENTS', 'WHERE IT WAS READ', '']}
          >
            {a.rules.map(r => (
              <Row key={`${r.rule_code}|${r.hs_prefix}|${r.effective_from}`} m={m} r={r} />
            ))}
          </Table>
        </Card>
      ))}
      <RuleWindow m={m} />
    </>
  )
}
