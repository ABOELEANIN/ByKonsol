import { useState } from 'react'
import { useRouter } from '@/shared/lib/nav'
import { updateTemplate } from '../data/tables'
import { templateDelete } from '../data/templates'
import type { Template } from '../components/TemplateEditorParts'
import type { TplSaving } from './useTplSaving'

/** Name and description of the template, and deleting it */
export function useTplHeader(initial: Template, { supabase, save, flash }: TplSaving) {
  const router = useRouter()
  const [template, setTemplate] = useState(initial)
  const [editingTemplate, setEditingTemplate] = useState(false)
  const [tName, setTName] = useState(initial.name)
  const [tDesc, setTDesc] = useState(initial.description || '')
  return {
    ...{ template, editingTemplate, setEditingTemplate, tName, setTName, tDesc, setTDesc },
    saveTemplate: async () => {
      const patch = { name: tName.trim(), description: tDesc || null }
      if (!(await save(() => updateTemplate(supabase, template.id, patch)))) return
      setTemplate(t => ({ ...t, ...patch }))
      setEditingTemplate(false)
      flash('Template saved')
    },
    deleteTemplate: async () => {
      const ask = `Delete the template "${template.name}" with all its phases, steps and forms? This cannot be undone.`
      if (!window.confirm(ask)) return
      if (!(await save(() => templateDelete(supabase, { p_id: template.id })))) return
      router.push('/templates')
      router.refresh()
    },
  }
}
