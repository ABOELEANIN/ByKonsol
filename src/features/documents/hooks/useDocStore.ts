'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf, rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { DEFAULT_LABELS, type Co, type Got } from '../components/DocSettingsClientParts'
import { docSettingsCompanies, docSettingsCopy, docSettingsGet, docSettingsSave, uiQueue } from '../data/documents'
import { currentUserName, docTypesOf } from '../lib/doc-letterhead'
import { firstDraft } from '../lib/docDraft'
import { useDocDraft } from './useDocDraft'

type Supabase = ReturnType<typeof createClient>

/** The organizations whose settings this person may see. null until there is an answer. */
function useOrganizations(supabase: Supabase, setMsg: (m: string) => void) {
  const [cos, setCos] = useState<Co[] | null>(null)
  const [co, setCo] = useState('')
  const loadCos = useCallback(async () => {
    const { data, error } = await docSettingsCompanies(supabase)
    setMsg(error ? errMsg(error) : '')
    if (error) return
    const list = rowsOf<Co>(data)
    setCos(list)
    setCo(c => c || list[0]?.id || '')
  }, [supabase, setMsg])
  useEffect(() => {
    loadCos()
  }, [loadCos])
  return { cos, co, setCo, loadCos }
}

/** The document settings of one organization: read, change, save, and copy to others. */
export function useDocStore() {
  const [supabase] = useState(() => createClient())
  const [me, setMe] = useState('')
  useEffect(() => {
    currentUserName(supabase).then(setMe, () => undefined)
  }, [supabase])
  const [got, setGot] = useState<Got | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [ok, setOk] = useState('')
  const [copyTo, setCopyTo] = useState<Set<string> | null>(null)
  const err = useCallback((m: string) => {
    setMsg(m)
    setOk('')
  }, [])
  const draft = useDocDraft(err)
  const { put, newest } = draft
  const { cos, co, setCo, loadCos } = useOrganizations(supabase, setMsg)

  // only the answer for the organization chosen last counts; until it is there nothing can be edited
  const chosen = useRef('')
  const load = useCallback(
    async (id: string) => {
      chosen.current = id
      err('')
      setGot(null)
      setCopyTo(null)
      put({}, false)
      const { data, error } = await docSettingsGet(supabase, { p_company: id })
      if (chosen.current !== id) return
      const g = recordOf<Got>(data)
      if (error || !g) {
        err(error ? errMsg(error) : 'Something went wrong. Please try again.')
        return
      }
      put(firstDraft(g), false)
      setGot(g)
    },
    [supabase, put, err],
  )
  useEffect(() => {
    if (co) load(co)
  }, [co, load])

  async function save() {
    if (!got || busy) return
    const sent = newest.current
    setBusy(true)
    err('')
    const { data, error } = await docSettingsSave(supabase, { p_company: got.organization_id, p_settings: sent })
    setBusy(false)
    if (error) {
      err(errMsg(error))
      return
    }
    // new or renamed document type names: ask the translation service for the other languages
    const names = docTypesOf(sent)
      .map(t => t.label)
      .filter(l => !DEFAULT_LABELS.has(l))
    if (names.length)
      uiQueue(supabase, { p_texts: names }).then(
        () => undefined,
        () => undefined,
      )
    if (chosen.current !== got.organization_id) return
    setGot(recordOf<Got>(data) || got)
    if (newest.current === sent) draft.setDirty(false) // else something was changed while it was being saved
    setOk('Document settings saved')
  }
  async function copy() {
    if (!got || !copyTo?.size || busy) return
    if (draft.dirty) {
      err('Save the settings first')
      return
    }
    setBusy(true)
    err('')
    const { error } = await docSettingsCopy(supabase, { p_from: got.organization_id, p_to: Array.from(copyTo) })
    setBusy(false)
    if (error) {
      err(errMsg(error))
      return
    }
    setCopyTo(null)
    setOk('Settings copied')
  }
  return {
    ...{ me, cos, co, setCo, got, draft, busy, msg, ok, err, copyTo, setCopyTo, save, copy },
    canEdit: !!got?.can_edit,
    others: (cos || []).filter(c => c.id !== co),
    again: () => (cos ? load(co) : loadCos()),
  }
}
