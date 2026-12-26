'use client'
import type { LandingContent } from '@/components/landing/content'
import type { WebsiteModel } from '../../../hooks/useWebsiteEditor'
import { samePage } from '../../../lib/pageHistory'
import { BrowserTab } from './BrowserTab'

const PRESETS: { name: string; theme: LandingContent['theme'] }[] = [
  { name: 'ByKONSOL', theme: { bg: '#04111A', a1: '#129AF1', a2: '#4754E8', a3: '#8844F5' } },
  { name: 'Harbour', theme: { bg: '#04101A', a1: '#2DD4BF', a2: '#0EA5E9', a3: '#4754E8' } },
  { name: 'Container yard', theme: { bg: '#0D0A07', a1: '#F59E0B', a2: '#F97316', a3: '#EF4444' } },
  { name: 'Customs green', theme: { bg: '#050C08', a1: '#4ADE80', a2: '#22C55E', a3: '#14B8A6' } },
]

const COLOURS = [
  ['bg', 'Background'],
  ['a1', 'Main accent'],
  ['a2', 'Second accent'],
  ['a3', 'Third accent'],
] as const

/** Colours, the address for demo requests, the browser tab, and the original design. */
export function StylePanel({ m, close }: { m: WebsiteModel; close: () => void }) {
  const { c, set } = m
  return (
    <div className="we-panel" role="dialog" aria-label="Style and settings">
      <h3>Colours</h3>
      <div className="we-presets">
        {PRESETS.map(p => (
          <button
            key={p.name}
            type="button"
            className={samePage(p.theme, c.theme) ? 'on' : ''}
            onClick={() => set(x => ({ ...x, theme: p.theme }))}
          >
            <span className="we-chips" style={{ background: p.theme.bg }}>
              {[p.theme.a1, p.theme.a2, p.theme.a3].map(col => (
                <i key={col} style={{ background: col }} />
              ))}
            </span>
            {p.name}
          </button>
        ))}
      </div>
      <div className="we-colors">
        {COLOURS.map(([k, label]) => (
          <label key={k}>
            <input
              type="color"
              value={c.theme[k]}
              onChange={e => {
                const v = e.target.value
                set(x => ({ ...x, theme: { ...x.theme, [k]: v } }))
              }}
            />
            {label}
          </label>
        ))}
      </div>
      <h3>Contact</h3>
      <label className="we-field">
        Email that receives demo requests
        <input
          type="email"
          value={c.contact.email}
          onChange={e => {
            const v = e.target.value
            set(x => ({ ...x, contact: { email: v } }))
          }}
        />
      </label>
      <BrowserTab m={m} />
      <h3>Start over</h3>
      <button type="button" className="we-quiet" onClick={() => m.resetToOriginal() && close()}>
        Restore the original design
      </button>
    </div>
  )
}
