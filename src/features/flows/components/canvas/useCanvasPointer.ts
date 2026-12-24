import { useRef, type PointerEvent as RPE } from 'react'
import { errMsg } from '@/shared/ui/kit'
import { insertEdge, updateAnnotation, updateNode } from '../../data/tables'
import { boxesIn, placesOf, snap } from '../../lib/canvas'
import type { Ann, Drag, Pt, WNode } from '../flowShared'
import type { CanvasIn } from './canvasIn'

/** The box under the mouse, also when an arrow is drawn over it */
const boxAt = (e: RPE) =>
  document
    .elementsFromPoint(e.clientX, e.clientY)
    .map(x => x.closest<HTMLElement>('[data-node]'))
    .find(Boolean)?.dataset.node || null

/** With one of these keys a click adds to what is chosen */
const addsTo = (e: RPE) => e.shiftKey || e.metaKey || e.ctrlKey

const placeOf = (a?: Ann) => ({ ox: a?.pos_x || 0, oy: a?.pos_y || 0 })

type Refused = { error: { message: string } | null } | null

/** Moves the canvas, boxes, folders and notes with the mouse, draws arrows and chooses boxes */
export function useCanvasPointer(p: CanvasIn, toWorld: (x: number, y: number) => Pt, toggleGroup: (g: Ann) => void) {
  const { templateId, supabase, flash, nodes, setNodes, notes, setNotes, setAdding, zoom, pan, setPan, boxRef } = p
  const { drag, setLinkTo, setHover, setSel, marquee, setMarquee, ro, load, nodeById, checkpoint, run, gnodes } = p
  const nodesRef = useRef<WNode[]>([])
  nodesRef.current = nodes
  const notesRef = useRef<Ann[]>([])
  notesRef.current = notes

  /** What moves along with the box, folder or note that was taken */
  function startOf(mode: Drag['mode'], id: string): Partial<Drag> {
    const inFolder = (g?: Ann) => ({ origins: placesOf(nodes, g?.node_ids || []) })
    const note = notes.find(x => x.id === id)
    if (mode === 'group') return inFolder(note)
    if (mode === 'note') return placeOf(note)
    if (mode !== 'node') return {}
    if (id.startsWith('g:')) return inFolder(gnodes[id]?.ann)
    return { origins: placesOf(nodes, p.sel.has(id) ? [...p.sel] : [id]) }
  }
  function onDown(e: RPE, wanted: Drag['mode'], id?: string, branch?: 'YES' | 'NO' | null) {
    if (e.button !== 0) return
    e.stopPropagation()
    const add = addsTo(e)
    const mode = wanted === 'pan' && add ? 'marquee' : wanted
    if (ro && ['link', 'note'].includes(mode)) return
    const d: Drag = { mode, id, branch, sx: e.clientX, sy: e.clientY, ox: pan.x, oy: pan.y, add }
    if (id) Object.assign(d, startOf(mode, id))
    if (mode === 'marquee') {
      d.w0 = toWorld(e.clientX, e.clientY)
      setMarquee({ a: d.w0, b: d.w0 })
    }
    drag.current = d
    boxRef.current?.setPointerCapture?.(e.pointerId)
  }

  /** Boxes and notes follow the mouse */
  function carry(d: Drag, dx: number, dy: number) {
    const to = (o: Pt) => ({ pos_x: snap(o.x + dx / zoom), pos_y: snap(o.y + dy / zoom) })
    if (d.mode === 'note') setNotes(as => as.map(a => (a.id === d.id ? { ...a, ...to({ x: d.ox, y: d.oy }) } : a)))
    else {
      const o = d.origins || {}
      setNodes(ns => ns.map(n => (o[n.id] ? { ...n, ...to(o[n.id]) } : n)))
    }
  }
  function onMove(e: RPE) {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.sx
    const dy = e.clientY - d.sy
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true
    if (d.mode === 'pan') setPan({ x: d.ox + dx, y: d.oy + dy })
    else if (d.mode === 'marquee' && d.w0) setMarquee({ a: d.w0, b: toWorld(e.clientX, e.clientY) })
    else if (d.mode === 'link') {
      setLinkTo(toWorld(e.clientX, e.clientY))
      setHover(boxAt(e))
    } else if (d.moved && !ro) carry(d, dx, dy)
  }

  /** Says when a new place was refused, and shows again where things really stand */
  async function save(places: PromiseLike<Refused>[]) {
    const refused = (await Promise.all(places)).find(r => r?.error)
    if (!refused?.error) return
    flash(errMsg(refused.error), false)
    await load()
  }
  async function saveBoxes(ids: string[]) {
    if (ro || !ids.length) return
    await checkpoint()
    const moved = nodesRef.current.filter(n => ids.includes(n.id))
    await save(moved.map(n => updateNode(supabase, n.id, { pos_x: n.pos_x, pos_y: n.pos_y })))
  }
  async function saveNotePlace(id: string) {
    await checkpoint()
    const a = notesRef.current.find(x => x.id === id)
    if (a) await save([updateAnnotation(supabase, id, { pos_x: a.pos_x, pos_y: a.pos_y })])
  }

  function clickBox(id: string, add: boolean) {
    if (id.startsWith('g:')) {
      const g = gnodes[id]?.ann
      if (g) toggleGroup(g)
    } else if (add) {
      setSel(s => {
        const next = new Set(s)
        if (!next.delete(id)) next.add(id)
        return next
      })
    } else {
      setSel(new Set())
      const n = nodeById(id)
      if (n) (p.replay ? p.setInspect : p.setEditing)(n)
    }
  }
  /** An arrow that ends on a box joins them; one that ends beside them asks for a new box there */
  async function endArrow(e: RPE, from: string, branch: 'YES' | 'NO' | null, moved?: boolean) {
    const to = boxAt(e)
    setLinkTo(null)
    setHover(null)
    if (!to && moved) {
      const at = toWorld(e.clientX, e.clientY)
      const slot = { after: from, branch, before: null, x: Math.round(at.x), y: Math.round(at.y) }
      setAdding({ kind: 'TASK', slot })
    }
    if (!to || to === from || to.startsWith('g:')) return
    await run(
      () => insertEdge(supabase, { template_id: templateId, from_node: from, to_node: to, branch }),
      'Arrow added',
    )
  }
  function endMarquee(add: boolean) {
    setMarquee(null)
    const hit = marquee ? boxesIn(p.visible, marquee.a, marquee.b) : []
    setSel(s => new Set([...(add ? s : []), ...hit]))
  }
  async function endMove(d: Drag) {
    if (d.mode === 'pan') return
    await (d.mode === 'note' && d.id ? saveNotePlace(d.id) : saveBoxes(Object.keys(d.origins || {})))
  }
  function endClick(d: Drag) {
    if (d.mode === 'pan') setSel(new Set())
    else if (d.mode === 'node' && d.id) clickBox(d.id, !!d.add)
  }
  async function onUp(e: RPE) {
    const d = drag.current
    drag.current = null
    boxRef.current?.releasePointerCapture?.(e.pointerId)
    if (!d) return
    if (d.mode === 'marquee') endMarquee(!!d.add)
    else if (d.mode === 'link' && d.id) await endArrow(e, d.id, d.branch || null, d.moved)
    else if (d.moved) await endMove(d)
    else endClick(d)
  }
  /** The browser took the finger away, for example for a gesture of its own: nothing is changed */
  function onCancel() {
    const d = drag.current
    drag.current = null
    setMarquee(null)
    setLinkTo(null)
    setHover(null)
    if (d?.moved && d.mode !== 'pan') load()
  }
  return { onDown, onMove, onUp, onCancel }
}
