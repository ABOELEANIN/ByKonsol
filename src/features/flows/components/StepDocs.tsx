'use client'
// Documents a workflow step uses (owner 16 Dec 2026). Kept in the step box's config as
// documents: [{ key, label, required }] so undo, copy, paste, publish and template copies carry it.
// The list to choose from is the company's document types (Document Settings, rpc fn_doc_types_list).
import Link from '@/shared/lib/nav'
import { useEffect, useState, type CSSProperties } from 'react'
import { createClient } from '@/infra/supabase/client'
import { docTypes } from '../data/reads'
import { C } from '@/shared/ui/kit'

type StepDoc = { key: string; label: string; required?: boolean }

export default function StepDocs({
  nodeId,
  value,
  set,
  readOnly,
}: {
  nodeId: string
  value: StepDoc[]
  set: (v: StepDoc[]) => void
  readOnly?: boolean
}) {
  const [types, setTypes] = useState<{ key: string; label: string }[]>([])
  const [err, setErr] = useState('')
  const [pick, setPick] = useState('')
  useEffect(() => {
    let on = true
    docTypes(createClient(), nodeId).then(({ data: raw, error }) => {
      const data = raw as { types?: { key: string; label: string }[] } | null
      if (!on) return
      if (error) setErr(error.message || 'Could not load the document types')
      else setTypes(Array.isArray(data?.types) ? data.types : [])
    })
    return () => {
      on = false
    }
  }, [nodeId])
  const list = Array.isArray(value) ? value : []
  const label = (d: StepDoc) => types.find(t => t.key === d.key)?.label || d.label || d.key
  const left = types.filter(t => !list.some(d => d.key === t.key))
  const add = (key: string) => {
    const t = types.find(x => x.key === key)
    if (t) set([...list, { key: t.key, label: t.label, required: true }])
    setPick('')
  }
  const box: CSSProperties = {
    border: `1px solid ${C.border}`,
    borderRadius: 8,
    padding: 10,
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
  }
  const small: CSSProperties = {
    fontSize: 12,
    padding: '3px 8px',
    borderRadius: 6,
    border: `1px solid ${C.border}`,
    background: 'transparent',
    color: C.sec,
    cursor: readOnly ? 'default' : 'pointer',
  }
  return (
    <div style={box}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.5, color: C.muted }}>
          DOCUMENTS IN THIS STEP
        </span>
        <span style={{ flex: 1 }} />
        <Link href="/document-settings" target="_blank" rel="noreferrer" style={{ fontSize: 12, color: C.sec }}>
          Document types ↗
        </Link>
      </div>
      {err && <div style={{ fontSize: 13, color: C.red }}>{err}</div>}
      {!list.length && (
        <div style={{ fontSize: 13, color: C.faint }}>
          No documents yet. Pick the documents this step makes or needs.
        </div>
      )}
      {list.map((d, i) => (
        <div key={d.key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <span style={{ color: C.faint, width: 18 }}>{i + 1}.</span>
          <span style={{ flex: 1, color: C.text }}>
            {label(d)}
            {types.length > 0 && !types.some(t => t.key === d.key) ? (
              <span style={{ color: C.amber }}> (not in your document types)</span>
            ) : null}
          </span>
          <button
            type="button"
            disabled={readOnly}
            style={{ ...small, color: d.required ? C.amber : C.sec }}
            onClick={() => set(list.map(x => (x.key === d.key ? { ...x, required: !x.required } : x)))}
          >
            {d.required ? 'REQUIRED' : 'OPTIONAL'}
          </button>
          {!readOnly && (
            <button type="button" style={small} title="Remove" onClick={() => set(list.filter(x => x.key !== d.key))}>
              ×
            </button>
          )}
        </div>
      ))}
      {!readOnly && left.length > 0 && (
        <select
          value={pick}
          onChange={e => add(e.target.value)}
          style={{
            background: 'transparent',
            color: C.text,
            border: `1px solid ${C.border}`,
            borderRadius: 6,
            padding: '6px 8px',
            fontSize: 13,
          }}
        >
          <option value="">+ ADD DOCUMENT</option>
          {left.map(t => (
            <option key={t.key} value={t.key}>
              {t.label}
            </option>
          ))}
        </select>
      )}
      <div style={{ fontSize: 12, color: C.faint }}>Click REQUIRED or OPTIONAL to switch.</div>
    </div>
  )
}
