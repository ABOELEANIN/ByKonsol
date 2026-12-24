'use client'
// A card of the settings: opens and closes from its heading. On ALL SETTINGS the cards start closed, and the ones a person
// opened stay open in this browser. `/settings?open=<id>` opens a card and goes to it (links, search, old addresses).
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { PlusBox } from './Collapse'
import { Sign, type SignName } from './Sign'

const KEY = 'byk_settings_open'

function remembered(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(ids) ? ids.filter(id => typeof id === 'string') : []
  } catch {
    return []
  }
}
function remember(id: string, open: boolean) {
  const ids = remembered().filter(i => i !== id)
  try {
    localStorage.setItem(KEY, JSON.stringify(open ? [...ids, id] : ids))
  } catch {}
}

function useOpenCard(id: string, at: { current: HTMLElement | null }) {
  const inList = usePathname() === '/settings'
  const asked = useSearchParams()?.get('open') === id
  const [open, setOpen] = useState(!inList)
  useEffect(() => {
    if (inList) setOpen(remembered().includes(id))
  }, [id, inList])
  useEffect(() => {
    if (!asked) return
    setOpen(true)
    remember(id, true)
    at.current?.scrollIntoView?.({ block: 'start' })
    // the address asks once: a card closed later stays closed after a reload
    const url = new URL(window.location.href)
    url.searchParams.delete('open')
    window.history.replaceState(null, '', url)
  }, [asked, at, id])
  const flip = () => {
    setOpen(!open)
    if (inList) remember(id, !open)
  }
  return { open, flip }
}

const frame: CSSProperties = {
  marginBottom: 24,
  background: 'var(--byk-surface)',
  border: '1px solid var(--byk-border)',
  borderRadius: 10,
  overflow: 'hidden',
  minWidth: 0,
  scrollMarginTop: 16,
}
const heading: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  width: '100%',
  padding: '12px 20px',
  background: 'var(--byk-bg)',
  border: 'none',
  cursor: 'pointer',
  textAlign: 'start',
  fontFamily: "'Poppins',sans-serif",
  fontWeight: 700,
  fontSize: 13,
  color: 'var(--byk-sub)',
  letterSpacing: '0.03em',
}

type Props = {
  id: string
  title: string
  icon: SignName
  children: ReactNode
  /** Takes the whole width while it is open */
  wide?: boolean
}
export function SettingsCard({ id, title, icon, children, wide }: Props) {
  const at = useRef<HTMLElement>(null)
  const body = useId()
  const { open, flip } = useOpenCard(id, at)
  // made when it is first opened, then kept: closing a card does not lose what was typed in it
  const [made, setMade] = useState(open)
  useEffect(() => {
    if (open) setMade(true)
  }, [open])
  return (
    <section ref={at} style={{ ...frame, ...(wide && open && { gridColumn: '1 / -1' }) }}>
      <button type="button" aria-expanded={open} aria-controls={body} onClick={flip} style={heading}>
        <PlusBox open={open} />
        <Sign name={icon} size={20} />
        <span>{title}</span>
      </button>
      <div id={body} hidden={!open} style={{ borderTop: '1px solid var(--byk-border)' }}>
        {(open || made) && children}
      </div>
    </section>
  )
}
