'use client'
import { momentText } from '@/shared/lib/when'
import type { WebsiteModel } from '../../../hooks/useWebsiteEditor'

export type PanelKey = null | 'style' | 'add' | 'assistant'
export type View = 'desktop' | 'phone'
type Props = {
  m: WebsiteModel
  view: View
  setView: (v: View) => void
  panel: PanelKey
  open: (p: PanelKey) => void
}
const PANELS = [
  ['style', 'Style'],
  ['add', 'Add section'],
  ['assistant', 'Assistant'],
] as const

/** The tools above the page: preview width, undo, panels, discard and publish. */
export function EditorBar({ m, view, setView, panel, open }: Props) {
  const { live, dirty, busy } = m
  const when = live.at ? momentText(live.at, undefined, { dateStyle: 'medium', timeStyle: 'short' }) : null
  return (
    <div className="we-bar" role="toolbar" aria-label="Website editor">
      <div className="we-title">
        <strong>Website home page</strong>
        <span>
          {dirty
            ? 'Unpublished changes'
            : when
              ? `Published ${when}${live.by ? ` by ${live.by}` : ''}`
              : 'Showing the original design'}
        </span>
      </div>
      <div className="we-seg" role="group" aria-label="Preview width">
        <button type="button" aria-pressed={view === 'desktop'} onClick={() => setView('desktop')}>
          Desktop
        </button>
        <button type="button" aria-pressed={view === 'phone'} onClick={() => setView('phone')}>
          Phone
        </button>
      </div>
      <div className="we-group">
        <button type="button" onClick={m.undo} disabled={!m.canUndo} title="Undo (Ctrl+Z)">
          Undo
        </button>
        <button type="button" onClick={m.redo} disabled={!m.canRedo} title="Redo (Ctrl+Shift+Z)">
          Redo
        </button>
      </div>
      <div className="we-group">
        {PANELS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-expanded={panel === key}
            onClick={() => open(panel === key ? null : key)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="we-spacer" />
      <a className="we-link" href="/" target="_blank" rel="noopener noreferrer">
        View website
      </a>
      <button type="button" className="we-quiet" onClick={m.discard} disabled={!dirty}>
        Discard
      </button>
      <button type="button" className="we-primary" onClick={m.publish} disabled={!dirty || busy}>
        {busy ? 'Publishing…' : 'Publish'}
      </button>
    </div>
  )
}
