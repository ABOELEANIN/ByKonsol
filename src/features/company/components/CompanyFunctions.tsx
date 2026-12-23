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

/**
 * The company's Functions list (e.g. Foreign Inbound, Accounts Payable).
 * Each person picks their function(s) from this list in the People card.
 */
export default function CompanyFunctions({
  companyId,
  people,
  canManage,
  onChanged,
}: {
  companyId: string
  people: { id: string; function_ids: string[] }[]
  canManage: boolean
  onChanged?: () => void
}) {
  const supabase = createClient()
  const { flash, node } = useToast()
  const [fns, setFns] = useState<Fn[]>([])
  const [loading, setLoading] = useState(true)
  const [why, setWhy] = useState('')
  const latest = useLatest()
  const [open, setOpen] = useState(false)
  const [edit, setEdit] = useState<Fn | null>(null)
  const [name, setName] = useState('')
  const [del, setDel] = useState<Fn | null>(null)
  const [busy, setBusy] = useState(false)
  const [shut, setShut] = useState(false)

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

  const holders = (id: string) => people.filter(p => p.function_ids.includes(id)).length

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

  return (
    <>
      {node}
      <Panel
        title={counted('FUNCTIONS', fns.length, why)}
        right={
          <div style={{ display: 'flex', gap: 8 }}>
            {canManage && !shut && (
              <Btn
                small
                onClick={() => {
                  setEdit(null)
                  setName('')
                  setOpen(true)
                }}
              >
                + NEW FUNCTION
              </Btn>
            )}
            <Btn small variant="ghost" color={C.muted} onClick={() => setShut(v => !v)} aria-expanded={!shut}>
              {shut ? 'SHOW' : 'HIDE'}
            </Btn>
          </div>
        }
      >
        {shut ? null : loading ? (
          <Waiting why={why} again={load} />
        ) : fns.length === 0 ? (
          <Empty>NO FUNCTIONS YET</Empty>
        ) : (
          <div>
            {fns.map(f => {
              const n = holders(f.id)
              return (
                <div
                  key={f.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '8px 16px',
                    borderBottom: `1px solid ${C.border}`,
                  }}
                >
                  <span style={{ fontFamily: exo, fontWeight: 600, fontSize: 14, color: C.text, flex: 1 }}>
                    {f.name}
                  </span>
                  <span style={{ fontFamily: mono, fontSize: 12, color: C.muted, letterSpacing: '0.03em' }}>
                    {n} {n === 1 ? 'PERSON' : 'PEOPLE'}
                  </span>
                  {canManage && (
                    <>
                      <Btn
                        small
                        variant="ghost"
                        color={C.sec}
                        onClick={() => {
                          setEdit(f)
                          setName(f.name)
                          setOpen(true)
                        }}
                      >
                        RENAME
                      </Btn>
                      <Btn small variant="ghost" color={C.red} onClick={() => setDel(f)}>
                        DELETE
                      </Btn>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </Panel>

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
          {del && holders(del.id) > 0
            ? `${holders(del.id)} ${holders(del.id) === 1 ? 'person holds' : 'people hold'} this function. It will be taken off them.`
            : 'Nobody holds this function.'}{' '}
          Steps assigned to this function must be reassigned first.
        </div>
      </Drawer>
    </>
  )
}
