'use client'
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { dayText, hourText } from '@/shared/lib/when'
import { savedPoint } from '../data/reads'
import { flowHistory, flowRestore, flowSavePoint, flowSnapshot } from '../data/flow'
import { Badge, Btn, C, Drawer, Empty, Input, errMsg, mono, useToast } from '@/shared/ui/kit'
import { rowsOf, unread } from '@/shared/lib/answers'
import { Waiting } from '@/shared/ui/NoAnswer'
import { ago, type Snapshot } from './flowShared'

interface HRow {
  kind: 'PUBLISH' | 'SAVE' | 'CHANGE'
  ref: string
  label: string
  who: string | null
  at: string
}

const DOT = { PUBLISH: C.green, SAVE: C.blue, CHANGE: C.border }
const DayLine = ({ day }: { day: string }) => (
  <div
    style={{
      fontFamily: mono,
      fontSize: 12,
      color: C.faint,
      letterSpacing: '0.03em',
      padding: '12px 0 4px',
    }}
  >
    {day.toUpperCase()}
  </div>
)
function RowWords({ r }: { r: HRow }) {
  const version = r.kind !== 'CHANGE'
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 13, color: version ? C.text : C.sec }}>
        {r.kind === 'CHANGE' ? (
          <>
            <b style={{ color: C.text }}>{r.who || 'Someone'}</b> {r.label}
          </>
        ) : (
          r.label
        )}
      </div>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginTop: 2 }}>
        {version && r.who ? `${r.who.toUpperCase()} · ` : ''}
        {ago(r.at).toUpperCase()} · {hourText(r.at, undefined, { hour: '2-digit', minute: '2-digit' })}
      </div>
    </div>
  )
}
type RowProps = {
  r: HRow
  readOnly: boolean
  busy: boolean
  compare: (r: HRow) => void
  restore: (r: HRow) => void
}
function HistoryRow({ r, readOnly, busy, compare, restore }: RowProps) {
  const version = r.kind !== 'CHANGE'
  return (
    <div
      className="byk-history-row"
      style={{
        display: 'flex',
        gap: 10,
        alignItems: 'center',
        padding: '7px 0',
        borderBottom: `1px solid ${C.border}`,
      }}
    >
      <span
        aria-hidden
        style={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          flex: '0 0 8px',
          background: DOT[r.kind],
        }}
      />
      <RowWords r={r} />
      {r.kind === 'PUBLISH' && <Badge color={C.green}>LIVE COPY</Badge>}
      {version && (
        <Btn small variant="ghost" color={C.blue} disabled={busy} onClick={() => compare(r)}>
          COMPARE
        </Btn>
      )}
      {version && !readOnly && (
        <Btn small variant="ghost" color={C.orange} disabled={busy} onClick={() => restore(r)}>
          RESTORE
        </Btn>
      )}
    </div>
  )
}

type Shown = 'ALL' | 'VERSIONS'
function Which({ filter, setFilter }: { filter: Shown; setFilter: (f: Shown) => void }) {
  return (
    <div style={{ display: 'flex', gap: 6 }}>
      {(['ALL', 'VERSIONS'] as const).map(f => (
        <button
          key={f}
          type="button"
          aria-pressed={filter === f}
          onClick={() => setFilter(f)}
          style={{
            cursor: 'pointer',
            fontFamily: mono,
            fontSize: 12,
            letterSpacing: '0.03em',
            padding: '4px 10px',
            borderRadius: 999,
            border: `1px solid ${filter === f ? C.blue : C.border}`,
            background: filter === f ? `${C.blue}18` : 'transparent',
            color: filter === f ? C.text : C.muted,
          }}
        >
          {f === 'ALL' ? 'EVERYTHING' : 'VERSIONS ONLY'}
        </button>
      ))}
    </div>
  )
}

type NameProps = {
  supabase: ReturnType<typeof createClient>
  templateId: string
  flash: ReturnType<typeof useToast>['flash']
  busy: boolean
  setBusy: (b: boolean) => void
  load: () => void
}
/** Keeps the draft of now under a name */
function NameVersion({ supabase, templateId, flash, busy, setBusy, load }: NameProps) {
  const [name, setName] = useState('')
  async function savePoint() {
    if (!name.trim() || busy) return
    setBusy(true)
    const { error } = await flowSavePoint(supabase, { p_template: templateId, p_label: name.trim() })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setName('')
    flash('Version saved')
    load()
  }
  return (
    <div style={{ display: 'flex', gap: 8 }}>
      <div style={{ flex: 1 }}>
        <Input
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="Name this version, e.g. Before adding customs checks"
          onKeyDown={e => {
            if (e.key === 'Enter') savePoint()
          }}
        />
      </div>
      <Btn onClick={savePoint} disabled={busy || !name.trim()}>
        SAVE THIS VERSION
      </Btn>
    </div>
  )
}

export default function FlowHistory({
  templateId,
  readOnly,
  onClose,
  onRestored,
  onCompare,
}: {
  templateId: string
  readOnly: boolean
  onClose: () => void
  onRestored: () => void
  onCompare: (label: string, snap: Snapshot) => void
}) {
  const supabase = createClient()
  const { flash, node: toast } = useToast()
  const [rows, setRows] = useState<HRow[] | null>(null)
  const [failed, setFailed] = useState('')
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState<Shown>('ALL')

  const load = useCallback(async () => {
    const answer = await flowHistory(supabase, { p_template: templateId })
    setFailed(unread(answer))
    if (!answer.error) setRows(rowsOf<HRow>(answer.data))
  }, [supabase, templateId])
  useEffect(() => {
    load()
  }, [load, templateId])

  async function restore(r: HRow) {
    const what = r.kind === 'PUBLISH' ? `published version ${r.ref}` : `“${r.label}”`
    if (
      !window.confirm(
        `Replace the current draft with ${what}?\n\nThe current draft is kept as an automatic saved version, so you can come back to it.`,
      )
    )
      return
    setBusy(true)
    const { error } = await flowRestore(
      supabase,
      r.kind === 'PUBLISH'
        ? { p_template: templateId, p_version: Number(r.ref) }
        : { p_template: templateId, p_snapshot: r.ref },
    )
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    onRestored()
  }
  async function compare(r: HRow) {
    setBusy(true)
    const res =
      r.kind === 'PUBLISH'
        ? await flowSnapshot(supabase, { p_template: templateId, p_version: Number(r.ref) })
        : await savedPoint(supabase, r.ref)
    setBusy(false)
    if (res.error) {
      flash(errMsg(res.error), false)
      return
    }
    const snap = r.kind === 'PUBLISH' ? res.data : res.data?.snapshot
    if (!snap) {
      flash('That version could not be read', false)
      return
    }
    onCompare(r.kind === 'PUBLISH' ? `version ${r.ref}` : `“${r.label}”`, snap)
  }

  const shown = (rows || []).filter(r => filter === 'ALL' || r.kind !== 'CHANGE')
  let lastDay = ''
  return (
    <Drawer
      open
      onClose={onClose}
      kicker="WHO CHANGED WHAT, AND WHEN"
      title="VERSION HISTORY"
      width={560}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <Btn variant="ghost" color={C.muted} onClick={onClose}>
            CLOSE
          </Btn>
        </>
      }
    >
      {toast}
      {!readOnly && <NameVersion {...{ supabase, templateId, flash, busy, setBusy, load }} />}
      <Which filter={filter} setFilter={setFilter} />
      {failed || rows === null ? (
        <Waiting why={failed} again={load} />
      ) : !shown.length ? (
        <Empty>NO HISTORY YET. CHANGES APPEAR HERE AS PEOPLE EDIT.</Empty>
      ) : (
        <div>
          {shown.map((r, i) => {
            const day = dayText(r.at, undefined, { weekday: 'long', day: 'numeric', month: 'long' })
            const head = day !== lastDay ? (lastDay = day) : null
            return (
              <div key={r.kind + r.ref + i}>
                {head && <DayLine day={head} />}
                <HistoryRow {...{ r, readOnly, busy, compare, restore }} />
              </div>
            )
          })}
        </div>
      )}
      <div style={{ fontSize: 13, color: C.faint, lineHeight: 1.6 }}>
        Restoring changes the draft only; press Publish to make it live. COMPARE outlines on the canvas what is new or
        changed since that version.
      </div>
    </Drawer>
  )
}
