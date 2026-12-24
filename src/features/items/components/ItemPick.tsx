'use client'

import { useState, useEffect, useRef } from 'react'
import { bomItemSearch } from '../data/items'
import { mono, C, exo, Badge } from '@/shared/ui/kit'
import { useListKeys } from '@/shared/ui/useListKeys'
import { unread } from '@/shared/lib/answers'
import { itemDisplayName } from '@/shared/lib/itemName'
import { KIND_COLOR, lab } from './recipesShared'
import type { Any } from './recipesShared'
import type { Db } from '@/infra/supabase/types'

/** A field that finds a good or service by its code or words. */
export function ItemPick({
  supabase,
  tenant,
  value,
  onPick,
  disabled,
  madeOnly,
}: {
  supabase: Db
  tenant: string | null
  value: string
  onPick: (it: Any) => void
  disabled?: boolean
  madeOnly?: boolean
}) {
  const [q, setQ] = useState(value)
  const [hits, setHits] = useState<Any[]>([])
  const [show, setShow] = useState(false)
  const [why, setWhy] = useState('')
  const chosen = useRef(value)
  chosen.current = value
  useEffect(() => {
    setQ(value)
  }, [value])
  useEffect(() => {
    if (!show || q.trim().length < 2) {
      setHits([])
      setWhy('')
      return
    }
    let live = true // a later letter was typed: an older answer is not shown any more
    const t = setTimeout(async () => {
      const { data, error } = await bomItemSearch(supabase, { p_tenant: tenant, p_q: q.trim(), p_limit: 12 })
      if (!live) return
      setWhy(unread({ error }))
      setHits(((data || []) as Any[]).filter(h => !madeOnly || h.is_manufacturable))
    }, 250)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [q, show, supabase, tenant, madeOnly])
  const listed = show ? hits : []
  const pick = (h: Any) => {
    onPick(h)
    setQ(h.item_code)
    setShow(false)
    keys.setOn(-1)
  }
  const keys = useListKeys(listed, pick, () => setShow(false))
  return (
    <div style={{ position: 'relative' }}>
      <input
        value={q}
        disabled={disabled}
        onChange={e => {
          setQ(e.target.value)
          setShow(true)
          keys.setOn(-1)
        }}
        onFocus={() => setShow(true)}
        onBlur={() =>
          setTimeout(() => {
            setShow(false)
            setQ(chosen.current) // words that were not picked from the list are not what is saved
          }, 200)
        }
        placeholder="Code or words…"
        autoComplete="off"
        {...keys.field}
        style={{
          fontFamily: mono,
          fontSize: 13,
          minWidth: 150,
          width: '100%',
          padding: '7px 9px',
          borderRadius: 6,
          border: `1px solid ${C.border}`,
          background: 'transparent',
          color: C.text,
          outline: 'none',
        }}
      />
      {show && why && (
        <div role="alert" style={{ fontSize: 11, color: C.red }}>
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
            top: '100%',
            left: 0,
            minWidth: 380,
            maxHeight: 260,
            overflow: 'auto',
            background: C.surface,
            border: `1px solid ${C.border}`,
            borderRadius: 6,
            boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
          }}
        >
          {listed.map((h, i) => (
            <div
              key={h.item_code}
              id={`${keys.id}-${i}`}
              role="option"
              aria-selected={i === keys.on}
              ref={i === keys.on ? el => el?.scrollIntoView({ block: 'nearest' }) : undefined}
              onMouseDown={() => pick(h)}
              style={{
                padding: '6px 10px',
                cursor: 'pointer',
                background: i === keys.on ? `${C.blue}18` : undefined,
                borderBottom: `1px solid ${C.border}`,
                display: 'flex',
                gap: 8,
                alignItems: 'center',
              }}
            >
              <span style={{ fontFamily: mono, color: C.text, fontSize: 12 }}>{h.item_code}</span>
              <span
                style={{
                  fontFamily: exo,
                  color: C.sec,
                  fontSize: 12,
                  flex: 1,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {itemDisplayName(h)}
              </span>
              <Badge color={KIND_COLOR[h.kind] || C.muted}>{h.type_code}</Badge>
              {h.has_recipe && <span style={{ ...lab, color: '#22C55E' }}>HAS BILL OF MATERIAL</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
