'use client'
import { useCallback, useRef, useState } from 'react'
import * as draft from '../lib/docDraft'
import { docTypesOf, resolveDocSettings, withDefaults } from '../lib/doc-letterhead'
import type { DocPart, DocSettings, DocTypeCfg } from '../lib/doc-letterhead'

/** The settings being edited, for the organization default or for the chosen document type. */
export function useDocDraft(say: (problem: string) => void) {
  const [s, setS] = useState<DocSettings>({})
  const newest = useRef<DocSettings>(s)
  const [dirty, setDirty] = useState(false)
  const [cur, choose] = useState('') // '' = organization default, else the key of a document type
  const [tEdit, setTEdit] = useState<{ mode: 'add' | 'rename'; text: string } | null>(null)
  // a new name that is being typed belongs to the document type that was open
  const setCur = (key: string) => {
    choose(key)
    setTEdit(null)
  }

  const put = useCallback((next: DocSettings, changed: boolean) => {
    newest.current = next
    setS(next)
    setDirty(changed)
  }, [])
  const change = (how: (before: DocSettings) => DocSettings) => {
    put(how(newest.current), true)
    say('')
  }

  const tcfg: DocTypeCfg | undefined = cur ? s.types?.[cur] : undefined
  const own = (part: DocPart) => !cur || !!tcfg?.[part]
  const tlist = docTypesOf(s)

  // the organization's own list of document types: add, rename, remove (owner 16 Dec 2026)
  const applyTEdit = () => {
    const name = tEdit?.text.trim().replace(/\s+/g, ' ')
    if (!tEdit || !name) return
    if (draft.nameTaken(s, name, tEdit.mode === 'rename' ? cur : '')) {
      say('There is already a document type with this name')
      return
    }
    if (tEdit.mode === 'add') {
      const key = 'custom_' + Date.now().toString(36)
      change(p => draft.addType(p, key, name))
      setCur(key)
    } else change(p => draft.renameType(p, cur, name))
    setTEdit(null)
  }
  const removeType = () => {
    const t = tlist.find(x => x.key === cur)
    if (!t || !window.confirm(`Remove the document type "${t.label}" and its settings?`)) return
    change(p => draft.removeType(p, cur))
    setCur('')
  }
  const eff = cur ? resolveDocSettings(s, cur) : s
  return {
    ...{ s, newest, put, dirty, setDirty, cur, setCur, tEdit, setTEdit, tlist, tcfg, own, applyTEdit, removeType },
    eff,
    v: withDefaults(eff),
    setType: (patch: Partial<DocTypeCfg>) => change(p => draft.patchType(p, cur, patch)),
    set: (part: DocPart, patch: Record<string, unknown>) => {
      if (own(part)) change(p => draft.patchPart(p, cur, part, patch))
    },
    setSame: (part: DocPart, same: boolean) => change(p => draft.sharePart(p, cur, part, same)),
    resetType: () => change(p => draft.resetType(p, cur)),
    setTop: (patch: Partial<DocSettings>) => change(p => ({ ...p, ...patch })),
  }
}
export type DocDraft = ReturnType<typeof useDocDraft>
