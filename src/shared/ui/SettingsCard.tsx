'use client'
// A card of the settings: opens and closes from its heading. It starts closed on every visit, like every card
// (docs/adr/0066). `/settings?open=<id>` opens a card and goes to it (links, search, old addresses).
// A card can hold groups (`inside`), which open and close the same way; the address of a group opens its card too.
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { useSearchParams } from 'next/navigation'
import { PlusBox } from './Collapse'
import { Sign, type SignName } from './Sign'

const OpenNow = createContext<Set<string> | null>(null)
/** Around the cards of one page: a card that is drawn anew for another organization stays open. Gone with the page. */
export function SettingsVisit({ children }: { children: ReactNode }) {
  const [now] = useState(() => new Set<string>())
  return <OpenNow.Provider value={now}>{children}</OpenNow.Provider>
}

function useOpenCard(id: string, at: { current: HTMLElement | null }, holds?: string[]) {
  const wanted = useSearchParams()?.get('open')
  const asked = wanted === id
  // the group itself goes to its place and clears the address, once it is drawn
  const around = !!wanted && !!holds?.includes(wanted)
  const visit = useContext(OpenNow)
  const [open, setOpen] = useState(() => !!visit?.has(id))
  useEffect(() => {
    if (!asked) return
    setOpen(true)
    at.current?.scrollIntoView?.({ block: 'start' })
    // the address asks once: a card closed later stays closed after a reload
    const url = new URL(window.location.href)
    url.searchParams.delete('open')
    window.history.replaceState(null, '', url)
  }, [asked, at])
  useEffect(() => {
    if (around) setOpen(true)
  }, [around])
  useEffect(() => {
    if (open) visit?.add(id)
    else visit?.delete(id)
  }, [id, open, visit])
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
/** Around the groups in a card: two in a row, one on a small screen */
export const SettingsGroups = ({ children }: { children: ReactNode }) => (
  <div className="byk-set2-groups">{children}</div>
)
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
  /** The ids of the groups in this card */
  holds?: string[]
  /** A group in a card */
  inside?: boolean
}
export function SettingsCard({ id, title, icon, children, holds, inside }: Props) {
  const at = useRef<HTMLElement>(null)
  const body = useId()
  const { open, flip } = useOpenCard(id, at, holds)
  // made when it is first opened, then kept: closing a card does not lose what was typed in it
  const [made, setMade] = useState(open)
  useEffect(() => {
    if (open) setMade(true)
  }, [open])
  return (
    <section ref={at} style={{ ...frame, ...(inside && { marginBottom: 0 }) }}>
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
