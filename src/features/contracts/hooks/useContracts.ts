import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import {
  contractFileUrl,
  contracts,
  deleteContract,
  saveContract,
  saveLevels,
  setContractDocument,
  uploadContractFile,
} from '../data/contracts'
import { isTariff, toSave, type Contract, type ContractForm } from '../lib/contract'

const safeName = (name: string) => name.replace(/[^A-Za-z0-9._-]/g, '_')

/** The list of contracts or, with `tariffs`, of tariffs (both are rows of ops.contract), and what can be done with one */
export function useContracts(flash: (msg: string, ok?: boolean) => void, tariffs: boolean) {
  const db = useMemo(() => createClient(), [])
  const [list, setList] = useState<Contract[] | null>(null)
  const [why, setWhy] = useState('')
  const [form, setForm] = useState<ContractForm | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await contracts(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setList(rowsOf<Contract>(data).filter(c => isTariff(c) === tariffs))
  }, [db, tariffs])
  useEffect(() => void load(), [load])

  /** Runs one change, tells how it ended, and reads the list again. `close` ends the open form with it. */
  async function change(run: () => PromiseLike<{ error: unknown }>, done: string, close = false) {
    setBusy(true)
    const { error } = await run()
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(done)
    if (close) setForm(null)
    await load()
  }
  const save = () => {
    if (!form) return
    const { data, problem } = toSave(form)
    if (!data) return flash(problem || '', false)
    // a new contract has no id: the database then adds it
    return change(
      async () => {
        const saved = await saveContract(db, { p_id: form.id as string, p_data: data })
        if (saved.error || form.published) return saved
        // it is there now: when the service levels are refused, SAVE goes on with this contract
        const id = String(saved.data)
        setForm(f => f && { ...f, id })
        return saveLevels(db, { p_contract: id, p_levels: data.levels })
      },
      tariffs ? 'Tariff saved' : 'Contract saved',
      true,
    )
  }
  const remove = (id: string) =>
    change(() => deleteContract(db, id), tariffs ? 'Tariff deleted' : 'Contract deleted', true)
  const upload = (c: Contract, file: File) =>
    change(async () => {
      const path = `${c.tenant_id}/contracts/${c.id}/${Date.now()}_${safeName(file.name)}`
      const sent = await uploadContractFile(db, path, file)
      return sent.error ? sent : setContractDocument(db, { p_id: c.id, p_path: path, p_name: file.name })
    }, 'Document saved')
  async function open(c: Contract) {
    const { data, error } = await contractFileUrl(db, c.doc_path || '')
    if (error) return flash(errMsg(error), false)
    window.open(data.signedUrl, '_blank', 'noopener')
  }
  return { tariffs, list, why, load, form, setForm, busy, save, remove, upload, open }
}
export type Contracts = ReturnType<typeof useContracts>
