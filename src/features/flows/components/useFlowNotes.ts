import { useState, type Dispatch, type SetStateAction } from 'react'
import type { Db } from '@/infra/supabase/types'
import { errMsg } from '@/shared/ui/kit'
import { insertAnnotation, updateAnnotation } from '../data/tables'
import type { Ann, Pt } from './flowShared'

/** The sticky notes on the canvas: a new one, and saving the text or the colour of one. */
export function useFlowNotes(p: {
  supabase: Db
  templateId: string
  ro: boolean
  flash: (msg: string, ok?: boolean) => void
  load: () => Promise<void>
  checkpoint: () => Promise<void>
  setNotes: Dispatch<SetStateAction<Ann[]>>
  centre: () => Pt
}) {
  const { supabase, templateId, ro, flash, load, checkpoint } = p
  const [noteEdit, setNoteEdit] = useState<string | null>(null)
  const [noteText, setNoteText] = useState('')

  async function addNote(x?: number, y?: number) {
    if (ro) return flash('View only', false)
    const c = p.centre()
    await checkpoint()
    const place = { pos_x: x ?? c.x - 110, pos_y: y ?? c.y - 40, width: 220 }
    const { data, error } = await insertAnnotation(supabase, {
      ...{ template_id: templateId, kind: 'NOTE', text: '', color: 'amber' },
      ...place,
    })
      .select('id')
      .maybeSingle()
    if (error) return flash(errMsg(error), false)
    await load()
    if (!data) return
    setNoteEdit(data.id)
    setNoteText('')
  }
  async function saveNote(a: Ann, patch: Partial<Ann>) {
    if (ro) return
    const close = () => setNoteEdit(id => (id === a.id ? null : id)) // another note may be open by now
    if (patch.text !== undefined && patch.text === a.text) return close()
    await checkpoint()
    p.setNotes(as => as.map(x => (x.id === a.id ? { ...x, ...patch } : x)))
    const { error } = await updateAnnotation(supabase, a.id, patch)
    if (error) {
      flash(errMsg(error), false)
      return load() // shows what is really saved; words that were not saved stay in their box
    }
    close()
  }
  return { noteEdit, setNoteEdit, noteText, setNoteText, addNote, saveNote }
}
