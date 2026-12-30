'use client'
// UN/LOCODE port picker (ISO work, 15 Dec 2026). Saves the 5-letter UN/LOCODE (e.g. EGALY); the database only
// accepts codes from Master Data (md.unl). Search by code, place name or country.
import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { unlocodeSearch } from '@/shared/data/reference'
import { rowsOf, unread } from '@/shared/lib/answers'
import { Input } from '@/shared/ui/kit'

export type Port = {
  code: string
  /** What people read instead of the code */
  shown?: string
  name: string
  country: string
  country_name: string
  /** What stands behind the name: sea, air, dry, or what the list of a page says about the place */
  kind: string
}
/** Looks for places: the words that were typed, and how many rows at most */
export type PortSearch = (q: string, limit: number) => Promise<{ list: Port[]; why: string }>

const box: React.CSSProperties = {
  background: 'var(--byk-bg)',
  border: '1px solid var(--byk-border)',
  borderRadius: 6,
  padding: '10px 14px',
  color: 'var(--byk-text)',
  fontFamily: "'Poppins',sans-serif",
  fontSize: 14,
  outline: 'none',
  width: '100%',
  boxSizing: 'border-box',
}
type Found = Omit<Port, 'kind'> & { seaport: boolean; airport: boolean; dryport: boolean }
const kindOf = (p: Found) => [p.seaport && 'SEA', p.airport && 'AIR', p.dryport && 'DRY'].filter(Boolean).join(' · ')

/** Every place of UN/LOCODE */
const everyPlace: PortSearch = async (q, limit) => {
  const answer = await unlocodeSearch(createClient(), { p_q: q, p_limit: limit })
  return { list: rowsOf<Found>(answer.data).map(p => ({ ...p, kind: kindOf(p) })), why: unread(answer) }
}

const titleOf = (p: Port) =>
  [p.shown || p.code, p.name && `${p.name} (${p.country_name || p.country})`].filter(Boolean).join(' · ')

type FoundProps = { list: Port[]; busy: boolean; none: string; value: string; onPick: (p: Port) => void }
function FoundList({ list, busy, none, value, onPick }: FoundProps) {
  return (
    <div
      role="listbox"
      style={{
        position: 'absolute',
        insetInlineStart: 0,
        insetInlineEnd: 0,
        top: 'calc(100% + 4px)',
        zIndex: 50,
        background: 'var(--byk-surface, var(--byk-bg))',
        border: '1px solid var(--byk-border)',
        borderRadius: 8,
        boxShadow: '0 12px 30px rgba(0,0,0,0.3)',
        maxHeight: 280,
        overflowY: 'auto',
      }}
    >
      {busy && !list.length && (
        <div style={{ padding: '10px 14px', color: 'var(--byk-dim)', fontSize: 13 }}>Searching…</div>
      )}
      {!busy && !list.length && (
        <div style={{ padding: '10px 14px', color: 'var(--byk-dim)', fontSize: 13 }}>{none}</div>
      )}
      {list.map(p => (
        <button
          type="button"
          key={p.code}
          role="option"
          aria-selected={p.code === value}
          onClick={() => onPick(p)}
          style={{
            display: 'flex',
            width: '100%',
            gap: 10,
            alignItems: 'baseline',
            textAlign: 'start',
            background: 'none',
            border: 'none',
            borderBottom: '1px solid var(--byk-border)',
            padding: '8px 14px',
            cursor: 'pointer',
            color: 'var(--byk-text)',
            fontFamily: "'Poppins',sans-serif",
          }}
        >
          <span style={{ fontFamily: 'monospace', fontSize: 12, color: 'var(--byk-dim)', minWidth: 52 }}>
            {p.shown || p.code}
          </span>
          <span style={{ flex: 1, fontSize: 14 }}>
            {p.name} <span style={{ color: 'var(--byk-dim)', fontSize: 12 }}>{p.country_name || p.country}</span>
          </span>
          <span style={{ fontSize: 11, color: 'var(--byk-dim)' }}>{p.kind}</span>
        </button>
      ))}
    </div>
  )
}

export default function PortPicker({
  value,
  onChange,
  placeholder,
  search = everyPlace,
}: {
  value: string
  onChange: (code: string) => void
  placeholder?: string
  /** Another list of places, which also answers before anything is typed. It has to stay the same function. */
  search?: PortSearch
}) {
  const least = search === everyPlace ? 2 : 0
  const [q, setQ] = useState('')
  const [label, setLabel] = useState('')
  const [list, setList] = useState<Port[]>([])
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  /** What an empty list says: nothing found, or why the search has no answer */
  const [none, setNone] = useState('')
  const wrap = useRef<HTMLDivElement>(null)

  // show the place name of a code that is already set
  useEffect(() => {
    let off = false
    if (!value) {
      setLabel('')
      return
    }
    search(value, 5).then(({ list: rows }) => {
      const p = rows.find(x => x.code === value)
      if (!off) setLabel(p ? titleOf(p) : value)
    })
    return () => {
      off = true
    }
  }, [value, search])

  useEffect(() => {
    const t = q.trim()
    if (!open || t.length < least) {
      setList([])
      return
    }
    let off = false
    setBusy(true)
    const h = setTimeout(async () => {
      const { list: rows, why } = await search(t, 20)
      if (!off) {
        setNone(why || 'No matching port in UN/LOCODE')
        setList(rows)
        setBusy(false)
      }
    }, 250)
    return () => {
      off = true
      clearTimeout(h)
    }
  }, [q, open, least, search])

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!wrap.current || wrap.current.contains(e.target as Node)) return
      setOpen(false)
      setQ('') // words that were typed but not picked are no port, so they do not stay in the box
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  const pick = (p: Port) => {
    onChange(p.code)
    setLabel(titleOf(p))
    setQ('')
    setOpen(false)
  }

  return (
    <div ref={wrap} style={{ position: 'relative' }}>
      {value && !open ? (
        <div style={{ ...box, display: 'flex', alignItems: 'center', gap: 8 }}>
          <span dir="auto" style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            {label || value}
          </span>
          <button
            type="button"
            onClick={() => {
              setOpen(true)
              setQ('')
            }}
            title="Change port"
            style={{ background: 'none', border: 'none', color: 'var(--byk-dim)', cursor: 'pointer', fontSize: 12 }}
          >
            Change
          </button>
          <button
            type="button"
            onClick={() => {
              onChange('')
              setLabel('')
            }}
            title="Clear"
            style={{ background: 'none', border: 'none', color: 'var(--byk-dim)', cursor: 'pointer', fontSize: 14 }}
          >
            ×
          </button>
        </div>
      ) : (
        <Input
          style={box}
          autoFocus={open}
          value={q}
          placeholder={placeholder || 'Search port, city or UN/LOCODE'}
          onFocus={() => setOpen(true)}
          onChange={e => {
            setQ(e.target.value)
            setOpen(true)
          }}
        />
      )}
      {open && q.trim().length >= least && (
        <FoundList list={list} busy={busy} none={none} value={value} onPick={pick} />
      )}
    </div>
  )
}
