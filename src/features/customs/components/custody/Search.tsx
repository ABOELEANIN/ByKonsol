'use client'
import { searchCustodyList } from '../../data/customs'
import { useEffect, useRef, useState } from 'react'
import { C, Input, exo } from '@/shared/ui/kit'
import { useListKeys } from '@/shared/ui/useListKeys'
import type { Db } from '@/infra/supabase/types'
import { rowsOf, unread } from '@/shared/lib/answers'

/** One search hit: an item or a partner. */
type Hit = {
  item_code: string
  name: string
  base_uom?: string | null
  country_code?: string | null
  has_recipe?: boolean | null
  partner_uid?: string
}

export function Search({
  rpc,
  supabase,
  value,
  onPick,
  onType,
  placeholder,
  render,
  keyOf,
  disabled,
}: {
  rpc: string
  supabase: Db
  value: string
  onPick: (h: Hit) => void
  /** Called when the text no longer is what was picked */
  onType?: (text: string) => void
  placeholder?: string
  render: (h: Hit) => string
  keyOf: (h: Hit) => string
  disabled?: boolean
}) {
  const [q, setQ] = useState(value || '')
  const [hits, setHits] = useState<Hit[]>([])
  const [why, setWhy] = useState('')
  const [show, setShow] = useState(false)
  const typed = useRef(false) // the text was typed, not picked: an emptied choice does not wipe it
  useEffect(() => {
    if (value || !typed.current) setQ(value || '')
  }, [value])
  useEffect(() => {
    if (!show || q.trim().length < 2) {
      setHits([])
      return
    }
    let late = false
    const t = setTimeout(async () => {
      const answer = await searchCustodyList(supabase, rpc, q.trim())
      if (late) return
      setWhy(unread(answer))
      setHits(rowsOf<Hit>(answer.data))
    }, 250)
    return () => {
      late = true
      clearTimeout(t)
    }
  }, [q, show, supabase, rpc])
  const listed = show ? hits : []
  const pick = (h: Hit) => {
    typed.current = false
    onPick(h)
    setQ(keyOf(h))
    setShow(false)
    keys.setOn(-1)
  }
  const keys = useListKeys(listed, pick, () => setShow(false))
  return (
    <div style={{ position: 'relative' }}>
      <Input
        value={q}
        placeholder={placeholder}
        onChange={e => {
          typed.current = true
          setQ(e.target.value)
          setShow(true)
          keys.setOn(-1)
          onType?.(e.target.value)
        }}
        onFocus={() => setShow(true)}
        onBlur={() => setTimeout(() => setShow(false), 200)}
        disabled={disabled}
        autoComplete="off"
        {...keys.field}
      />
      {show && why && (
        <div role="alert" style={{ fontFamily: exo, fontSize: 12, color: C.red }}>
          {why}
        </div>
      )}
      {listed.length > 0 && (
        <div
          id={keys.id}
          role="listbox"
          style={{
            position: 'absolute',
            zIndex: 30,
            left: 0,
            right: 0,
            top: '100%',
            marginTop: 2,
            background: C.bg,
            border: `1px solid ${C.border}`,
            borderRadius: 6,
            maxHeight: 260,
            overflowY: 'auto',
          }}
        >
          {listed.map((h, i) => (
            <div
              key={keyOf(h)}
              id={`${keys.id}-${i}`}
              role="option"
              aria-selected={i === keys.on}
              ref={i === keys.on ? el => el?.scrollIntoView({ block: 'nearest' }) : undefined}
              onMouseDown={() => pick(h)}
              style={{
                padding: '6px 10px',
                cursor: 'pointer',
                background: i === keys.on ? `${C.blue}18` : undefined,
                fontFamily: exo,
                fontSize: 12,
                color: C.text,
                borderBottom: `1px solid ${C.border}`,
              }}
            >
              {render(h)}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
