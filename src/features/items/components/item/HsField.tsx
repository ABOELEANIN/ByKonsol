'use client'
import { useEffect, useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { C, Field, Input, exo, mono } from '@/shared/ui/kit'
import { hsSearch } from '../../data/items'
import { s } from '../../lib/itemForm'
import type { ItemForm } from './ItemFields'
import { press } from '@/shared/ui/press'

/** The HS code, typed or found in the HS list by words */
export function HsField({ f, row, w, up, supabase }: ItemForm & { supabase: Db }) {
  const [hsQ, setHsQ] = useState('')
  const [hsList, setHsList] = useState<{ code: string; description: string }[]>([])
  useEffect(() => {
    if (hsQ.trim().length < 3) {
      setHsList([])
      return
    }
    let live = true
    const t = setTimeout(async () => {
      const { data } = await hsSearch(supabase, { p_q: hsQ.trim() })
      if (live) setHsList(data || [])
    }, 300)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [hsQ, supabase])
  return (
    <Field label="HS CODE">
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <Input
          value={s(f.hs_code)}
          disabled={!w}
          style={{ width: 170, fontFamily: mono }}
          onChange={e => {
            up({ hs_code: e.target.value })
            setHsQ(e.target.value)
          }}
          placeholder="10 digits"
        />
        {w && (
          <Input
            value={hsQ}
            onChange={e => setHsQ(e.target.value)}
            placeholder="…or search the HS list by words"
            style={{ flex: 1 }}
          />
        )}
      </div>
      {row?.hs_desc && s(f.hs_code) === s(row.hs_code) && (
        <div style={{ fontFamily: exo, fontSize: 12, color: C.faint, marginTop: 4 }}>{row.hs_desc}</div>
      )}
      {hsList.length > 0 && (
        <div
          style={{ border: `1px solid ${C.border}`, borderRadius: 6, marginTop: 6, maxHeight: 180, overflow: 'auto' }}
        >
          {hsList.map(h => (
            <div
              key={h.code}
              {...press(() => {
                up({ hs_code: h.code })
                setHsList([])
                setHsQ('')
              })}
              style={{
                padding: '6px 10px',
                cursor: 'pointer',
                fontFamily: exo,
                fontSize: 12,
                color: C.sec,
                borderBottom: `1px solid ${C.border}`,
              }}
            >
              <span style={{ fontFamily: mono, color: C.text, marginInlineEnd: 8 }}>{h.code}</span>
              {h.description}
            </div>
          ))}
        </div>
      )}
    </Field>
  )
}
