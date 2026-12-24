'use client'
import { Btn, C, PageHeader, Panel, exo, mono, useToast } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { STATUSES } from '../lib/translations'
import { TextsTable, ctl } from './translations/TextsTable'
import { useTranslations, type Translations } from './translations/useTranslations'

function Chip({ label, n, active, onClick }: { label: string; n: number; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        background: active ? C.blue + '22' : 'transparent',
        border: `1px solid ${active ? C.blue : C.border}`,
        borderRadius: 6,
        padding: '6px 10px',
        color: active ? C.text : C.muted,
        fontFamily: mono,
        fontSize: 12,
        cursor: 'pointer',
      }}
    >
      {label} <b style={{ color: C.text }}>{n ?? '—'}</b>
    </button>
  )
}

function Filters({ m }: { m: Translations }) {
  return (
    <div
      style={{
        padding: 12,
        borderBottom: `1px solid ${C.border}`,
        display: 'flex',
        gap: 10,
        alignItems: 'center',
        flexWrap: 'wrap',
      }}
    >
      <input
        aria-label="Search translations"
        placeholder="Search in any language…"
        value={m.q}
        onChange={e => m.setQ(e.target.value)}
        style={{ ...ctl, minWidth: 260 }}
      />
      <select aria-label="Type" value={m.kind} onChange={e => m.choose({ kind: e.target.value })} style={ctl}>
        <option value="">All types</option>
        <option value="name">Names from the database</option>
        <option value="ui">Screen texts translated by AI</option>
        <option value="dict">Built-in screen texts</option>
      </select>
      <select aria-label="Status" value={m.status} onChange={e => m.choose({ status: e.target.value })} style={ctl}>
        <option value="">Any status</option>
        {STATUSES.map(s => (
          <option key={s.key} value={s.key}>
            {s.label}
          </option>
        ))}
      </select>
      <span style={{ flex: 1 }} />
      <span
        style={{ fontFamily: mono, fontSize: 12, color: C.muted }}
      >{`${m.total} TEXTS · PAGE ${m.page + 1} OF ${m.pages}`}</span>
      <Btn variant="ghost" color={C.muted} disabled={m.page === 0} onClick={() => m.setPage(m.page - 1)}>
        PREVIOUS
      </Btn>
      <Btn variant="ghost" color={C.muted} disabled={m.page + 1 >= m.pages} onClick={() => m.setPage(m.page + 1)}>
        NEXT
      </Btn>
    </div>
  )
}

export default function TranslationsClient() {
  const { flash, node } = useToast()
  const m = useTranslations(flash)
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {node}
      <PageHeader
        kicker="PLATFORM"
        title="TRANSLATION SETTINGS"
        sub="EVERY TRANSLATION IN THE APP. CHECK, CORRECT AND MARK AS REVIEWED"
      />

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <Chip
          label="ALL"
          n={m.all.length}
          active={!m.status && !m.kind}
          onClick={() => m.choose({ status: '', kind: '' })}
        />
        {STATUSES.map(s => (
          <Chip
            key={s.key}
            label={s.button}
            n={m.counts[s.key]}
            active={m.status === s.key}
            onClick={() => m.choose({ status: s.key })}
          />
        ))}
      </div>
      <Panel>
        <Filters m={m} />
        {!!m.all.length && <NoAnswer why={m.why} again={m.load} />}
        <TextsTable m={m} />
        <div style={{ padding: 12, fontFamily: exo, fontSize: 12, color: C.sec, lineHeight: 1.6 }}>
          A saved correction shows in the app for every user within a minute (after a page reload). Names typed by users
          are translated by AI on save; new screen texts are translated by AI when a new version is published.
        </div>
      </Panel>
    </div>
  )
}
