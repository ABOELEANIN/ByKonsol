'use client'
// A card of the settings: opens and closes from its heading. It starts closed on every visit, like every card
// (docs/adr/0066). `/settings?open=<id>` opens a card and goes to it (links, search, old addresses).
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useSearchParams } from 'next/navigation'
import { PlusBox } from './Collapse'
import { Sign, type SignName } from './Sign'

/** The open cards that were taken off the screen, and when. Another organization draws its cards anew at that moment. */
const leftOpen = new Map<string, number>()

function useOpenCard(id: string, at: { current: HTMLElement | null }) {
  const asked = useSearchParams()?.get('open') === id
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!asked) return
    setOpen(true)
    at.current?.scrollIntoView?.({ block: 'start' })
    // the address asks once: a card closed later stays closed after a reload
    const url = new URL(window.location.href)
    url.searchParams.delete('open')
    window.history.replaceState(null, '', url)
  }, [asked, at])
  const now = useRef(open)
  useEffect(() => {
    now.current = open
  }, [open])
  useEffect(() => {
    // drawn anew while the person works in it, not visited again: it stays open
    if (performance.now() - (leftOpen.get(id) ?? -Infinity) < 100) setOpen(true)
    leftOpen.delete(id)
    return () => void (now.current && leftOpen.set(id, performance.now()))
  }, [id])
  return { open, flip: () => setOpen(!open) }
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
