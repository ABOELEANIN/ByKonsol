'use client'
// The table of the TRANSLATION AUDIT: one row for each text, with the fields to correct it.
import { Badge, Btn, C, Empty, Td, Th, exo, mono } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { dayText } from '@/shared/lib/when'
import { LANGS, type TrRow } from '../../lib/translations'
import type { Translations } from './useTranslations'

const KIND_LABEL: Record<string, string> = { name: 'NAME', ui: 'SCREEN · AI', dict: 'SCREEN · BUILT IN' }
const KIND_COLOR = (k: string) => (k === 'name' ? C.blue : k === 'ui' ? C.amber : C.faint)
export const ctl = {
  background: C.bg,
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: '6px 10px',
  fontFamily: exo,
  fontSize: 13,
} as const
const cell = { ...ctl, width: '100%', minWidth: 140, padding: '4px 6px', fontSize: 13 } as const

type RowProps = { m: Translations; r: TrRow; on: boolean }

function Words({ m, r, on }: RowProps) {
  return LANGS.map(l => (
    <Td key={l.k} style={{ fontFamily: exo, fontSize: 13, maxWidth: 220, wordBreak: 'break-word' }}>
      {on ? (
        <textarea
          dir={l.rtl ? 'rtl' : 'ltr'}
          rows={2}
          value={m.draft[l.k]}
          onChange={e => m.setDraft(d => ({ ...d, [l.k]: e.target.value }))}
          style={cell}
        />
      ) : r[l.k] ? (
        <span translate="no" dir={l.rtl ? 'rtl' : 'ltr'}>
          {r[l.k]}
        </span>
      ) : (
        <span style={{ color: C.red, fontFamily: mono, fontSize: 11 }}>MISSING</span>
      )}
    </Td>
  ))
}

function State({ r }: { r: TrRow }) {
  return (
    <Td>
      <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        {r.reviewed ? <Badge color={C.green}>REVIEWED</Badge> : <Badge color={C.faint}>NOT REVIEWED</Badge>}
        {r.edited_at && <Badge color={C.blue}>EDITED</Badge>}
      </span>
      {(r.by_name || r.edited_at || r.reviewed_at) && (
        <div translate="no" style={{ fontFamily: mono, fontSize: 11, color: C.faint, marginTop: 4 }}>
          {r.by_name || ''} {dayText(r.edited_at || r.reviewed_at || r.updated_at || '')}
        </div>
      )}
    </Td>
  )
}

function Buttons({ m, r, on }: RowProps) {
  return (
    <Td>
      <span style={{ display: 'flex', gap: 6, flexDirection: 'column' }}>
        {on ? (
          <>
            <Btn disabled={m.busy === r.en} onClick={m.saveEdit}>
              SAVE
            </Btn>
            <Btn variant="ghost" color={C.muted} onClick={m.cancelEdit}>
              CANCEL
            </Btn>
          </>
        ) : (
          <>
            <Btn variant="ghost" color={C.blue} onClick={() => m.startEdit(r)}>
              EDIT
            </Btn>
            <Btn
              variant="ghost"
              color={r.reviewed ? C.muted : C.green}
              disabled={m.busy === r.en}
              onClick={() => m.toggleReviewed(r)}
            >
              {r.reviewed ? 'UNMARK' : 'MARK REVIEWED'}
            </Btn>
          </>
        )}
      </span>
    </Td>
  )
}

function TextRow({ m, r }: { m: Translations; r: TrRow }) {
  const on = m.edit === r.en
  return (
    <tr style={{ verticalAlign: 'top', background: on ? C.blue + '11' : undefined }}>
      <Td style={{ fontFamily: exo, fontSize: 13, maxWidth: 260, wordBreak: 'break-word' }}>
        <b translate="no">{r.en}</b>
        {r.last_error && (
          <div translate="no" style={{ fontFamily: mono, fontSize: 11, color: C.red }}>
            {String(r.last_error).slice(0, 120)}
          </div>
        )}
      </Td>
      <Words m={m} r={r} on={on} />
      <Td>
        <Badge color={KIND_COLOR(r.kind)}>{KIND_LABEL[r.kind] || r.kind}</Badge>
      </Td>
      <State r={r} />
      <Buttons m={m} r={r} on={on} />
    </tr>
  )
}

export function TextsTable({ m }: { m: Translations }) {
  if (!m.all.length && (m.loading || m.why)) return <Waiting why={m.why} again={m.load} />
  if (!m.rows.length) return <Empty>NO TRANSLATIONS MATCH</Empty>
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <Th>ENGLISH</Th>
            {LANGS.map(l => (
              <Th key={l.k}>{l.label}</Th>
            ))}
            <Th>TYPE</Th>
            <Th>STATUS</Th>
            <Th></Th>
          </tr>
        </thead>
        <tbody>
          {m.rows.map(r => (
            <TextRow key={r.en} m={m} r={r} />
          ))}
        </tbody>
      </table>
    </div>
  )
}
