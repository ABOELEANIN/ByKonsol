'use client'
import dynamic from 'next/dynamic'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { EditApi } from '@/components/landing/LandingView'
import { useWebsiteEditor } from '../../hooks/useWebsiteEditor'
import AssistantPanel from './AssistantPanel'
import { AddPanel } from './editor/AddPanel'
import { EditorBar, type PanelKey, type View } from './editor/EditorBar'
import { EDITOR_CSS } from './editor/editorCss'
import { LinkEditor, type LinkEdit } from './editor/LinkEditor'
import { StylePanel } from './editor/StylePanel'

// The page itself comes after the bar: it is as heavy as the rest of the editor
const LandingView = dynamic(() => import('@/components/landing/LandingView'), { ssr: false })

type Props = { initial: unknown; publishedAt: string | null; publishedBy: string | null }

/** The home page of the website, edited on the page itself. */
export default function WebsiteEditor({ initial, publishedAt, publishedBy }: Props) {
  const m = useWebsiteEditor(initial, publishedAt, publishedBy)
  const { c, set, note } = m
  const [view, setView] = useState<View>('desktop')
  const [panel, setPanel] = useState<PanelKey>(null)
  const [link, setLink] = useState<LinkEdit | null>(null)
  // one thing is open at a time: a panel or the window of a button
  const open = useCallback((p: PanelKey) => {
    setLink(null)
    setPanel(p)
  }, [])
  const close = () => open(null)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return
      if (e.key === 'Escape') open(null)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open])
  const edit: EditApi = useMemo(
    () => ({
      set,
      editLink: (get, put, r) => {
        setPanel(null)
        // beside the button, but never below the window
        const y = Math.max(8, Math.min(r.bottom + 8, window.innerHeight - 380))
        setLink({ get, put, x: Math.min(r.left, window.innerWidth - 360), y })
      },
    }),
    [set],
  )

  return (
    <div className="we">
      <style dangerouslySetInnerHTML={{ __html: EDITOR_CSS }} />
      <EditorBar m={m} view={view} setView={setView} panel={panel} open={open} />
      {note && (
        <div className={`we-note ${note.ok ? '' : 'bad'}`} role="status">
          {note.text}
        </div>
      )}
      {panel === 'style' && <StylePanel m={m} close={close} />}
      {panel === 'assistant' && <AssistantPanel flash={m.flash} />}
      {panel === 'add' && <AddPanel m={m} close={close} />}
      {link && (
        <LinkEditor
          key={`${link.x}-${link.y}`}
          at={link}
          c={c}
          onClose={close}
          onSave={l => {
            set(x => link.put(x, l))
            close()
          }}
        />
      )}
      <p className="we-help">
        Click any text to change it. Hover a card or section for its tools. Click a button to change its words or where
        it goes. Nothing changes on the website until you press Publish.
      </p>
      <div className={`we-stage ${view}`}>
        <div className="we-frame">
          <LandingView c={c} edit={edit} />
        </div>
      </div>
    </div>
  )
}
