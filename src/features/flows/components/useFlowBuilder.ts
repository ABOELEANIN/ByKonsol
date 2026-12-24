'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useToast } from '@/shared/ui/kit'
import { aiFieldsOf } from '../lib/flowVars'
import { compareDraft } from '../lib/flowCompare'
import {
  boxTitle,
  closedFolders,
  countIssues,
  drawnArrows,
  folderFrame,
  foldersByBox,
  mapFrame,
  mapItems,
  publishState,
} from '../lib/flowGraph'
import { AI_KINDS } from './flowShared'
import type { Ann, Diff, Drag, Kind, Pt, Slot, Snapshot, Step, WEdge, WNode } from './flowShared'
import { useCanvasActions } from './useCanvasActions'
import { useFlowData } from './useFlowData'
import { useFlowKeys } from './useFlowKeys'
import { useFlowLock } from './useFlowLock'
import { useFlowNotes } from './useFlowNotes'
import { useFlowPublish } from './useFlowPublish'
import { useFlowReplay } from './useFlowReplay'
import { useFlowUndo } from './useFlowUndo'
import { useFlowView } from './useFlowView'
import { useFullScreen } from './useFullScreen'

/** The windows of the editor: which one is open, and for what. */
function useFlowWindows() {
  const [adding, setAdding] = useState<{ kind: Kind; slot: Slot } | null>(null)
  const [editing, setEditing] = useState<WNode | null>(null)
  const [edgeEdit, setEdgeEdit] = useState<WEdge | null>(null)
  const [formFor, setFormFor] = useState<Step | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  const [testing, setTesting] = useState(false)
  const [picker, setPicker] = useState(false)
  const [inspect, setInspect] = useState<WNode | null>(null)
  const [showGallery, setShowGallery] = useState(false)
  const [showDescribe, setShowDescribe] = useState(false)
  const [showAi, setShowAi] = useState(false)
  return {
    ...{ adding, setAdding, editing, setEditing, edgeEdit, setEdgeEdit, formFor, setFormFor, showHistory },
    ...{ setShowHistory, testing, setTesting, picker, setPicker, inspect, setInspect, showGallery, setShowGallery },
    ...{ showDescribe, setShowDescribe, showAi, setShowAi },
  }
}

/** What the mouse is doing on the canvas, and the boxes that are chosen. */
function useFlowPointer() {
  const drag = useRef<Drag | null>(null)
  const [linkTo, setLinkTo] = useState<Pt | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [marquee, setMarquee] = useState<{ a: Pt; b: Pt } | null>(null)
  return { drag, linkTo, setLinkTo, hover, setHover, sel, setSel, marquee, setMarquee }
}

export function useFlowBuilder(props: { templateId: string; accent: string; onChanged?: () => void }) {
  const { templateId, onChanged } = props
  const supabase = createClient()
  const { flash, node: toast } = useToast()
  const windows = useFlowWindows()
  const pointer = useFlowPointer()
  const { sel, setSel } = pointer
  const data = useFlowData(supabase, templateId)
  const { nodes, edges, notes, steps, issues, load } = data
  const { lock, ro, takeOver } = useFlowLock({ supabase, templateId, load, flash })
  const history = useFlowUndo({
    ...{ supabase, templateId, ro, flash, load, onChanged },
    onSwapped() {
      setSel(new Set())
      windows.setEditing(null)
    },
  })
  const { setBusy, checkpoint, run } = history
  const { jump, centre, ...view } = useFlowView(nodes, data.loading)
  const sticky = useFlowNotes({ supabase, templateId, ro, flash, load, checkpoint, setNotes: data.setNotes, centre })
  const publishing = useFlowPublish({ supabase, templateId, nodes, setIssues: data.setIssues, flash, run })
  const replaying = useFlowReplay({ supabase, templateId, nodes, edges, flash })
  const [diff, setDiff] = useState<Diff | null>(null)

  const nodeById = (id: string) => nodes.find(n => n.id === id)
  const start = nodes.find(n => n.kind === 'START')
  const title = (n?: WNode | null) => boxTitle(n, steps)
  const groups = notes.filter(a => a.kind === 'GROUP')
  const stickies = notes.filter(a => a.kind === 'NOTE')
  const memberOf = useMemo(() => foldersByBox(notes), [notes])
  const gnodes = useMemo(() => closedFolders(notes, nodes), [notes, nodes])
  const anyNode = (id: string): WNode | undefined => (id.startsWith('g:') ? gnodes[id] : nodeById(id))
  const visible = nodes.filter(n => !memberOf[n.id]?.collapsed)

  const canvas = useCanvasActions({
    ...{ templateId, onChanged, supabase, flash, loading: data.loading, nodes, setNodes: data.setNodes, edges, notes },
    ...{ setNotes: data.setNotes, setBusy, setAdding: windows.setAdding, setEditing: windows.setEditing },
    ...view,
    ...pointer,
    ...{ ro, replay: replaying.replay, setInspect: windows.setInspect, load, nodeById, started: !!start, checkpoint },
    ...{ run, memberOf, gnodes, anyNode, visible, addNote: sticky.addNote },
  })
  const { zoomAt, fit } = canvas
  const latestFit = useRef(fit)
  useEffect(() => {
    latestFit.current = fit
  })
  const fitSoon = () => setTimeout(() => latestFit.current(), 80) // the boxes that were just read, not the ones before

  const w = windows
  useFlowKeys({
    on: !(w.adding || w.editing || w.edgeEdit || w.formFor || w.showHistory || w.testing || w.inspect),
    ...{ ro, selected: sel.size > 0, undo: history.undo, redo: history.redo, copy: canvas.copySel },
    ...{ paste: canvas.paste, duplicate: canvas.duplicate, group: canvas.groupSel, remove: canvas.deleteSel, fit },
    selectAll: () => setSel(new Set(visible.filter(n => n.kind !== 'START').map(n => n.id))),
    escape() {
      setSel(new Set())
      setDiff(null)
      w.setPicker(false)
    },
    zoomBy: f => zoomAt(view.zoom * f),
  })

  const aiFields = nodes
    .filter(x => AI_KINDS.includes(x.kind) || x.kind === 'SUBFLOW')
    .flatMap(x => aiFieldsOf(x, title))
  const mmItems = mapItems(visible, Object.values(gnodes), stickies, sel)
  const mm = mapFrame(mmItems)
  const { drag } = pointer

  return {
    ...props,
    ...{ supabase, flash, toast, lock, ro, takeOver, diff, setDiff },
    ...data,
    ...windows,
    ...pointer,
    ...view,
    ...history,
    ...sticky,
    ...publishing,
    ...replaying,
    ...canvas,
    ...useFullScreen(),
    ...{ start, fitSoon, nodeById, title, groups, stickies, gnodes, visible, mmItems, mm },
    stepOf: (n?: WNode | null) => steps.find(s => s.id === n?.step_id),
    issueFor: (id: string) => issues.filter(i => i.node_id === id),
    gbox: (g: Ann) => folderFrame(g, nodes),
    allFields: [...data.fields, ...aiFields],
    errors: countIssues(issues, 'ERROR'),
    warns: countIssues(issues, 'WARNING'),
    status: publishState(data.tpl),
    linking: drag.current?.mode === 'link' ? drag.current : null,
    drawn: drawnArrows(edges, memberOf, anyNode),
    mmJump: (e: React.PointerEvent<SVGSVGElement>) => jump(e, mm),
    compare(label: string, snap: Snapshot) {
      setDiff({ label, ...compareDraft({ nodes, edges, steps }, snap) })
      w.setShowHistory(false)
    },
    /** Another workflow took the place of the draft: read it, and show all of it when it is a new one. */
    async rebuilt(text: string, isNew = false) {
      history.forget()
      await load()
      onChanged?.()
      if (isNew) fitSoon()
      flash(text)
    },
  }
}
export type FlowB = ReturnType<typeof useFlowBuilder>
