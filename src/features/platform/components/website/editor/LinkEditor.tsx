'use client'
import { useEffect, useRef, useState } from 'react'
import type { LandingContent, Link } from '@/components/landing/content'
import { linkHref, linkKind, webAddress } from '../../../lib/pageHistory'

export type LinkEdit = {
  get: (c: LandingContent) => Link
  put: (c: LandingContent, l: Link) => LandingContent
  x: number
  y: number
}
type Props = { at: LinkEdit; c: LandingContent; onClose: () => void; onSave: (l: Link) => void }

/** Where a button of the page leads, asked beside that button. */
export function LinkEditor({ at, c, onClose, onSave }: Props) {
  const cur = at.get(c)
  // a button may lead to a section that is hidden now: it stays in the list, or another one would look chosen
  const sections = c.sections.filter(s => s.show || cur.href === `#${s.id}`)
  const [label, setLabel] = useState(cur.label)
  const [kind, setKind] = useState(linkKind(cur.href))
  const [section, setSection] = useState(cur.href.startsWith('#') ? cur.href.slice(1) : sections[0]?.id || '')
  const [web, setWeb] = useState(linkKind(cur.href) === 'web' ? cur.href : 'https://')
  const first = useRef<HTMLInputElement>(null)
  useEffect(() => {
    first.current?.focus()
    first.current?.select()
  }, [])
  const ok = label.trim() && (kind !== 'web' || webAddress(web))
  const apply = () => onSave({ label: label.trim(), href: linkHref(kind, { email: c.contact.email, section, web }) })
  return (
    <div className="we-pop" role="dialog" aria-label="Edit button" style={{ left: Math.max(8, at.x), top: at.y }}>
      <label className="we-field">
        Button text
        <input
          ref={first}
          value={label}
          onChange={e => setLabel(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && ok) apply()
          }}
        />
      </label>
      <fieldset>
        <legend>When clicked, go to</legend>
        <label>
          <input type="radio" name="dest" checked={kind === 'login'} onChange={() => setKind('login')} /> The sign-in
          page
        </label>
        <label>
          <input type="radio" name="dest" checked={kind === 'email'} onChange={() => setKind('email')} /> A demo-request
          email to {c.contact.email}
        </label>
        <label>
          <input type="radio" name="dest" checked={kind === 'section'} onChange={() => setKind('section')} /> A section
          of this page
        </label>
        {kind === 'section' && (
          <select aria-label="Section" value={section} onChange={e => setSection(e.target.value)}>
            {sections.map(s => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
        )}
        <label>
          <input type="radio" name="dest" checked={kind === 'web'} onChange={() => setKind('web')} /> Another web page
        </label>
        {kind === 'web' && (
          <input aria-label="Web address" value={web} onChange={e => setWeb(e.target.value)} placeholder="https://…" />
        )}
      </fieldset>
      <div className="we-pop-actions">
        <button type="button" className="we-quiet" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="we-primary" disabled={!ok} onClick={apply}>
          Apply
        </button>
      </div>
    </div>
  )
}
