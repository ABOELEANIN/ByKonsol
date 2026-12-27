'use client'
import { useRouter } from 'next/navigation'
import { useState, type ReactNode } from 'react'
import { errorText } from '@/shared/lib/format'
import { CollapseCard } from '@/shared/ui/Collapse'
import { Btn } from '@/shared/ui/kit'
import { font } from './look'

type Answer = { data: unknown; error: { message: string; code?: string } | null }

/** A card of a shipment that shows what is saved, and boxes to change it. Saving gives back what is saved now. */
export function EditCard<T, F extends Record<string, string>>({
  id,
  title,
  note,
  first,
  formOf,
  view,
  boxes,
  save,
  open = () => 'EDIT',
  may = true,
}: {
  id: string
  title: string
  note: string
  first: T
  formOf: (saved: T) => F
  view: (saved: T) => ReactNode
  boxes: (form: F, set: (key: keyof F, value: string) => void) => ReactNode
  save: (form: F) => PromiseLike<Answer>
  /** The button that opens the boxes; none of it for somebody who may only read */
  open?: (saved: T) => string
  may?: boolean
}) {
  const router = useRouter()
  const [saved, setSaved] = useState(first)
  const [form, setForm] = useState<F | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function send() {
    if (!form) return
    setBusy(true)
    setError('')
    const { data, error: err } = await save(form)
    setBusy(false)
    if (err) {
      setError(err.code === '42501' ? 'You cannot change this shipment' : errorText(err))
      return
    }
    setSaved(data as T)
    setForm(null)
    router.refresh()
  }

  return (
    <CollapseCard
      id={id}
      style={{ borderInlineStart: '3px solid #0EA5E9', padding: '20px 24px', marginBottom: 20 }}
      headerStyle={{ marginBottom: 14 }}
      header={
        <div
          style={{ fontFamily: font, fontWeight: 700, fontSize: 13, color: 'var(--byk-text)', letterSpacing: '0.03em' }}
        >
          {title}
        </div>
      }
    >
      {form ? boxes(form, (k, v) => setForm(f => f && { ...f, [k]: v })) : view(saved)}
      <div style={{ fontFamily: font, fontSize: 12, color: 'var(--byk-dim)', margin: '14px 0 12px' }}>{note}</div>
      {error && (
        <div role="alert" style={{ fontFamily: font, fontSize: 13, color: '#EF4444', marginBottom: 12 }}>
          {error}
        </div>
      )}
      <div style={{ display: 'flex', gap: 10 }}>
        {form ? (
          <>
            <Btn onClick={send} disabled={busy}>
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
            <Btn variant="ghost" onClick={() => setForm(null)} disabled={busy}>
              CANCEL
            </Btn>
          </>
        ) : (
          may && (
            <Btn variant="ghost" onClick={() => setForm(formOf(saved))}>
              {open(saved)}
            </Btn>
          )
        )}
      </div>
    </CollapseCard>
  )
}
