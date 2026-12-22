import type React from 'react'
import { PointerEvent as RPE, useEffect, useRef } from 'react'
import { deleteAnnotation, insertAnnotation, insertEdge, updateAnnotation, updateNode } from '../data/tables'
import { flowDeleteNode, flowPaste } from '../data/flow'
import { errMsg } from '@/shared/ui/kit'
import { RunRow } from './FlowDebug'
import { Ann, BRANCHING, H, Kind, Slot, W, WEdge, WNode, CLIP, Pt, Drag } from './flowShared'
import type { Db } from '@/infra/supabase/types'

export type UseCanvasActionsIn = {
  templateId: string
  onChanged: (() => void) | undefined
  supabase: Db
  flash: (msg: string, ok?: boolean) => void
  loading: boolean
  nodes: WNode[]
  setNodes: React.Dispatch<React.SetStateAction<WNode[]>>
  edges: WEdge[]
  notes: Ann[]
  setNotes: React.Dispatch<React.SetStateAction<Ann[]>>
  setBusy: React.Dispatch<React.SetStateAction<boolean>>
  setAdding: React.Dispatch<React.SetStateAction<{ kind: Kind; slot: Slot } | null>>
  setEditing: React.Dispatch<React.SetStateAction<WNode | null>>
  zoom: number
  setZoom: React.Dispatch<React.SetStateAction<number>>
  pan: { x: number; y: number }
  setPan: React.Dispatch<React.SetStateAction<{ x: number; y: number }>>
  box: { w: number; h: number }
  boxRef: React.RefObject<HTMLDivElement | null>
  drag: React.RefObject<Drag | null>
  setLinkTo: React.Dispatch<React.SetStateAction<Pt | null>>
  setHover: React.Dispatch<React.SetStateAction<string | null>>
  sel: Set<string>
  setSel: React.Dispatch<React.SetStateAction<Set<string>>>
  marquee: { a: Pt; b: Pt } | null
  setMarquee: React.Dispatch<React.SetStateAction<{ a: Pt; b: Pt } | null>>
  ro: boolean
  replay: RunRow | null
  setInspect: React.Dispatch<React.SetStateAction<WNode | null>>
  load: () => Promise<void>
  nodeById: (id: string) => WNode | undefined
  started: boolean
  checkpoint: () => Promise<void>
  run: <T = unknown>(
    fn: () => PromiseLike<{ data?: unknown; error: { message: string } | null }>,
    ok?: string,
    undoable?: boolean,
  ) => Promise<T | undefined>
  memberOf: Record<string, Ann>
  gnodes: Record<string, WNode & { count: number; ann: Ann }>
  anyNode: (id: string) => WNode | undefined
  visible: WNode[]
  addNote: (x?: number, y?: number) => Promise<void>
}

export function useCanvasActions(p: UseCanvasActionsIn) {
  const {
    templateId,
    onChanged,
    supabase,
    flash,
    loading,
    nodes,
    setNodes,
    edges,
    notes,
    setNotes,
    setBusy,
    setAdding,
    setEditing,
    zoom,
    setZoom,
    pan,
    setPan,
    box,
    boxRef,
    drag,
    setLinkTo,
    setHover,
    sel,
    setSel,
    marquee,
    setMarquee,
    ro,
    replay,
    setInspect,
    load,
    nodeById,
    started,
    checkpoint,
    run,
    memberOf,
    gnodes,
    anyNode,
    visible,
    addNote,
  } = p
  // ── Canvas interactions ──────────────────────────────────────────────────
  const toWorld = (cx: number, cy: number) => {
    const r = boxRef.current!.getBoundingClientRect()
    return { x: (cx - r.left - pan.x) / zoom, y: (cy - r.top - pan.y) / zoom }
  }
  function onDown(e: RPE, mode: Drag['mode'], id?: string, branch?: 'YES' | 'NO' | null) {
    if (e.button !== 0) return
    e.stopPropagation()
    const add = e.shiftKey || e.metaKey || e.ctrlKey
    if (mode === 'pan' && add) mode = 'marquee'
    if (ro && (mode === 'link' || mode === 'note')) return
    const d: Drag = { mode, id, branch, sx: e.clientX, sy: e.clientY, ox: pan.x, oy: pan.y, add }
    if (mode === 'node' && id) {
      const n = anyNode(id)
      if (id.startsWith('g:')) {
        const g = gnodes[id]?.ann
        d.origins = Object.fromEntries(
          nodes.filter(x => g?.node_ids.includes(x.id)).map(x => [x.id, { x: x.pos_x, y: x.pos_y }]),
        )
      } else {
        const ids = sel.has(id) && sel.size > 1 ? Array.from(sel) : [id]
        d.origins = Object.fromEntries(
          ids
            .map(i => nodeById(i))
            .filter(Boolean)
            .map(x => [x!.id, { x: x!.pos_x, y: x!.pos_y }]),
        )
      }
      d.ox = n?.pos_x || 0
      d.oy = n?.pos_y || 0
    }
    if (mode === 'group' && id) {
      const g = notes.find(a => a.id === id)
      d.origins = Object.fromEntries(
        nodes.filter(x => g?.node_ids.includes(x.id)).map(x => [x.id, { x: x.pos_x, y: x.pos_y }]),
      )
    }
    if (mode === 'note' && id) {
      const a = notes.find(x => x.id === id)
      d.ox = a?.pos_x || 0
      d.oy = a?.pos_y || 0
    }
    if (mode === 'marquee') {
      d.w0 = toWorld(e.clientX, e.clientY)
      setMarquee({ a: d.w0, b: d.w0 })
    }
    drag.current = d
    boxRef.current?.setPointerCapture?.(e.pointerId)
  }
  function onMove(e: RPE) {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.sx,
      dy = e.clientY - d.sy
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true
    const snap = (v: number) => Math.round(v / 10) * 10
    if (d.mode === 'pan') setPan({ x: d.ox + dx, y: d.oy + dy })
    else if (d.mode === 'marquee' && d.w0) setMarquee({ a: d.w0, b: toWorld(e.clientX, e.clientY) })
    else if ((d.mode === 'node' || d.mode === 'group') && d.moved && !ro && d.origins) {
      const o = d.origins
      setNodes(ns =>
        ns.map(n => (o[n.id] ? { ...n, pos_x: snap(o[n.id].x + dx / zoom), pos_y: snap(o[n.id].y + dy / zoom) } : n)),
      )
    } else if (d.mode === 'note' && d.moved && d.id)
      setNotes(as =>
        as.map(a => (a.id === d.id ? { ...a, pos_x: snap(d.ox + dx / zoom), pos_y: snap(d.oy + dy / zoom) } : a)),
      )
    else if (d.mode === 'link') {
      setLinkTo(toWorld(e.clientX, e.clientY))
      const el = document
        .elementsFromPoint(e.clientX, e.clientY)
        .map(x => x.closest('[data-node]') as HTMLElement | null)
        .find(Boolean)
      setHover(el?.dataset.node || null)
    }
  }
  async function savePositions(ids: string[]) {
    if (ro || !ids.length) return
    await checkpoint()
    const cur = nodesRef.current
    await Promise.all(
      ids.map(id => {
        const n = cur.find(x => x.id === id)
        return n ? updateNode(supabase, id, { pos_x: n.pos_x, pos_y: n.pos_y }) : null
      }),
    )
  }
  const nodesRef = useRef<WNode[]>([])
  nodesRef.current = nodes
  const notesRef = useRef<Ann[]>([])
  notesRef.current = notes
  async function onUp(e: RPE) {
    const d = drag.current
    drag.current = null
    boxRef.current?.releasePointerCapture?.(e.pointerId)
    if (!d) return
    if (d.mode === 'marquee') {
      const m = marquee
      setMarquee(null)
      if (!m) return
      const x0 = Math.min(m.a.x, m.b.x),
        x1 = Math.max(m.a.x, m.b.x),
        y0 = Math.min(m.a.y, m.b.y),
        y1 = Math.max(m.a.y, m.b.y)
      const hit = visible
        .filter(
          n => n.kind !== 'START' && n.pos_x + W / 2 > x0 && n.pos_x - W / 2 < x1 && n.pos_y + H > y0 && n.pos_y < y1,
        )
        .map(n => n.id)
      setSel(s => new Set([...(d.add ? Array.from(s) : []), ...hit]))
      return
    }
    if (d.mode === 'pan') {
      if (!d.moved) setSel(new Set())
      return
    }
    if (d.mode === 'node' && d.id) {
      if (!d.moved) {
        if (d.id.startsWith('g:')) {
          const g = gnodes[d.id]?.ann
          if (g && !ro) toggleGroup(g)
          return
        }
        if (d.add) {
          setSel(s => {
            const x = new Set(s)
            if (x.has(d.id!)) x.delete(d.id!)
            else x.add(d.id!)
            return x
          })
          return
        }
        const n = nodeById(d.id)
        setSel(new Set())
        if (n) {
          if (replay) setInspect(n)
          else setEditing(n)
        }
        return
      }
      await savePositions(Object.keys(d.origins || {}))
      return
    }
    if (d.mode === 'group') {
      if (d.moved) await savePositions(Object.keys(d.origins || {}))
      return
    }
    if (d.mode === 'note' && d.id) {
      if (!d.moved) return
      const a = notesRef.current.find(x => x.id === d.id)
      if (a) {
        await checkpoint()
        await updateAnnotation(supabase, a.id, { pos_x: a.pos_x, pos_y: a.pos_y })
      }
      return
    }
    if (d.mode === 'link' && d.id) {
      const el = document
        .elementsFromPoint(e.clientX, e.clientY)
        .map(x => x.closest('[data-node]') as HTMLElement | null)
        .find(Boolean)
      setLinkTo(null)
      setHover(null)
      const to = el?.dataset.node
      if (to && to !== d.id && !to.startsWith('g:'))
        await run(
          () =>
            insertEdge(supabase, { template_id: templateId, from_node: d.id!, to_node: to, branch: d.branch || null }),
          'Arrow added',
        )
      else if (!to && d.moved) {
        const p = toWorld(e.clientX, e.clientY)
        setAdding({
          kind: 'TASK',
          slot: { after: d.id, branch: d.branch || null, before: null, x: Math.round(p.x), y: Math.round(p.y) },
        })
      }
    }
  }
  function zoomAt(z: number, cx = box.w / 2, cy = box.h / 2) {
    z = Math.min(1.6, Math.max(0.2, z))
    setPan(p => ({ x: cx - ((cx - p.x) * z) / zoom, y: cy - ((cy - p.y) * z) / zoom }))
    setZoom(z)
  }
  function onWheel(e: React.WheelEvent) {
    if (e.ctrlKey || e.metaKey) {
      const r = boxRef.current!.getBoundingClientRect()
      zoomAt(zoom * (e.deltaY > 0 ? 0.9 : 1.1), e.clientX - r.left, e.clientY - r.top)
    } else setPan(p => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }))
  }
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const stop = (ev: WheelEvent) => {
      ev.preventDefault()
    }
    el.addEventListener('wheel', stop, { passive: false })
    return () => el.removeEventListener('wheel', stop)
  }, [loading, started, boxRef])
  function fit() {
    const all = [...visible, ...Object.values(gnodes)]
    if (!all.length || !boxRef.current) return
    const xs = all.map(n => n.pos_x),
      ys = all.map(n => n.pos_y)
    const w = boxRef.current.clientWidth,
      h = boxRef.current.clientHeight
    const bw = Math.max(...xs) - Math.min(...xs) + W + 120,
      bh = Math.max(...ys) - Math.min(...ys) + H + 80
    const z = Math.max(0.2, Math.min(1.2, Math.min(w / bw, h / bh)))
    setZoom(z)
    setPan({ x: w / 2 - ((Math.min(...xs) + Math.max(...xs)) / 2) * z, y: 30 - (Math.min(...ys) - 10) * z })
  }
  function dropNew(e: React.DragEvent) {
    const kind = e.dataTransfer.getData('text/flow-kind')
    if (!kind || ro) return
    e.preventDefault()
    const p = toWorld(e.clientX, e.clientY)
    if (kind === 'NOTE') {
      addNote(Math.round(p.x), Math.round(p.y))
      return
    }
    setAdding({
      kind: kind as Kind,
      slot: { after: null, branch: null, before: null, x: Math.round(p.x), y: Math.round(p.y - H / 2) },
    })
  }
  function centreSlot(): Slot {
    const r = boxRef.current?.getBoundingClientRect()
    const p = r ? toWorld(r.left + r.width / 2, r.top + r.height / 2) : { x: 0, y: 0 }
    return { after: null, branch: null, before: null, x: Math.round(p.x), y: Math.round(p.y) }
  }

  const outPt = (n: WNode, b: 'YES' | 'NO' | null) => ({
    x: n.pos_x + (BRANCHING.includes(n.kind) ? (b === 'NO' ? 60 : -60) : 0),
    y: n.pos_y + H,
  })
  const inPt = (n: WNode) => ({ x: n.pos_x, y: n.pos_y })
  const path = (a: Pt, b: Pt) => {
    const dy = Math.max(40, Math.abs(b.y - a.y) / 2)
    if (b.y >= a.y + 10) return `M ${a.x} ${a.y} C ${a.x} ${a.y + dy}, ${b.x} ${b.y - dy}, ${b.x} ${b.y}`
    const side = (b.x >= a.x ? 1 : -1) * (W / 2 + 60)
    return `M ${a.x} ${a.y} C ${a.x} ${a.y + 80}, ${a.x + side} ${a.y + 80}, ${a.x + side} ${(a.y + b.y) / 2} S ${b.x} ${b.y - 80}, ${b.x} ${b.y}`
  }

  // ── Selection actions: copy, paste, duplicate, delete, folder ──────────
  function copySel() {
    const ns = Array.from(sel)
      .map(nodeById)
      .filter(n => n && n.kind !== 'START') as WNode[]
    if (!ns.length) return null
    const clip = {
      ids: ns.map(n => n.id),
      x: Math.min(...ns.map(n => n.pos_x)),
      y: Math.min(...ns.map(n => n.pos_y)),
      from: templateId,
    }
    try {
      localStorage.setItem(CLIP, JSON.stringify(clip))
    } catch {
      /* private mode */
    }
    flash(`Copied ${ns.length} box${ns.length > 1 ? 'es' : ''}. Paste with Ctrl+V, here or in another template.`)
    return clip
  }
  async function paste(clip?: { ids: string[]; x: number; y: number } | null, offset?: Pt) {
    if (!clip) {
      try {
        clip = JSON.parse(localStorage.getItem(CLIP) || 'null')
      } catch {
        clip = null
      }
    }
    if (!clip?.ids?.length) {
      flash('Nothing copied yet: select boxes and press Ctrl+C', false)
      return
    }
    const c = centreSlot()
    const dx = offset ? offset.x : Math.round((c.x - clip.x) / 10) * 10,
      dy = offset ? offset.y : Math.round((c.y - clip.y - 100) / 10) * 10
    const ids = await run<string[]>(() =>
      flowPaste(supabase, { p_template: templateId, p_nodes: clip!.ids, p_dx: dx, p_dy: dy }),
    )
    if (Array.isArray(ids)) {
      setSel(new Set(ids))
      flash(
        ids.length
          ? `Pasted ${ids.length} box${ids.length > 1 ? 'es' : ''} with their forms and assignments`
          : 'The copied boxes no longer exist',
        !!ids.length,
      )
    }
  }
  async function duplicate() {
    const c = copySel()
    if (c) await paste(c, { x: 60, y: 60 })
  }
  async function deleteSel() {
    const ids = Array.from(sel).filter(id => nodeById(id)?.kind !== 'START')
    if (!ids.length || ro) return
    if (!window.confirm(`Remove ${ids.length} box${ids.length > 1 ? 'es' : ''}? You can undo this with Ctrl+Z.`)) return
    setBusy(true)
    await checkpoint()
    for (const id of ids) {
      const { error } = await flowDeleteNode(supabase, { p_node: id })
      if (error) {
        flash(errMsg(error), false)
        break
      }
    }
    setBusy(false)
    setSel(new Set())
    await load()
    onChanged?.()
  }
  function selectBranch() {
    const seeds = Array.from(sel)
    const out = new Set(seeds),
      queue = [...seeds]
    while (queue.length) {
      const id = queue.shift()!
      for (const e of edges)
        if (e.from_node === id && !out.has(e.to_node)) {
          out.add(e.to_node)
          queue.push(e.to_node)
        }
    }
    setSel(out)
  }
  async function groupSel() {
    const ids = Array.from(sel).filter(id => nodeById(id)?.kind !== 'START')
    if (ids.length < 2) {
      flash('Select at least two boxes to put in a folder (Shift + click)', false)
      return
    }
    if (ids.some(id => memberOf[id])) {
      flash('One of these boxes is already in a folder. Remove it from that folder first.', false)
      return
    }
    const name = window.prompt('Folder name', 'Customs clearance steps')
    if (!name?.trim()) return
    const ok = await run(
      () =>
        insertAnnotation(supabase, {
          template_id: templateId,
          kind: 'GROUP',
          text: name.trim(),
          color: 'blue',
          node_ids: ids,
          collapsed: true,
        }),
      `Folder “${name.trim()}” made · click it to open`,
    )
    if (ok) setSel(new Set())
  }
  async function toggleGroup(g: Ann) {
    setNotes(as => as.map(a => (a.id === g.id ? { ...a, collapsed: !a.collapsed } : a)))
    if (!ro) await updateAnnotation(supabase, g.id, { collapsed: !g.collapsed })
  }
  async function renameGroup(g: Ann) {
    const name = window.prompt('Folder name', g.text)
    if (!name?.trim() || name.trim() === g.text) return
    await run(() => updateAnnotation(supabase, g.id, { text: name.trim() }), 'Folder renamed')
  }
  const ungroup = (g: Ann) => run(() => deleteAnnotation(supabase, g.id), 'Folder removed · its boxes stay')

  return {
    onDown,
    onMove,
    onUp,
    zoomAt,
    onWheel,
    fit,
    dropNew,
    centreSlot,
    outPt,
    inPt,
    path,
    copySel,
    paste,
    duplicate,
    deleteSel,
    selectBranch,
    groupSel,
    toggleGroup,
    renameGroup,
    ungroup,
  }
}
