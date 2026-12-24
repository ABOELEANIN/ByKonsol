'use client'
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn, C, Drawer, Empty, Field, Input, Panel, errMsg, exo, mono, useToast } from '@/shared/ui/kit'
import { unread } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { Waiting } from '@/shared/ui/NoAnswer'
import { counted } from '../lib/people'
import { functionDelete, functionSave } from '../data/structure'
import { companyFunctions } from '../data/reads'

interface Fn {
  id: string
  name: string
}

type Props = {
  companyId: string
  people: { id: string; function_ids: string[] }[]
  canManage: boolean
  onChanged?: () => void
}
type Flash = ReturnType<typeof useToast>['flash']

/** The functions of the organization, and what is done with them */
function useFunctions({ companyId, people, onChanged }: Props, flash: Flash) {
  const supabase = createClient()
  const [fns, setFns] = useState<Fn[]>([])
  const [loading, setLoading] = useState(true)
  const [why, setWhy] = useState('')
  const latest = useLatest()
  const [open, setOpen] = useState(false)
  const [edit, setEdit] = useState<Fn | null>(null)
  const [name, setName] = useState('')
  const [del, setDel] = useState<Fn | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const newest = latest()
    setLoading(true)
    setWhy('')
    const answer = await companyFunctions(supabase, companyId)
    if (!newest()) return
    if (answer.error) return setWhy(unread(answer))
    setFns((answer.data || []) as Fn[])
    setLoading(false)
  }, [companyId, supabase, latest])
  useEffect(() => {
    load()
  }, [load])

  async function save() {
    if (!name.trim() || busy) return
    setBusy(true)
    const { error } = await functionSave(supabase, {
      p_company: companyId,
      p_name: name.trim(),
      p_id: edit?.id || null,
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash(edit ? 'Function renamed' : 'Function added')
    setOpen(false)
    load()
    onChanged?.()
  }
  async function remove(f: Fn) {
    setBusy(true)
    const { error } = await functionDelete(supabase, { p_id: f.id })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash('Function deleted')
    setDel(null)
    load()
    onChanged?.()
  }
  const start = (f: Fn | null) => {
    setEdit(f)
    setName(f?.name || '')
    setOpen(true)
  }
  const holders = (id?: string) => people.filter(p => !!id && p.function_ids.includes(id)).length
  return {
    ...{ fns, loading, why, load, holders, start, open, setOpen, edit, name, setName },
    ...{ del, setDel, busy, save, remove },
  }
}
type Part = { m: ReturnType<typeof useFunctions> }

function FnRow({ m, f, canManage }: Part & { f: Fn; canManage: boolean }) {
  const n = m.holders(f.id)
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '8px 16px',
        borderBottom: `1px solid ${C.border}`,
      }}
    >
      <span style={{ fontFamily: exo, fontWeight: 600, fontSize: 14, color: C.text, flex: 1 }}>{f.name}</span>
      <span style={{ fontFamily: mono, fontSize: 12, color: C.muted, letterSpacing: '0.03em' }}>
        {n} {n === 1 ? 'PERSON' : 'PEOPLE'}
      </span>
      {canManage && (
        <>
          <Btn small variant="ghost" color={C.sec} onClick={() => m.start(f)}>
            RENAME
          </Btn>
          <Btn small variant="ghost" color={C.red} onClick={() => m.setDel(f)}>
            DELETE
          </Btn>
        </>
      )}
    </div>
  )
}
function FnList({ m, canManage }: Part & { canManage: boolean }) {
  if (m.loading) return <Waiting why={m.why} again={m.load} />
  if (!m.fns.length) return <Empty>NO FUNCTIONS YET</Empty>
  return m.fns.map(f => <FnRow key={f.id} m={m} f={f} canManage={canManage} />)
}
function NameDrawer({ m: { open, setOpen, edit, busy, name, setName, save } }: Part) {
  return (
    <Drawer
      open={open}
      onClose={() => setOpen(false)}
      kicker="FUNCTIONS"
      title={edit ? 'RENAME FUNCTION' : 'NEW FUNCTION'}
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={() => setOpen(false)}>
            CANCEL
          </Btn>
          <Btn disabled={busy || !name.trim()} onClick={save}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
      <Field label="FUNCTION NAME" required>
        <Input
          autoFocus
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') save()
          }}
          placeholder="e.g. Foreign Inbound"
        />
      </Field>
    </Drawer>
  )
}
function DeleteDrawer({ m: { del, setDel, busy, remove, holders } }: Part) {
  const n = holders(del?.id)
  return (
    <Drawer
      open={!!del}
      onClose={() => setDel(null)}
      kicker="DELETE FUNCTION"
      title={del?.name.toUpperCase() || ''}
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={() => setDel(null)}>
            CANCEL
          </Btn>
          <Btn color={C.red} disabled={busy} onClick={() => del && remove(del)}>
            {busy ? 'DELETING…' : 'DELETE'}
          </Btn>
        </>
      }
    >
      <div style={{ fontFamily: exo, fontSize: 14, color: C.sec, lineHeight: 1.6 }}>
        {n > 0
          ? `${n} ${n === 1 ? 'person holds' : 'people hold'} this function. It will be taken off them.`
          : 'Nobody holds this function.'}{' '}
        Steps assigned to this function must be reassigned first.
      </div>
    </Drawer>
  )
}

/**
 * The company's Functions list (e.g. Foreign Inbound, Accounts Payable).
 * Each person picks their function(s) from this list in the People card.
 */
export default function CompanyFunctions(p: Props) {
  const { canManage } = p
  const { flash, node } = useToast()
  const m = useFunctions(p, flash)
  const [shut, setShut] = useState(false)
  return (
    <>
      {node}
      <Panel
        title={counted('FUNCTIONS', m.fns.length, m.why)}
        right={
          <div style={{ display: 'flex', gap: 8 }}>
            {canManage && !shut && (
              <Btn small onClick={() => m.start(null)}>
                + NEW FUNCTION
              </Btn>
            )}
            <Btn small variant="ghost" color={C.muted} onClick={() => setShut(v => !v)} aria-expanded={!shut}>
              {shut ? 'SHOW' : 'HIDE'}
            </Btn>
          </div>
        }
      >
        {!shut && <FnList m={m} canManage={canManage} />}
      </Panel>
      <NameDrawer m={m} />
      <DeleteDrawer m={m} />
    </>
  )
}
