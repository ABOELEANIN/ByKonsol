'use client'

import { useState } from 'react'
import { errMsg } from '@/shared/ui/kit'
import { refusal } from '@/shared/ui/refusal'
import type { Db } from '@/infra/supabase/types'
import { forceDelete, functionDelete, orgFunctionSave, orgReorder, orgRestoreDefaults } from '../data/structure'
import { deleteDepartment, insertDepartment, updateDepartment } from '../data/tables'
import { NO_DEPT, type Dept, type Fn, type FnForm } from './OrganisationClientParts'

type EditsIn = {
  supabase: Db
  companyId: string
  depts: Dept[]
  flash: (m: string, ok?: boolean) => void
  loadOrg: () => void
  reload: () => void
}

function useDeptEdits(
  { supabase, companyId, depts, flash, loadOrg, reload }: EditsIn,
  setBusy: (busy: boolean) => void,
) {
  const [deptForm, setDeptForm] = useState<{ id: string | null; name: string } | null>(null)
  const [confirmDept, setConfirmDept] = useState<Dept | null>(null)
  const saveDept = async () => {
    if (!deptForm || !deptForm.name.trim()) return
    setBusy(true)
    const name = deptForm.name.trim()
    const answer = deptForm.id
      ? await updateDepartment(supabase, deptForm.id, { name, updated_at: new Date().toISOString() })
      : await insertDepartment(supabase, {
          organization_id: companyId,
          name,
          owned_by_manager_id: null,
          display_order: depts.length + 10,
        })
    setBusy(false)
    const refused = answer.error?.code === '23505' ? `There is already a department called "${name}"` : refusal(answer)
    if (refused) return flash(refused, false)
    setDeptForm(null)
    flash(deptForm.id ? 'Department renamed' : 'Department added')
    reload()
  }
  const toggleDept = async (d: Dept) => {
    const patch = { is_active: !d.is_active, updated_at: new Date().toISOString() }
    const refused = refusal(await updateDepartment(supabase, d.id, patch))
    if (refused) flash(refused, false)
    else loadOrg()
  }
  const removeDept = async (d: Dept, force: boolean) => {
    setBusy(true)
    const answer = force
      ? await forceDelete(supabase, { p_kind: 'department', p_id: d.id })
      : await deleteDepartment(supabase, d.id)
    setBusy(false)
    setConfirmDept(null)
    const refused = refusal(answer)
    if (refused) flash(refused, false)
    else {
      flash('Department deleted')
      reload()
    }
  }
  return { deptForm, setDeptForm, confirmDept, setConfirmDept, saveDept, toggleDept, removeDept }
}

/** Adding, renaming, switching off, moving and deleting departments and functions, with the forms for it. */
export function useOrgEdits({ supabase, companyId, depts, flash, loadOrg, reload }: EditsIn) {
  const [fnForm, setFnForm] = useState<FnForm | null>(null)
  const [confirm, setConfirm] = useState<{ id: string; name: string; detail: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const deptEdits = useDeptEdits({ supabase, companyId, depts, flash, loadOrg, reload }, setBusy)

  const saveFn = async () => {
    if (!fnForm || !fnForm.name.trim()) return
    setBusy(true)
    const { error } = await orgFunctionSave(supabase, {
      p_company: companyId,
      p_id: fnForm.id,
      p_name: fnForm.name.trim(),
      p_department: fnForm.department_id === NO_DEPT ? null : fnForm.department_id,
      p_module_code: fnForm.module_code.trim() || null,
      p_is_active: fnForm.is_active,
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setFnForm(null)
    flash(fnForm.id ? 'Function saved' : 'Function added')
    loadOrg()
  }
  const toggleFn = async (f: Fn) => {
    const { error } = await orgFunctionSave(supabase, {
      p_company: companyId,
      p_id: f.id,
      p_name: f.name,
      p_department: f.department_id,
      p_module_code: f.module_code,
      p_is_active: !f.is_active,
    })
    if (error) flash(errMsg(error), false)
    else loadOrg()
  }
  const move = async (kind: 'department' | 'function', list: { id: string }[], index: number, dir: -1 | 1) => {
    const j = index + dir
    if (j < 0 || j >= list.length) return
    const ids = list.map(x => x.id)
    ;[ids[index], ids[j]] = [ids[j], ids[index]]
    const { error } = await orgReorder(supabase, { p_company: companyId, p_kind: kind, p_ids: ids })
    if (error) flash(errMsg(error), false)
    else loadOrg()
  }
  const deleteFn = async () => {
    if (!confirm) return
    setBusy(true)
    const { error } = await functionDelete(supabase, { p_id: confirm.id })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setConfirm(null)
    flash('Function deleted')
    reload()
  }
  const restore = async () => {
    setBusy(true)
    const { data, error } = await orgRestoreDefaults(supabase, { p_company: companyId })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    const d = data?.departments_added || 0,
      f = data?.functions_added || 0
    flash(
      d || f
        ? `Added ${d} department${d === 1 ? '' : 's'} and ${f} function${f === 1 ? '' : 's'}`
        : 'Nothing was missing',
    )
    loadOrg()
  }

  return {
    ...deptEdits,
    fnForm,
    setFnForm,
    confirm,
    setConfirm,
    busy,
    saveFn,
    toggleFn,
    move,
    deleteFn,
    restore,
  }
}
