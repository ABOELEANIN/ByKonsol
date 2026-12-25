import { useState } from 'react'
import type { View } from '@/shared/lib/listRows'
import { Btn, C, Input } from '../kit'
import { useViews } from './useViews'

type Now = Omit<View, 'name'>

function Saved({ views, use, drop }: { views: View[]; use: (v: Now) => void; drop: (name: string) => void }) {
  if (!views.length) return <span style={{ color: C.faint, fontSize: 12 }}>No saved views yet.</span>
  return (
    <>
      {views.map(v => (
        <span key={v.name} style={{ display: 'inline-flex', gap: 2 }}>
          <Btn small variant="ghost" onClick={() => use(v)}>
            <span translate="no">{v.name}</span>
          </Btn>
          <Btn small variant="ghost" onClick={() => drop(v.name)} title="Delete this view">
            DELETE
          </Btn>
        </span>
      ))}
    </>
  )
}

/** VIEWS: what is searched and the order, kept under a name in the account of the person */
export function ListViews({ list, now, use }: { list: string; now: Now; use: (v: Now) => void }) {
  const m = useViews(list)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const toggle = () => {
    if (!open) void m.read()
    setOpen(!open)
  }
  const save = async () => {
    await m.add({ name: name.trim(), find: now.find, sort: now.sort })
    setName('')
  }
  return (
    <>
      <Btn small variant="ghost" onClick={toggle} expanded={open}>
        VIEWS
      </Btn>
      {open && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', flexBasis: '100%' }}>
          {m.views && <Saved views={m.views} use={use} drop={n => void m.drop(n)} />}
          <Input
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Name of the view"
            aria-label="Name of the view"
            maxLength={60}
            style={{ width: 170 }}
          />
          <Btn small disabled={!name.trim() || !m.views} onClick={() => void save()}>
            SAVE VIEW
          </Btn>
          {m.why && (
            <span role="alert" style={{ color: C.red, fontSize: 12 }}>
              {m.why}
            </span>
          )}
        </div>
      )}
    </>
  )
}
