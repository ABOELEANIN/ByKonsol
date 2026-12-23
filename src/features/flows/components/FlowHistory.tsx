'use client'
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { savedPoint } from '../data/reads'
import { flowHistory, flowRestore, flowSavePoint, flowSnapshot } from '../data/flow'
import { Badge, Btn, C, Drawer, Empty, Input, errMsg, mono, useToast } from '@/shared/ui/kit'
import { rowsOf } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { ago, type Snapshot } from './flowShared'

interface HRow {
  kind: 'PUBLISH' | 'SAVE' | 'CHANGE'
  ref: string
  label: string
  who: string | null
  at: string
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
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState<'ALL' | 'VERSIONS'>('ALL')

  const load = useCallback(async () => {
    const { data, error } = await flowHistory(supabase, { p_template: templateId })
    setFailed(error ? errMsg(error) : '')
    if (!error) setRows(rowsOf<HRow>(data))
  }, [supabase, templateId])
  useEffect(() => {
    load()
  }, [load, templateId])

  async function savePoint() {
    if (!name.trim()) return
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
      {!readOnly && (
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
      )}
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
      <NoAnswer why={failed} again={load} />
      {failed ? null : rows === null ? (
        <Empty>LOADING…</Empty>
      ) : !shown.length ? (
        <Empty>NO HISTORY YET. CHANGES APPEAR HERE AS PEOPLE EDIT.</Empty>
      ) : (
        <div>
          {shown.map((r, i) => {
            const day = new Date(r.at).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
            const head = day !== lastDay ? (lastDay = day) : null
            const version = r.kind !== 'CHANGE'
            return (
              <div key={r.kind + r.ref + i}>
                {head && (
                  <div
                    style={{
                      fontFamily: mono,
                      fontSize: 12,
                      color: C.faint,
                      letterSpacing: '0.03em',
                      padding: '12px 0 4px',
                    }}
                  >
                    {head.toUpperCase()}
                  </div>
                )}
                <div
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
                      background: r.kind === 'PUBLISH' ? C.green : r.kind === 'SAVE' ? C.blue : C.border,
                    }}
                  />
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
                      {ago(r.at).toUpperCase()} ·{' '}
                      {new Date(r.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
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
