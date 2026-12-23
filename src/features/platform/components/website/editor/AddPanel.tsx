'use client'
import type { SectionType } from '@/components/landing/content'
import type { WebsiteModel } from '../../../hooks/useWebsiteEditor'
import { withSection } from '../../../lib/pageHistory'

const SECTION_TYPES: { type: SectionType; name: string; hint: string }[] = [
  { type: 'modules', name: 'Cards with bullet points', hint: 'Like the four flows' },
  { type: 'zones', name: 'Row of short codes', hint: 'Like the customs zones' },
  { type: 'features', name: 'Cards with icons', hint: 'Like the platform benefits' },
  { type: 'cta', name: 'Closing call to action', hint: 'Headline and two buttons' },
]

/** The kinds of section that can be added to the page. */
export function AddPanel({ m, close }: { m: WebsiteModel; close: () => void }) {
  const add = (type: SectionType) => {
    const { page, id } = withSection(m.c, type)
    m.set(() => page)
    close()
    setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
  }
  return (
    <div className="we-panel" role="dialog" aria-label="Add a section">
      <h3>Add a section to the end of the page</h3>
      <div className="we-types">
        {SECTION_TYPES.map(t => (
          <button key={t.type} type="button" onClick={() => add(t.type)}>
            <strong>{t.name}</strong>
            <span>{t.hint}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
