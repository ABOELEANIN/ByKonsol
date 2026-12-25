'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FieldType } from '@/features/work/forms'
import { createClient } from '@/infra/supabase/client'
import { rowsOf, unread } from '@/shared/lib/answers'
import { Waiting } from '@/shared/ui/NoAnswer'
import { Btn, C, errMsg, exo, mono, orb } from '@/shared/ui/kit'
import { saveStepForm, stepFormFields } from '../data/forms'
import { formProblems, fromSaved, moved, newField, patched, toSaved } from '../lib/formFields'
import type { BuilderField } from '../lib/formFields'
import { FbCanvas } from './FbCanvas'
import { FbPalette } from './FbPalette'
import type { Drag } from './FbPalette'
import { FbPreview } from './FbPreview'
import { FbSettings } from './FbSettings'
import { useSaveTargets } from './FormBuilderSettings'

type Tab = 'build' | 'preview'

function Head({
  stepName,
  accent,
  tab,
  setTab,
  saving,
  dirty,
  save,
  close,
}: {
  stepName: string
  accent: string
  tab: Tab
  setTab: (t: Tab) => void
  saving: boolean
  dirty: boolean
  save: () => void
  close: () => void
}) {
  return (
    <div
      className="byk-fb-head"
      style={{
        padding: '14px 22px',
        borderBottom: `1px solid ${C.border}`,
        display: 'flex',
        alignItems: 'center',
        gap: 14,
      }}
    >
      <div style={{ flex: 1 }}>
        <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.03em' }}>FORM BUILDER</div>
        <div style={{ fontFamily: orb, fontWeight: 700, fontSize: 14, color: C.text }}>{stepName.toUpperCase()}</div>
      </div>
      <div style={{ display: 'flex', border: `1px solid ${C.line}`, borderRadius: 6, overflow: 'hidden' }}>
        {(['build', 'preview'] as const).map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            style={{
              background: tab === t ? accent : 'transparent',
              color: tab === t ? 'var(--byk-bg)' : C.sec,
              border: 'none',
              padding: '6px 14px',
              fontFamily: mono,
              fontSize: 12,
              letterSpacing: '0.03em',
              cursor: 'pointer',
            }}
          >
            {t.toUpperCase()}
          </button>
        ))}
      </div>
      <Btn variant="ghost" color={C.muted} onClick={close}>
        CLOSE
      </Btn>
      <Btn color={accent} disabled={saving || !dirty} onClick={save}>
        {saving ? 'SAVING…' : dirty ? 'SAVE FORM' : 'SAVED'}
      </Btn>
    </div>
  )
}

/** A field on its way: from the palette or from another place in the form */
function useDragField(addField: (type: FieldType, at: number) => void, move: (uid: string, to: number) => void) {
  const [dragFrom, setDragFrom] = useState<Drag>(null)
  const [dropAt, setDropAt] = useState<number | null>(null)
  function endDrag() {
    setDragFrom(null)
    setDropAt(null)
  }

  function onDrop(index: number) {
    if (!dragFrom) return
    if (dragFrom.kind === 'palette') addField(dragFrom.type, index)
    else move(dragFrom.uid, index)
    endDrag()
  }

  return { dragFrom, startDrag: setDragFrom, endDrag, dropAt, setDropAt, onDrop }
}

/** A wide window from the side over the page */
function Window({ name, close, children }: { name: string; close: () => void; children: React.ReactNode }) {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        background: 'rgba(0,0,0,0.6)',
        display: 'flex',
        alignItems: 'stretch',
        justifyContent: 'flex-end',
      }}
    >
      <div aria-hidden="true" onClick={close} style={{ flex: 1 }} />
      <div
        className="byk-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`Form builder: ${name}`}
        style={{
          width: '80vw',
          background: C.surface,
          borderInlineStart: `1px solid ${C.border}`,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {children}
      </div>
    </div>
  )
}

export default function FormBuilder({
  stepId,
  stepName,
  accent,
  onClose,
  onSaved,
}: {
  stepId: string
  stepName: string
  accent: string
  onClose: () => void
  onSaved: (count: number) => void
}) {
  const supabase = createClient()
  const [fields, setFields] = useState<BuilderField[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  /** Why the form could not be read: it must not be built on then, a save replaces the whole form */
  const [why, setWhy] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<Tab>('build')
  const [dirty, setDirty] = useState(false)
  const targets = useSaveTargets()

  const load = useCallback(async () => {
    const answer = await stepFormFields(supabase, stepId)
    const missing = unread(answer)
    setWhy(missing)
    if (missing) return
    setFields(rowsOf<Parameters<typeof fromSaved>[0]>(answer.data).map(fromSaved))
    setLoading(false)
  }, [stepId, supabase])
  useEffect(() => {
    load()
  }, [load])

  const problems = useMemo(() => formProblems(fields), [fields])

  function change(next: BuilderField[]) {
    setFields(next)
    setDirty(true)
  }

  function addField(type: FieldType, at?: number) {
    const f = newField(type, fields)
    const next = [...fields]
    next.splice(at ?? next.length, 0, f)
    change(next)
    setSelected(f.uid)
  }

  function remove(u: string) {
    change(fields.filter(f => f.uid !== u))
    if (selected === u) setSelected(null)
  }

  const move = (u: string, to: number) => {
    if (fields.some(f => f.uid === u)) change(moved(fields, u, to))
  }

  const drag = useDragField(addField, move)

  async function save() {
    if (problems.length) {
      setError(problems[0])
      return
    }
    setSaving(true)
    setError('')
    const { data, error } = await saveStepForm(supabase, { p_step: stepId, p_fields: toSaved(fields) })
    setSaving(false)
    if (error) {
      setError(errMsg(error))
      return
    }
    setDirty(false)
    onSaved(Number(data ?? fields.length))
  }

  function close() {
    if (dirty && !window.confirm('Discard unsaved changes to this form?')) return
    onClose()
  }

  return (
    <Window name={stepName} close={close}>
      <Head {...{ stepName, accent, tab, setTab, saving, dirty, save, close }} />
      {error && (
        <div
          style={{
            padding: '8px 22px',
            background: 'rgba(239,68,68,0.1)',
            color: C.red,
            fontFamily: exo,
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}

      {loading ? (
        <Waiting why={why} again={load} />
      ) : tab === 'preview' ? (
        <FbPreview fields={fields} accent={accent} change={change} />
      ) : (
        <div
          style={{
            flex: 1,
            display: 'grid',
            gridTemplateColumns: '210px 1fr 340px',
            minHeight: 0,
            overflowY: 'auto',
          }}
        >
          <FbPalette addField={addField} startDrag={drag.startDrag} endDrag={drag.endDrag} />
          <FbCanvas
            fields={fields}
            targets={targets}
            selected={selected}
            accent={accent}
            {...drag}
            setSelected={setSelected}
            move={move}
            remove={remove}
          />
          <FbSettings
            sel={fields.find(f => f.uid === selected) || null}
            fields={fields}
            targets={targets}
            accent={accent}
            problems={problems}
            update={(u, patch) => change(patched(fields, u, patch))}
          />
        </div>
      )}
    </Window>
  )
}
