'use client'
// ISO 4217 currency picker (ISO work, 15 Dec 2026): lists Master Data currencies; the database only accepts these codes.
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { currencies } from '@/shared/data/reference'
import { rowsOf, unread } from '@/shared/lib/answers'

type Cur = { code: string; name: string }
const COMMON = ['EGP', 'USD', 'EUR', 'GBP', 'CNY', 'TRY', 'AED', 'SAR', 'CHF', 'JPY']
let cache: Cur[] | null = null

export default function CurrencySelect({
  value,
  onChange,
  style,
}: {
  value: string
  onChange: (code: string) => void
  style?: React.CSSProperties
}) {
  const [list, setList] = useState<Cur[]>(cache || [])
  const [why, setWhy] = useState('')
  const load = useCallback(async () => {
    if (!cache) {
      const answer = await currencies(createClient())
      setWhy(unread(answer))
      if (answer.error) return // not kept: read again when the list is opened
      cache = rowsOf<{ code: string; name: string | null }>(answer.data).map(c => ({
        code: String(c.code).trim(),
        name: c.name || '',
      }))
    }
    setList(cache)
  }, [])
  useEffect(() => {
    void load()
  }, [load])
  const common = COMMON.map(c => list.find(x => x.code === c)).filter(Boolean) as Cur[]
  const rest = list.filter(x => !COMMON.includes(x.code))
  const known = !value || list.some(x => x.code === value)
  return (
    <select
      aria-label="Currency"
      value={value || ''}
      onChange={e => onChange(e.target.value)}
      onFocus={() => list.length === 0 && void load()}
      style={style}
    >
      <option value="">Select…</option>
      {why && <option disabled>{why}</option>}
      {!known && <option value={value}>{value}</option>}
      {common.length > 0 && (
        <optgroup label="Common">
          {common.map(c => (
            <option key={c.code} value={c.code}>
              {c.code} · {c.name}
            </option>
          ))}
        </optgroup>
      )}
      <optgroup label="All currencies (ISO 4217)">
        {rest.map(c => (
          <option key={c.code} value={c.code}>
            {c.code} · {c.name}
          </option>
        ))}
      </optgroup>
    </select>
  )
}
