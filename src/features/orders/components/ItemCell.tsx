'use client'
// Order line item picker: links a PO/SO line to the company's item master, and creates a missing item in place.
// rpc fn_order_item_search / fn_order_item_create / fn_item_meta. Added 2026-12-15 (thread "Link PO and SO lines to items").
import { useId, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { C, mono } from '@/shared/ui/kit'
import { useItemLookup } from '../hooks/useItemLookup'
import {
  fromItem,
  markMissing,
  newItemOf,
  type Hit,
  type ItemLine,
  type LinePatch,
  type NewItem,
} from '../lib/itemRules'
import { HitList } from './item/HitList'
import { NewItemForm } from './item/NewItemForm'

const small: React.CSSProperties = {
  fontFamily: mono,
  fontSize: 10,
  letterSpacing: '0.03em',
  marginTop: 3,
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  whiteSpace: 'nowrap',
}

export default function ItemCell({
  kind,
  company,
  line,
  uoms,
  onPatch,
  style,
}: {
  kind: 'PO' | 'SO'
  company: string
  uoms: { code: string; name?: string }[]
  line: ItemLine
  onPatch: (p: LinePatch) => void
  style: React.CSSProperties
}) {
  const supabase = useRef(createClient()).current
  const inRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [box, setBox] = useState<{ left: number; top: number; width: number } | null>(null)
  const [on, setOn] = useState(-1) // the line of the list that the arrow keys are on
  const listId = useId()
  const [adding, setAdding] = useState<NewItem | null>(null)
  const code = line.item_code || ''
  const { hits, state, setLinked } = useItemLookup(supabase, company, code)

  const listed = open && !!box && hits.length > 0
  const show = () => {
    place()
    setOpen(true)
    setOn(-1)
  }
  const place = () => {
    const r = inRef.current?.getBoundingClientRect()
    if (r) setBox({ left: r.left, top: r.bottom + 2, width: Math.max(r.width, 360) })
  }
  const pick = (h: Hit) => {
    onPatch(fromItem(h, uoms))
    setOpen(false)
    setLinked()
    markMissing(h.item_code, false)
  }

  return (
    <div style={{ minWidth: 170 }}>
      <input
        ref={inRef}
        aria-label="Goods/service code"
        value={code}
        autoComplete="off"
        placeholder="Search goods & services…"
        onChange={e => {
          onPatch({ item_code: e.target.value })
          show()
        }}
        onFocus={show}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={listed}
        aria-controls={listed ? listId : undefined}
        aria-activedescendant={listed && hits[on] ? `${listId}-${on}` : undefined}
        onKeyDown={e => {
          const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
          if (e.key === 'Escape' && listed) e.stopPropagation()
          if (e.key === 'Escape') setOpen(false)
          else if (step && listed) setOn(Math.max(0, Math.min(on + step, hits.length - 1)))
          else if (e.key === 'Enter' && listed && hits[on]) pick(hits[on])
          else return
          e.preventDefault()
        }}
        onBlur={() => setTimeout(() => setOpen(false), 180)}
        style={style}
      />
      {code.trim() && company && (
        <div style={small}>
          {state === 'linked' && <span style={{ color: C.green }}>✓ IN GOODS &amp; SERVICES</span>}
          {state === 'checking' && <span style={{ color: C.faint }}>…</span>}
          {state === 'missing' && (
            <>
              <span style={{ color: C.amber }}>NOT IN GOODS &amp; SERVICES</span>
              <button
                type="button"
                onClick={() => setAdding(newItemOf(kind, line))}
                style={{
                  background: 'transparent',
                  border: `1px solid ${C.blue}66`,
                  color: C.blue,
                  borderRadius: 3,
                  padding: '1px 6px',
                  fontFamily: mono,
                  fontSize: 10,
                  cursor: 'pointer',
                }}
              >
                + NEW GOODS/SERVICE
              </button>
            </>
          )}
        </div>
      )}
      {listed && <HitList id={listId} on={on} hits={hits} box={box} onPick={pick} />}
      {adding && (
        <NewItemForm
          {...{ supabase, kind, company, uoms, style }}
          start={adding}
          onCreated={h => {
            pick(h)
            setAdding(null)
          }}
          onClose={() => setAdding(null)}
        />
      )}
    </div>
  )
}
