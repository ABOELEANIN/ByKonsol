'use client'
import { PointerEvent as RPE, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import FormBuilder from '@/components/portal/FormBuilder'
import { Badge, Btn, C, Empty, Panel, errMsg, exo, mono, useToast } from '@/components/ui/kit'
import { AddDrawer, EdgeDrawer, NodeDrawer } from './FlowDrawers'
import FlowHistory from './FlowHistory'
import { FlowRow, InspectDrawer, RUN_COLOR, RUN_WORD, RunPicker, RunRow, TestDrawer, dur } from './FlowDebug'
import {
  AI_KINDS,
  AI_PALETTE,
  Ann,
  BRANCHING,
  FField,
  H,
  Issue,
  KIND,
  Kind,
  NOTE_COLORS,
  PALETTE,
  Phase,
  Rule,
  STEP_KINDS,
  Slot,
  Step,
  VarGroup,
  W,
  WEdge,
  WNode,
  ago,
  branchLabel,
  ruleText,
} from './flowShared'
import { AiSettingsDrawer, DescribeDrawer, GalleryDrawer } from './FlowAI'

const CLIP = 'byk-flow-clip'
type Pt = { x: number; y: number }
type Drag = {
  mode: 'node' | 'pan' | 'link' | 'note' | 'group' | 'marquee'
  id?: string
  branch?: 'YES' | 'NO' | null
  sx: number
  sy: number
  ox: number
  oy: number
  moved?: boolean
  add?: boolean
  origins?: Record<string, Pt>
  w0?: Pt
}
type Diff = {
  label: string
  marks: Record<string, 'ADDED' | 'CHANGED'>
  removed: string[]
  arrowsAdded: number
  arrowsRemoved: number
}
type Lock = { mine: boolean; can_edit: boolean; by?: string; since?: string }

export default function FlowBuilder({
  templateId,
  accent,
  onChanged,
}: {
  templateId: string
  accent: string
  onChanged?: () => void
}) {
  const supabase = createClient()
  const router = useRouter()
  const { flash, node: toast } = useToast()
  const [loading, setLoading] = useState(true)
  const [nodes, setNodes] = useState<WNode[]>([])
  const [edges, setEdges] = useState<WEdge[]>([])
  const [notes, setNotes] = useState<Ann[]>([])
  const [steps, setSteps] = useState<Step[]>([])
  const [phases, setPhases] = useState<Phase[]>([])
  const [fields, setFields] = useState<FField[]>([])
  const [depts, setDepts] = useState<{ id: string; name: string }[]>([])
  const [fns, setFns] = useState<{ id: string; name: string }[]>([])
  const [assigned, setAssigned] = useState<Set<string>>(new Set())
  const [tpl, setTpl] = useState<{
    tenant_id: string
    flow_version: number
    flow_dirty: boolean
    flow_published_at: string | null
    name: string
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState<{ kind: Kind; slot: Slot } | null>(null)
  const [editing, setEditing] = useState<WNode | null>(null)
  const [edgeEdit, setEdgeEdit] = useState<WEdge | null>(null)
  const [formFor, setFormFor] = useState<Step | null>(null)
  const [issues, setIssues] = useState<Issue[]>([])
  const [showIssues, setShowIssues] = useState(false)
  const [speed, setSpeed] = useState<Record<string, { avg: number | null; runs: number; running: number }> | null>(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 40 })
  const [box, setBox] = useState({ w: 900, h: 520 })
  const boxRef = useRef<HTMLDivElement>(null)
  // Full screen: the whole workflow editor takes the whole screen, not just the browser page
  const rootRef = useRef<HTMLDivElement>(null)
  const [fsReal, setFs] = useState(false)
  const [fsPage, setFsPage] = useState(false)
  const fs = fsReal || fsPage
  useEffect(() => {
    if (!fsPage) return
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFsPage(false)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [fsPage])
  useEffect(() => {
    const on = () => setFs(!!document.fullscreenElement && document.fullscreenElement === rootRef.current)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])
  const toggleFs = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.()
      return
    }
    if (fsPage) {
      setFsPage(false)
      return
    }
    const p = rootRef.current?.requestFullscreen?.()
    if (!p) setFsPage(true)
    else p.catch(() => setFsPage(true))
  }
  const drag = useRef<Drag | null>(null)
  const [linkTo, setLinkTo] = useState<Pt | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [marquee, setMarquee] = useState<{ a: Pt; b: Pt } | null>(null)
  const undoS = useRef<any[]>([]),
    redoS = useRef<any[]>([])
  const [, bump] = useState(0)
  const [lock, setLock] = useState<Lock | null>(null)
  const ro = !lock?.mine
  const [showHistory, setShowHistory] = useState(false)
  const [diff, setDiff] = useState<Diff | null>(null)
  const [noteEdit, setNoteEdit] = useState<string | null>(null)
  const [noteText, setNoteText] = useState('')
  const [testing, setTesting] = useState(false)
  const [picker, setPicker] = useState(false)
  const [replay, setReplay] = useState<RunRow | null>(null)
  const [rmap, setRmap] = useState<{
    flow: Record<string, FlowRow>
    fired: Record<string, boolean>
    runNode: Record<string, string>
  }>({ flow: {}, fired: {}, runNode: {} })
  const [inspect, setInspect] = useState<WNode | null>(null)
  const [showGallery, setShowGallery] = useState(false)
  const [showDescribe, setShowDescribe] = useState(false)
  const [showAi, setShowAi] = useState(false)
  const [ai, setAi] = useState<{ connected: boolean; model: string; can_set: boolean } | null>(null)
  const [tplList, setTplList] = useState<{ id: string; name: string }[]>([])
  const [kb, setKb] = useState<{ id: string; title: string }[]>([])

  const load = useCallback(async () => {
    const [n, e, ph, t, an] = await Promise.all([
      supabase
        .from('workflow_nodes')
        .select('id,kind,label,step_id,config,pos_x,pos_y')
        .eq('template_id', templateId)
        .eq('version', 0),
      supabase
        .from('workflow_edges')
        .select('id,from_node,to_node,branch,config,created_at')
        .eq('template_id', templateId)
        .eq('version', 0)
        .order('created_at'),
      supabase
        .from('phases')
        .select(
          'id,name,position,steps(id,name,description,phase_id,sla_hours,is_optional,is_external,dependency_mode,tool_type)',
        )
        .eq('template_id', templateId)
        .order('position'),
      supabase
        .from('templates')
        .select('tenant_id,flow_version,flow_dirty,flow_published_at,name')
        .eq('id', templateId)
        .maybeSingle(),
      supabase
        .from('workflow_annotations')
        .select('id,kind,text,color,pos_x,pos_y,width,node_ids,collapsed')
        .eq('template_id', templateId)
        .order('created_at'),
    ])
    const phs = (ph.data || []) as any[]
    const st = phs.flatMap(p => p.steps || []) as Step[]
    setNodes((n.data || []) as WNode[])
    setEdges((e.data || []) as WEdge[])
    setNotes((an.data || []) as Ann[])
    setPhases(phs.map(p => ({ id: p.id, name: p.name, position: p.position })))
    setSteps(st)
    setTpl(t.data as any)
    const company = (t.data as any)?.tenant_id
    const [ff, dd, fx, sa, iv, tl, kn, as] = await Promise.all([
      st.length
        ? supabase
            .from('step_form_fields')
            .select('step_id,field_key,label,field_type')
            .in(
              'step_id',
              st.map(s => s.id),
            )
            .order('position')
        : Promise.resolve({ data: [] as any[] }),
      company
        ? supabase.from('departments').select('id,name').eq('company_id', company).order('name')
        : Promise.resolve({ data: [] as any[] }),
      company
        ? supabase.from('functions').select('id,name').eq('company_id', company).order('name')
        : Promise.resolve({ data: [] as any[] }),
      st.length
        ? supabase
            .from('step_assignments')
            .select('step_id')
            .in(
              'step_id',
              st.map(s => s.id),
            )
        : Promise.resolve({ data: [] as any[] }),
      (n.data || []).length
        ? supabase.rpc('fn_flow_validate', { p_template: templateId })
        : Promise.resolve({ data: [] as any[] }),
      company
        ? supabase.from('templates').select('id,name').eq('tenant_id', company).neq('id', templateId).order('name')
        : Promise.resolve({ data: [] as any[] }),
      company
        ? supabase.from('workflow_knowledge').select('id,title').eq('tenant_id', company).order('title')
        : Promise.resolve({ data: [] as any[] }),
      supabase.rpc('fn_flow_ai_status'),
    ])
    setTplList((tl.data || []) as any[])
    setKb((kn.data || []) as any[])
    setAi((as as any).data || null)
    setFields((ff.data || []) as FField[])
    setDepts((dd.data || []) as any[])
    setFns((fx.data || []) as any[])
    setAssigned(new Set(((sa.data || []) as any[]).map(r => r.step_id)))
    setIssues(((iv as any).data || []) as Issue[])
    setLoading(false)
  }, [supabase, templateId])
  useEffect(() => {
    load()
  }, [load])

  // ── Edit lock: one editor at a time ─────────────────────────────────────
  useEffect(() => {
    let alive = true,
      mine = false
    const take = async (action = 'take') => {
      const { data } = await supabase.rpc('fn_flow_lock', { p_template: templateId, p_action: action })
      if (!alive || !data) return
      const was = mine
      mine = !!(data as Lock).mine
      setLock(data as Lock)
      if (!mine || !was) load()
    }
    take()
    const iv = setInterval(() => take(), 30000)
    const release = () => {
      if (mine) supabase.rpc('fn_flow_lock', { p_template: templateId, p_action: 'release' })
    }
    window.addEventListener('beforeunload', release)
    return () => {
      alive = false
      clearInterval(iv)
      window.removeEventListener('beforeunload', release)
      release()
    }
  }, [load, supabase, templateId])
  async function takeOver() {
    if (!window.confirm(`Take over editing from ${lock?.by || 'the other person'}? Their next change will be refused.`))
      return
    const { data, error } = await supabase.rpc('fn_flow_lock', { p_template: templateId, p_action: 'force' })
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setLock(data as Lock)
    load()
  }

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const ob = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }))
    ob.observe(el)
    return () => ob.disconnect()
  }, [loading])

  const centred = useRef(false)
  useEffect(() => {
    if (centred.current || !nodes.length || !boxRef.current) return
    centred.current = true
    const xs = nodes.map(n => n.pos_x),
      w = boxRef.current.clientWidth
    const mid = (Math.min(...xs) + Math.max(...xs)) / 2
    setPan({ x: w / 2 - mid, y: 40 - Math.min(...nodes.map(n => n.pos_y)) })
  }, [nodes])

  const stepOf = (n?: WNode | null) => steps.find(s => s.id === n?.step_id)
  const nodeById = (id: string) => nodes.find(n => n.id === id)
  const start = nodes.find(n => n.kind === 'START')
  const started = !!start
  const issueFor = (id: string) => issues.filter(i => i.node_id === id)
  function triggerText(n: WNode) {
    const c = n.config || {}
    if (c.trigger === 'SCHEDULE') {
      const s = c.schedule || {}
      return s.every ? `Every ${s.every}${s.every !== 'hour' ? ` at ${s.at || '08:00'}` : ''}` : 'On a schedule'
    }
    if (c.trigger === 'WEBHOOK') return 'A message arrives (web link)'
    if (c.trigger === 'MANUAL') return 'Started by a button'
    return 'A shipment form is submitted'
  }
  const title = (n?: WNode | null) =>
    !n
      ? '?'
      : STEP_KINDS.includes(n.kind)
        ? stepOf(n)?.name || 'Step'
        : n.label || (n.kind === 'START' ? triggerText(n) : n.kind === 'END' ? 'End' : KIND[n.kind].label)

  // ── Undo / redo (whole-draft snapshots kept in this browser tab) ────────
  async function checkpoint() {
    const { data, error } = await supabase.rpc('fn_flow_snapshot', { p_template: templateId })
    if (error || !data) return
    undoS.current.push(data)
    if (undoS.current.length > 40) undoS.current.shift()
    redoS.current = []
    bump(x => x + 1)
  }
  async function swap(from: React.MutableRefObject<any[]>, to: React.MutableRefObject<any[]>, word: string) {
    if (ro || busy || !from.current.length) return
    setBusy(true)
    const cur = (await supabase.rpc('fn_flow_snapshot', { p_template: templateId })).data
    const snap = from.current.pop()
    const { error } = await supabase.rpc('fn_flow_load', {
      p_template: templateId,
      p_snap: snap,
      p_summary: word === 'Undone' ? 'undid a change' : 'redid a change',
    })
    setBusy(false)
    if (error) {
      from.current.push(snap)
      flash(errMsg(error), false)
      return
    }
    if (cur) to.current.push(cur)
    bump(x => x + 1)
    setSel(new Set())
    setEditing(null)
    await load()
    onChanged?.()
    flash(word)
  }
  const undo = () => swap(undoS, redoS, 'Undone')
  const redo = () => swap(redoS, undoS, 'Redone')

  async function run<T = any>(
    fn: () => PromiseLike<{ data?: any; error: any }>,
    ok?: string,
    undoable = true,
  ): Promise<T | undefined> {
    if (ro) {
      flash('View only: someone else is editing this workflow', false)
      return undefined
    }
    setBusy(true)
    if (undoable) await checkpoint()
    const { data, error } = await fn()
    setBusy(false)
    if (error) {
      if (undoable) {
        undoS.current.pop()
        bump(x => x + 1)
      }
      flash(errMsg(error), false)
      return undefined
    }
    if (ok) flash(ok)
    await load()
    onChanged?.()
    return (data ?? true) as T
  }

  // ── Folders (groups) ────────────────────────────────────────────────────
  const groups = notes.filter(a => a.kind === 'GROUP')
  const stickies = notes.filter(a => a.kind === 'NOTE')
  const memberOf = useMemo(() => {
    const m: Record<string, Ann> = {}
    notes
      .filter(a => a.kind === 'GROUP')
      .forEach(g =>
        g.node_ids.forEach(id => {
          m[id] = g
        }),
      )
    return m
  }, [notes])
  const gbox = useCallback(
    (g: Ann) => {
      const ms = nodes.filter(n => g.node_ids.includes(n.id))
      if (!ms.length) return null
      const x0 = Math.min(...ms.map(n => n.pos_x)) - W / 2 - 24,
        x1 = Math.max(...ms.map(n => n.pos_x)) + W / 2 + 24
      const y0 = Math.min(...ms.map(n => n.pos_y)) - 44,
        y1 = Math.max(...ms.map(n => n.pos_y)) + H + 34
      return { x0, y0, x1, y1, cx: Math.round((x0 + x1) / 2), cy: Math.round((y0 + y1) / 2 - H / 2), count: ms.length }
    },
    [nodes],
  )
  const gnodes = useMemo(() => {
    const m: Record<string, WNode & { count: number; ann: Ann }> = {}
    for (const g of groups) {
      if (!g.collapsed) continue
      const b = gbox(g)
      if (b)
        m['g:' + g.id] = {
          id: 'g:' + g.id,
          kind: 'TASK',
          label: g.text,
          step_id: null,
          config: {},
          pos_x: b.cx,
          pos_y: b.cy,
          count: b.count,
          ann: g,
        }
    }
    return m
    // eslint-disable-next-line react-hooks/exhaustive-deps -- groups and gbox are derived from notes and nodes
  }, [notes, nodes])
  const visId = (id: string) => (memberOf[id]?.collapsed ? 'g:' + memberOf[id].id : id)
  const anyNode = (id: string): WNode | undefined => (id.startsWith('g:') ? gnodes[id] : nodeById(id))
  const visible = nodes.filter(n => !memberOf[n.id]?.collapsed)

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
        return n ? supabase.from('workflow_nodes').update({ pos_x: n.pos_x, pos_y: n.pos_y }).eq('id', id) : null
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
        await supabase.from('workflow_annotations').update({ pos_x: a.pos_x, pos_y: a.pos_y }).eq('id', a.id)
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
            supabase
              .from('workflow_edges')
              .insert({ template_id: templateId, from_node: d.id!, to_node: to, branch: d.branch || null }),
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
  }, [loading, started])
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
      supabase.rpc('fn_flow_paste', { p_template: templateId, p_nodes: clip!.ids, p_dx: dx, p_dy: dy }),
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
      const { error } = await supabase.rpc('fn_flow_delete_node', { p_node: id })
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
        supabase.from('workflow_annotations').insert({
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
    if (!ro) await supabase.from('workflow_annotations').update({ collapsed: !g.collapsed }).eq('id', g.id)
  }
  async function renameGroup(g: Ann) {
    const name = window.prompt('Folder name', g.text)
    if (!name?.trim() || name.trim() === g.text) return
    await run(
      () => supabase.from('workflow_annotations').update({ text: name.trim() }).eq('id', g.id),
      'Folder renamed',
    )
  }
  const ungroup = (g: Ann) =>
    run(() => supabase.from('workflow_annotations').delete().eq('id', g.id), 'Folder removed · its boxes stay')

  // ── Sticky notes ────────────────────────────────────────────────────────
  async function addNote(x?: number, y?: number) {
    const c = centreSlot()
    const { data, error } = await (async () => {
      if (ro) return { data: null, error: { message: 'View only' } }
      await checkpoint()
      return supabase
        .from('workflow_annotations')
        .insert({
          template_id: templateId,
          kind: 'NOTE',
          text: '',
          color: 'amber',
          pos_x: x ?? c.x - 110,
          pos_y: y ?? c.y - 40,
          width: 220,
        })
        .select('id')
        .maybeSingle()
    })()
    if (error) {
      flash(errMsg(error), false)
      return
    }
    await load()
    if (data) {
      setNoteEdit((data as any).id)
      setNoteText('')
    }
  }
  async function saveNote(a: Ann, patch: Partial<Ann>) {
    if (ro) return
    if (patch.text !== undefined && patch.text === a.text) {
      setNoteEdit(null)
      return
    }
    await checkpoint()
    setNotes(as => as.map(x => (x.id === a.id ? { ...x, ...patch } : x)))
    const { error } = await supabase.from('workflow_annotations').update(patch).eq('id', a.id)
    if (error) flash(errMsg(error), false)
    setNoteEdit(null)
  }

  // ── Keyboard shortcuts ──────────────────────────────────────────────────
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null
      if (t && (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || t.isContentEditable)) return
      if (adding || editing || edgeEdit || formFor || showHistory || testing || inspect) return
      const mod = e.ctrlKey || e.metaKey,
        k = e.key.toLowerCase()
      if (mod && k === 'z' && !e.shiftKey) {
        e.preventDefault()
        undo()
      } else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) {
        e.preventDefault()
        redo()
      } else if (mod && k === 'c' && sel.size) {
        e.preventDefault()
        copySel()
      } else if (mod && k === 'v' && !ro) {
        e.preventDefault()
        paste()
      } else if (mod && k === 'd' && sel.size && !ro) {
        e.preventDefault()
        duplicate()
      } else if (mod && k === 'a') {
        e.preventDefault()
        setSel(new Set(visible.filter(n => n.kind !== 'START').map(n => n.id)))
      } else if (mod && k === 'g' && sel.size && !ro) {
        e.preventDefault()
        groupSel()
      } else if ((k === 'delete' || k === 'backspace') && sel.size && !ro) {
        e.preventDefault()
        deleteSel()
      } else if (k === 'escape') {
        setSel(new Set())
        setDiff(null)
        setPicker(false)
      } else if (!mod && (k === '+' || k === '=')) zoomAt(zoom * 1.15)
      else if (!mod && k === '-') zoomAt(zoom * 0.87)
      else if (!mod && k === '0') fit()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // ── Speed, checks, publish ──────────────────────────────────────────────
  async function toggleSpeed() {
    if (speed) {
      setSpeed(null)
      return
    }
    const { data, error } = await supabase.rpc('fn_flow_stats', { p_template: templateId })
    if (error) {
      flash(errMsg(error), false)
      return
    }
    const m: Record<string, any> = {}
    for (const r of (data || []) as any[])
      m[r.step_key] = { avg: r.avg_hours, runs: Number(r.runs), running: Number(r.running) }
    setSpeed(m)
    if (!(data || []).length) flash('No runs yet: speed shows once shipments have gone through this workflow')
  }
  const speedKey = (n: WNode) => n.step_id || `${n.kind}:${n.label || ''}`
  const slowest = useMemo(() => {
    if (!speed) return null
    let best: string | null = null,
      v = -1
    for (const n of nodes) {
      const s = speed[speedKey(n)]
      if (s?.avg != null && Number(s.avg) > v && n.kind !== 'START' && n.kind !== 'END') {
        v = Number(s.avg)
        best = n.id
      }
    }
    return best
  }, [speed, nodes])

  async function check() {
    const { data, error } = await supabase.rpc('fn_flow_validate', { p_template: templateId })
    if (error) {
      flash(errMsg(error), false)
      return null
    }
    const list = (data || []) as Issue[]
    setIssues(list)
    setShowIssues(true)
    if (!list.length) flash('No mistakes found')
    return list
  }
  async function publish() {
    const list = await check()
    if (!list) return
    if (list.some(i => i.severity === 'ERROR')) {
      flash('Fix the mistakes marked in red first', false)
      return
    }
    const v = await run<number>(() => supabase.rpc('fn_flow_publish', { p_template: templateId }), undefined, false)
    if (v) flash(`Published as version ${v}. New runs use it from now on.`)
  }
  async function discard() {
    if (!window.confirm('Throw away the changes since the last publish? (You can undo this with Ctrl+Z.)')) return
    await run(() => supabase.rpc('fn_flow_discard', { p_template: templateId }), 'Back to the published version')
  }
  async function startRun() {
    const ref = window.prompt('Reference for this run (leave empty to number it automatically):', '')
    if (ref === null) return
    const { data, error } = await supabase.rpc('fn_flow_start_manual', {
      p_template: templateId,
      p_reference: ref || null,
    })
    if (error) {
      flash(errMsg(error), false)
      return
    }
    router.push(`/shipments/${data}`)
  }

  // ── Compare with an earlier version ─────────────────────────────────────
  function compare(label: string, snap: any) {
    const oldSteps: Record<string, any> = {}
    for (const s of snap.steps || []) oldSteps[s.id] = s
    const keyOf = (n: { kind: string; label: string | null; step_id: string | null }) =>
      n.step_id ? 's:' + n.step_id : `${n.kind}:${(n.label || '').trim().toLowerCase()}`
    const oldMap: Record<string, any> = {},
      cnt: Record<string, number> = {},
      oldKey: Record<string, string> = {}
    for (const n of snap.nodes || []) {
      let k = keyOf(n)
      cnt[k] = (cnt[k] || 0) + 1
      if (cnt[k] > 1) k += '#' + cnt[k]
      oldMap[k] = n
      oldKey[n.id] = k
    }
    const marks: Diff['marks'] = {},
      cnt2: Record<string, number> = {},
      curKey: Record<string, string> = {}
    for (const n of nodes) {
      let k = keyOf(n)
      cnt2[k] = (cnt2[k] || 0) + 1
      if (cnt2[k] > 1) k += '#' + cnt2[k]
      curKey[n.id] = k
      const o = oldMap[k]
      if (!o) {
        marks[n.id] = 'ADDED'
        continue
      }
      const st = stepOf(n),
        os = n.step_id ? oldSteps[n.step_id] : null
      const changed =
        JSON.stringify(o.config || {}) !== JSON.stringify(n.config || {}) ||
        (o.label || '') !== (n.label || '') ||
        (!!st &&
          !!os &&
          (st.name !== os.name ||
            (st.sla_hours ?? null) !== (os.sla_hours ?? null) ||
            (st.description || '') !== (os.description || '')))
      if (changed) marks[n.id] = 'CHANGED'
    }
    const ck = new Set(Object.values(curKey))
    const removed = Object.entries(oldMap)
      .filter(([k]) => !ck.has(k))
      .map(([, o]) =>
        o.step_id ? oldSteps[o.step_id]?.name || 'Step' : o.label || KIND[o.kind as Kind]?.label || o.kind,
      )
    const ea = new Set(
      (snap.edges || []).map((e: any) => `${oldKey[e.from_node]}>${oldKey[e.to_node]}>${e.branch || ''}`),
    )
    const eb = new Set(edges.map(e => `${curKey[e.from_node]}>${curKey[e.to_node]}>${e.branch || ''}`))
    setDiff({
      label,
      marks,
      removed,
      arrowsAdded: Array.from(eb).filter(x => !ea.has(x)).length,
      arrowsRemoved: Array.from(ea).filter(x => !eb.has(x as string)).length,
    })
    setShowHistory(false)
  }

  // ── Replay a run on the canvas ──────────────────────────────────────────
  const nkey = (n: { kind: string; label: string | null; step_id: string | null }) =>
    n.step_id ? 's:' + n.step_id : `${n.kind}:${(n.label || '').trim().toLowerCase()}`
  function keyed(list: { id: string; kind: string; label: string | null; step_id: string | null }[]) {
    const cnt: Record<string, number> = {},
      out: Record<string, string> = {}
    for (const n of list) {
      let k = nkey(n)
      cnt[k] = (cnt[k] || 0) + 1
      if (cnt[k] > 1) k += '#' + cnt[k]
      out[n.id] = k
    }
    return out
  }
  async function loadReplay(r: RunRow) {
    const [sh, fl, re] = await Promise.all([
      supabase.from('shipments').select('flow_status,reference').eq('id', r.id).maybeSingle(),
      supabase
        .from('shipment_flow')
        .select('node_id,status,outcome,entered_at,done_at,attempts,last_error,data')
        .eq('shipment_id', r.id),
      supabase.from('workflow_run_edges').select('edge_id,fired').eq('shipment_id', r.id),
    ])
    const toDraft: Record<string, string> = {},
      edgeToDraft: Record<string, string> = {}
    if (!r.flow_version) {
      nodes.forEach(n => {
        toDraft[n.id] = n.id
      })
      edges.forEach(e => {
        edgeToDraft[e.id] = e.id
      })
    } else {
      const [vn, ve] = await Promise.all([
        supabase
          .from('workflow_nodes')
          .select('id,kind,label,step_id')
          .eq('template_id', templateId)
          .eq('version', r.flow_version),
        supabase
          .from('workflow_edges')
          .select('id,from_node,to_node,branch')
          .eq('template_id', templateId)
          .eq('version', r.flow_version),
      ])
      const rk = keyed((vn.data || []) as any[]),
        dk = keyed(nodes),
        byKey: Record<string, string> = {}
      for (const [id, k] of Object.entries(dk)) byKey[k] = id
      for (const [id, k] of Object.entries(rk)) if (byKey[k]) toDraft[id] = byKey[k]
      for (const e of (ve.data || []) as any[]) {
        const a = toDraft[e.from_node],
          b = toDraft[e.to_node]
        const d = edges.find(x => x.from_node === a && x.to_node === b && (x.branch || '') === (e.branch || ''))
        if (d) edgeToDraft[e.id] = d.id
      }
    }
    const flow: Record<string, FlowRow> = {},
      runNode: Record<string, string> = {},
      fired: Record<string, boolean> = {}
    for (const row of (fl.data || []) as FlowRow[]) {
      const d = toDraft[row.node_id]
      if (d) {
        flow[d] = row
        runNode[d] = row.node_id
      }
    }
    for (const x of (re.data || []) as any[]) {
      const d = edgeToDraft[x.edge_id]
      if (d) fired[d] = fired[d] || x.fired
    }
    setRmap({ flow, fired, runNode })
    setReplay({
      ...r,
      flow_status: (sh.data as any)?.flow_status || r.flow_status,
      reference: (sh.data as any)?.reference || r.reference,
      done: Object.values(flow).filter(x => x.status === 'DONE' || x.status === 'SKIPPED').length,
      total: Object.keys(flow).length,
    })
  }
  useEffect(() => {
    if (!replay || replay.flow_status !== 'RUNNING') return
    const iv = setInterval(() => loadReplay(replay), 2500)
    return () => clearInterval(iv)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- poll keyed on the run, not on each replay update
  }, [replay?.id, replay?.flow_status, nodes, edges])

  // ── Results of AI boxes and sub-workflows (usable as {{vars.…}} and in rules)
  function aiFieldsOf(x: WNode): FField[] {
    const key = x.config?.out_key || 'result',
      t = title(x)
    const mk = (f: string, l: string, ty = 'TEXT') => ({
      step_id: 'vars',
      field_key: `${key}.${f}`,
      label: `${t} · ${l}`,
      field_type: ty,
    })
    if (x.kind === 'AI_AGENT') return [mk('answer', 'Answer'), mk('confidence', 'Confidence', 'NUMBER')]
    if (x.kind === 'AI_ROUTER')
      return [mk('category', 'Category'), mk('confidence', 'Confidence', 'NUMBER'), mk('reason', 'Reason')]
    if (x.kind === 'AI_EXTRACT')
      return [
        ...(x.config?.fields || [])
          .filter((f: any) => f.key)
          .map((f: any) => mk(f.key, f.label || f.key, f.type === 'number' ? 'NUMBER' : 'TEXT')),
        mk('confidence', 'Confidence', 'NUMBER'),
      ]
    if (x.kind === 'AI_WRITE') return [mk('text', 'Text')]
    if (x.kind === 'AI_GUARD') return [mk('safe', 'Safe (true/false)'), mk('reason', 'Reason')]
    if (x.kind === 'SUBFLOW') return [mk('reference', 'Reference'), mk('status', 'Status')]
    return []
  }
  const aiFields = nodes.filter(x => AI_KINDS.includes(x.kind) || x.kind === 'SUBFLOW').flatMap(aiFieldsOf)
  const allFields = [...fields, ...aiFields]

  // ── Data menu for a box: what is known at that point of the flow ───────
  function varsFor(n: WNode | null): VarGroup[] {
    const g: VarGroup[] = [
      {
        title: 'This shipment',
        items: [
          { token: 'shipment.reference', label: 'Reference' },
          { token: 'shipment.status', label: 'Status' },
          { token: 'shipment.created_at', label: 'Created on' },
        ],
      },
      {
        title: 'General',
        items: [
          { token: 'company', label: 'Company name' },
          { token: 'created_by', label: 'Person who started it' },
          { token: 'today', label: "Today's date" },
        ],
      },
    ]
    const sample = start?.config?.sample
    const flat = (o: any, p = ''): string[] =>
      o && typeof o === 'object' && !Array.isArray(o)
        ? Object.keys(o).flatMap(k =>
            typeof o[k] === 'object' && o[k] && !Array.isArray(o[k]) ? flat(o[k], p + k + '.') : [p + k],
          )
        : []
    const tk = typeof sample === 'object' ? flat(sample) : []
    g.push({
      title: 'Starting data (trigger)',
      items: (tk.length ? tk : ['reference']).map(k => ({ token: 'trigger.' + k, label: k.replace(/[._]/g, ' ') })),
    })
    const up = new Set<string>()
    if (n) {
      const q = [n.id]
      while (q.length) {
        const id = q.shift()!
        for (const e of edges)
          if (e.to_node === id && !up.has(e.from_node)) {
            up.add(e.from_node)
            q.push(e.from_node)
          }
      }
    }
    for (const x of nodes.filter(
      x => (n ? up.has(x.id) : true) && (AI_KINDS.includes(x.kind) || x.kind === 'SUBFLOW'),
    )) {
      const items = aiFieldsOf(x).map(f => ({
        token: `vars.${f.field_key}`,
        label: f.label.split(' · ').pop() || f.field_key,
      }))
      if (items.length) g.push({ title: `${KIND[x.kind].label} · ${title(x)}`, items })
    }
    const upSteps = n ? nodes.filter(x => up.has(x.id) && x.step_id).map(x => x.step_id!) : steps.map(s => s.id)
    for (const sid of Array.from(new Set(upSteps))) {
      const fs = fields.filter(f => f.step_id === sid && !['TABLE', 'ATTACHMENT', 'OLE_OBJECT'].includes(f.field_type))
      if (fs.length)
        g.push({
          title: `Form · ${steps.find(s => s.id === sid)?.name || 'Step'}`,
          items: fs.map(f => ({ token: 'form.' + f.field_key, label: f.label })),
        })
    }
    return g
  }

  if (loading)
    return (
      <Panel>
        <Empty>LOADING THE WORKFLOW…</Empty>
      </Panel>
    )

  if (!start)
    return (
      <Panel>
        {toast}
        <div style={{ padding: '28px 24px', textAlign: 'center' }}>
          <div style={{ fontFamily: exo, fontSize: 15, color: C.text, marginBottom: 6 }}>
            This template has no workflow yet
          </div>
          <div style={{ fontSize: 13, color: C.muted, maxWidth: 540, margin: '0 auto 16px' }}>
            Create it to place boxes on a canvas, connect them with arrows, add Yes/No and If/Else paths, timers,
            approvals, emails and calls to other apps.
            {steps.length > 0 ? ` The ${steps.length} existing steps are placed one after another to start with.` : ''}
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Btn
              onClick={() =>
                run(() => supabase.rpc('fn_flow_init', { p_template: templateId }), 'Workflow created', false)
              }
              disabled={busy || ro}
            >
              {busy ? 'CREATING…' : 'CREATE WORKFLOW'}
            </Btn>
            <Btn variant="ghost" color={C.blue} disabled={ro} onClick={() => setShowGallery(true)}>
              START FROM A READY-MADE ONE
            </Btn>
            <Btn variant="ghost" color={C.purple} disabled={ro} onClick={() => setShowDescribe(true)}>
              ✨ DESCRIBE IT IN WORDS
            </Btn>
          </div>
        </div>
        {showGallery && (
          <GalleryDrawer
            templateId={templateId}
            hasBoxes={false}
            onClose={() => setShowGallery(false)}
            onBuilt={async () => {
              setShowGallery(false)
              centred.current = false
              await load()
              onChanged?.()
            }}
          />
        )}
        {showDescribe && (
          <DescribeDrawer
            templateId={templateId}
            hasBoxes={false}
            connected={!!ai?.connected}
            onClose={() => setShowDescribe(false)}
            onBuilt={async () => {
              setShowDescribe(false)
              centred.current = false
              await load()
              onChanged?.()
            }}
          />
        )}
      </Panel>
    )

  const errors = issues.filter(i => i.severity === 'ERROR').length
  const warns = issues.filter(i => i.severity === 'WARNING').length
  const status = !tpl?.flow_version
    ? { t: 'DRAFT · NOT PUBLISHED', c: C.amber }
    : tpl.flow_dirty
      ? { t: `PUBLISHED v${tpl.flow_version} · UNPUBLISHED CHANGES`, c: C.orange }
      : { t: `PUBLISHED v${tpl.flow_version} · LIVE`, c: C.green }
  const linking = drag.current?.mode === 'link' ? drag.current : null

  // arrows, with ends inside closed folders pointed at the folder
  const drawn: { e: WEdge; a: WNode; b: WNode; redirected: boolean }[] = []
  const seen = new Set<string>()
  for (const e of edges) {
    const ai = visId(e.from_node),
      bi = visId(e.to_node)
    if (ai === bi) continue
    const a = anyNode(ai),
      b = anyNode(bi)
    if (!a || !b) continue
    const redirected = ai !== e.from_node || bi !== e.to_node
    const key = redirected ? `${ai}|${bi}|${ai === e.from_node ? e.branch : ''}` : e.id
    if (seen.has(key)) continue
    seen.add(key)
    drawn.push({ e, a, b, redirected })
  }

  // mini-map
  const mmItems = [
    ...visible.map(n => ({ x: n.pos_x - W / 2, y: n.pos_y, w: W, h: H, c: KIND[n.kind].color, s: sel.has(n.id) })),
    ...Object.values(gnodes).map(g => ({ x: g.pos_x - W / 2, y: g.pos_y, w: W, h: H, c: C.blue, s: false })),
    ...stickies.map(a => ({ x: a.pos_x, y: a.pos_y, w: a.width, h: 70, c: NOTE_COLORS[a.color] || C.amber, s: false })),
  ]
  const mm = (() => {
    if (!mmItems.length) return null
    const x0 = Math.min(...mmItems.map(i => i.x)) - 80,
      y0 = Math.min(...mmItems.map(i => i.y)) - 80
    const x1 = Math.max(...mmItems.map(i => i.x + i.w)) + 80,
      y1 = Math.max(...mmItems.map(i => i.y + i.h)) + 80
    const s = Math.min(190 / (x1 - x0), 120 / (y1 - y0))
    return { x0, y0, s, w: (x1 - x0) * s, h: (y1 - y0) * s }
  })()
  function mmJump(e: React.PointerEvent<SVGSVGElement>) {
    if (!mm) return
    const r = e.currentTarget.getBoundingClientRect()
    const wx = mm.x0 + (e.clientX - r.left) / mm.s,
      wy = mm.y0 + (e.clientY - r.top) / mm.s
    setPan({ x: box.w / 2 - wx * zoom, y: box.h / 2 - wy * zoom })
  }

  const tbtn = (
    label: string,
    onClick: () => void,
    opts: { disabled?: boolean; title?: string; color?: string } = {},
  ) => (
    <button
      type="button"
      onClick={onClick}
      disabled={opts.disabled}
      title={opts.title}
      style={{
        cursor: opts.disabled ? 'default' : 'pointer',
        opacity: opts.disabled ? 0.4 : 1,
        fontFamily: mono,
        fontSize: 12,
        minWidth: 28,
        height: 26,
        padding: '0 8px',
        borderRadius: 6,
        border: `1px solid ${C.border}`,
        background: C.surface,
        color: opts.color || C.sec,
      }}
    >
      {label}
    </button>
  )

  return (
    <div
      ref={rootRef}
      style={
        fs
          ? {
              background: 'var(--byk-bg)',
              padding: 14,
              height: '100vh',
              overflow: 'auto',
              ...(fsPage ? { position: 'fixed' as const, inset: 0, zIndex: 2000 } : {}),
            }
          : undefined
      }
    >
      {toast}
      {lock && !lock.mine && (
        <div
          role="status"
          style={{
            display: 'flex',
            gap: 10,
            alignItems: 'center',
            padding: '9px 12px',
            marginBottom: 10,
            borderRadius: 8,
            border: `1px solid ${C.amber}55`,
            background: `${C.amber}12`,
            fontSize: 13,
            color: C.sec,
          }}
        >
          <span aria-hidden>🔒</span>
          <span style={{ flex: 1 }}>
            {lock.can_edit ? (
              <>
                <b style={{ color: C.text }}>{lock.by || 'Someone'}</b> is editing this workflow
                {lock.since ? ` (since ${ago(lock.since)})` : ''}. You can look around; it refreshes every 30 seconds
                and unlocks when they leave.
              </>
            ) : (
              'View only: only logistics managers can change workflows.'
            )}
          </span>
          {lock.can_edit && (
            <Btn small variant="ghost" color={C.amber} onClick={takeOver}>
              TAKE OVER
            </Btn>
          )}
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 10 }}>
        <Badge color={status.c}>{status.t}</Badge>
        {tpl?.flow_published_at && (
          <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>
            LAST PUBLISHED {new Date(tpl.flow_published_at).toLocaleString()}
          </span>
        )}
        <span style={{ flex: 1 }} />
        <Btn small variant="ghost" color={fs ? C.blue : C.sec} onClick={toggleFs}>
          {fs ? '⤡ EXIT FULL SCREEN' : '⤢ FULL SCREEN'}
        </Btn>
        <Btn small variant="ghost" color={C.purple} disabled={ro} onClick={() => setShowDescribe(true)}>
          ✨ DESCRIBE IT
        </Btn>
        <Btn small variant="ghost" color={C.sec} disabled={ro} onClick={() => setShowGallery(true)}>
          READY-MADE
        </Btn>
        <Btn small variant="ghost" color={ai?.connected ? C.green : C.amber} onClick={() => setShowAi(true)}>
          AI SETTINGS
        </Btn>
        <Btn small variant="ghost" color={C.purple} disabled={!lock?.can_edit} onClick={() => setTesting(true)}>
          ▶ TEST RUN
        </Btn>
        <Btn small variant="ghost" color={replay ? C.blue : C.sec} onClick={() => setPicker(p => !p)}>
          {replay ? 'REPLAYING…' : 'REPLAY A RUN'}
        </Btn>
        <Btn small variant="ghost" color={C.sec} onClick={() => setShowHistory(true)}>
          HISTORY
        </Btn>
        <Btn
          small
          variant="ghost"
          color={C.sec}
          disabled={ro}
          onClick={async () => {
            await run(() => supabase.rpc('fn_flow_autolayout', { p_template: templateId }), 'Tidied up')
            setTimeout(fit, 60)
          }}
        >
          TIDY UP
        </Btn>
        <Btn small variant="ghost" color={speed ? C.red : C.sec} onClick={toggleSpeed}>
          {speed ? 'HIDE SPEED' : 'SHOW SPEED'}
        </Btn>
        <Btn small variant="ghost" color={errors ? C.red : warns ? C.amber : C.sec} onClick={check}>
          CHECK FOR MISTAKES · {errors}✕ {warns}!
        </Btn>
        {!!tpl?.flow_version && tpl.flow_dirty && (
          <Btn small variant="ghost" color={C.muted} onClick={discard} disabled={busy || ro}>
            DISCARD CHANGES
          </Btn>
        )}
        <Btn small onClick={publish} disabled={busy || ro || (!!tpl?.flow_version && !tpl.flow_dirty)}>
          {tpl?.flow_version ? 'PUBLISH CHANGES' : 'TURN ON · PUBLISH'}
        </Btn>
        {!!tpl?.flow_version && (
          <Btn small variant="ghost" color={C.green} onClick={startRun}>
            ▶ START A RUN
          </Btn>
        )}
      </div>

      <div style={{ display: 'flex', gap: 10, alignItems: 'stretch' }}>
        {!ro && (
          <div style={{ width: 150, flex: '0 0 150px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>
              DRAG ONTO THE CANVAS
            </div>
            {PALETTE.map(k => (
              <button
                key={k}
                type="button"
                draggable
                onDragStart={e => e.dataTransfer.setData('text/flow-kind', k)}
                onClick={() => setAdding({ kind: k, slot: centreSlot() })}
                title={KIND[k].hint}
                style={{
                  display: 'flex',
                  gap: 8,
                  alignItems: 'center',
                  cursor: 'grab',
                  textAlign: 'left',
                  padding: '7px 8px',
                  borderRadius: 8,
                  border: `1px solid ${KIND[k].color}44`,
                  background: `${KIND[k].color}10`,
                  color: C.text,
                }}
              >
                <span
                  aria-hidden
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    display: 'grid',
                    placeItems: 'center',
                    background: `${KIND[k].color}26`,
                    color: KIND[k].color,
                    fontSize: 13,
                  }}
                >
                  {KIND[k].icon}
                </span>
                <span style={{ fontFamily: mono, fontSize: 12, letterSpacing: '0.03em' }}>{KIND[k].label}</span>
              </button>
            ))}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontFamily: mono,
                fontSize: 12,
                color: C.faint,
                letterSpacing: '0.03em',
                marginTop: 6,
              }}
            >
              AI AND BUILDING BLOCKS{' '}
              {ai && (
                <span
                  title={ai.connected ? 'AI connected' : 'No AI key yet: AI boxes take their fallback arrow'}
                  style={{ width: 7, height: 7, borderRadius: '50%', background: ai.connected ? C.green : C.amber }}
                />
              )}
            </div>
            {AI_PALETTE.map(k => (
              <button
                key={k}
                type="button"
                draggable
                onDragStart={e => e.dataTransfer.setData('text/flow-kind', k)}
                onClick={() => setAdding({ kind: k, slot: centreSlot() })}
                title={KIND[k].hint}
                style={{
                  display: 'flex',
                  gap: 8,
                  alignItems: 'center',
                  cursor: 'grab',
                  textAlign: 'left',
                  padding: '7px 8px',
                  borderRadius: 8,
                  border: `1px solid ${KIND[k].color}44`,
                  background: `${KIND[k].color}10`,
                  color: C.text,
                }}
              >
                <span
                  aria-hidden
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    display: 'grid',
                    placeItems: 'center',
                    background: `${KIND[k].color}26`,
                    color: KIND[k].color,
                    fontSize: 13,
                  }}
                >
                  {KIND[k].icon}
                </span>
                <span style={{ fontFamily: mono, fontSize: 12, letterSpacing: '0.03em' }}>{KIND[k].label}</span>
              </button>
            ))}
            <button
              type="button"
              draggable
              onDragStart={e => e.dataTransfer.setData('text/flow-kind', 'NOTE')}
              onClick={() => addNote()}
              title="A coloured note to explain a path to your team"
              style={{
                display: 'flex',
                gap: 8,
                alignItems: 'center',
                cursor: 'grab',
                textAlign: 'left',
                padding: '7px 8px',
                borderRadius: 8,
                border: `1px dashed ${C.amber}88`,
                background: `${C.amber}0c`,
                color: C.text,
              }}
            >
              <span
                aria-hidden
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 4,
                  display: 'grid',
                  placeItems: 'center',
                  background: `${C.amber}30`,
                  color: C.amber,
                  fontSize: 13,
                }}
              >
                ✎
              </span>
              <span style={{ fontFamily: mono, fontSize: 12, letterSpacing: '0.03em' }}>STICKY NOTE</span>
            </button>
            <div style={{ fontSize: 12, color: C.faint, lineHeight: 1.55, marginTop: 6 }}>
              Drag a box's bottom dot onto another box to draw an arrow. Shift + click or Shift + drag selects several
              boxes.
              <br />
              <br />
              Ctrl+Z undo · Ctrl+Y redo · Ctrl+C / Ctrl+V copy and paste · Ctrl+D duplicate · Ctrl+G folder · Delete
              removes · Ctrl + scroll zooms · 0 fits.
            </div>
          </div>
        )}

        <div
          ref={boxRef}
          onPointerDown={e => onDown(e, 'pan')}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onWheel={onWheel}
          onDragOver={e => e.preventDefault()}
          onDrop={dropNew}
          style={{
            position: 'relative',
            flex: 1,
            height: fs ? 'calc(100vh - 130px)' : '72vh',
            minHeight: 480,
            overflow: 'hidden',
            borderRadius: 12,
            border: `1px solid ${C.border}`,
            backgroundColor: C.bg,
            backgroundImage: `radial-gradient(${C.border} 1px, transparent 1px)`,
            backgroundSize: `${18 * zoom}px ${18 * zoom}px`,
            backgroundPosition: `${pan.x}px ${pan.y}px`,
            touchAction: 'none',
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: '0 0',
            }}
          >
            {/* open folders sit behind everything */}
            {groups
              .filter(g => !g.collapsed)
              .map(g => {
                const b = gbox(g)
                if (!b) return null
                return (
                  <div
                    key={g.id}
                    style={{
                      position: 'absolute',
                      left: b.x0,
                      top: b.y0,
                      width: b.x1 - b.x0,
                      height: b.y1 - b.y0,
                      borderRadius: 16,
                      border: `1.5px dashed ${C.blue}66`,
                      background: `${C.blue}08`,
                      pointerEvents: 'none',
                    }}
                  >
                    <div
                      onPointerDown={e => onDown(e, 'group', g.id)}
                      style={{
                        pointerEvents: 'auto',
                        position: 'absolute',
                        left: 12,
                        top: -13,
                        display: 'flex',
                        gap: 6,
                        alignItems: 'center',
                        cursor: ro ? 'default' : 'move',
                        background: C.surface,
                        border: `1px solid ${C.blue}66`,
                        borderRadius: 999,
                        padding: '3px 10px',
                      }}
                    >
                      <span aria-hidden>📁</span>
                      <span style={{ fontFamily: exo, fontSize: 13, fontWeight: 600, color: C.text }}>{g.text}</span>
                      <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{b.count} BOXES</span>
                      <button
                        type="button"
                        onPointerDown={e => e.stopPropagation()}
                        onClick={() => toggleGroup(g)}
                        title="Close the folder into one box"
                        style={{
                          cursor: 'pointer',
                          border: 'none',
                          background: 'none',
                          color: C.blue,
                          fontFamily: mono,
                          fontSize: 12,
                        }}
                      >
                        CLOSE
                      </button>
                      {!ro && (
                        <button
                          type="button"
                          onPointerDown={e => e.stopPropagation()}
                          onClick={() => renameGroup(g)}
                          style={{
                            cursor: 'pointer',
                            border: 'none',
                            background: 'none',
                            color: C.muted,
                            fontFamily: mono,
                            fontSize: 12,
                          }}
                        >
                          RENAME
                        </button>
                      )}
                      {!ro && (
                        <button
                          type="button"
                          onPointerDown={e => e.stopPropagation()}
                          onClick={() => ungroup(g)}
                          title="Remove the folder; the boxes stay"
                          style={{
                            cursor: 'pointer',
                            border: 'none',
                            background: 'none',
                            color: C.red,
                            fontFamily: mono,
                            fontSize: 12,
                          }}
                        >
                          UNGROUP
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}

            <svg
              style={{
                position: 'absolute',
                left: -5000,
                top: -5000,
                width: 10000,
                height: 10000,
                overflow: 'visible',
                pointerEvents: 'none',
              }}
              viewBox="-5000 -5000 10000 10000"
            >
              <defs>
                <marker
                  id="flowarr"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M0,0 L10,5 L0,10 z" fill={accent} />
                </marker>
              </defs>
              {drawn.map(({ e, a, b, redirected }) => {
                const ruled = (e.config?.rules || []).length > 0,
                  isElse = !!e.config?.is_else
                const fired = replay ? rmap.fired[e.id] : undefined
                const col = replay
                  ? fired
                    ? C.green
                    : C.muted
                  : redirected
                    ? C.muted
                    : e.branch === 'YES'
                      ? C.green
                      : e.branch === 'NO'
                        ? C.red
                        : e.config?.fallback
                          ? C.amber
                          : e.config?.category
                            ? KIND.AI_ROUTER.color
                            : ruled
                              ? C.orange
                              : isElse
                                ? C.muted
                                : accent
                return (
                  <path
                    key={e.id}
                    d={path(outPt(a, a.id === e.from_node ? e.branch : null), inPt(b))}
                    fill="none"
                    stroke={col}
                    strokeWidth={replay && fired ? 3 : 1.6}
                    strokeDasharray={
                      (replay ? fired === false : isElse || redirected || e.config?.fallback) ? '5 4' : undefined
                    }
                    markerEnd="url(#flowarr)"
                    opacity={replay ? (fired ? 1 : fired === false ? 0.45 : 0.2) : 0.9}
                  />
                )
              })}
              {linkTo &&
                linking?.id &&
                (() => {
                  const a = nodeById(linking.id!)
                  return a ? (
                    <path
                      d={path(outPt(a, linking.branch || null), linkTo)}
                      fill="none"
                      stroke={accent}
                      strokeWidth={1.6}
                      strokeDasharray="4 4"
                    />
                  ) : null
                })()}
            </svg>

            {drawn
              .filter(x => !x.redirected)
              .map(({ e, a, b }) => {
                const p1 = outPt(a, e.branch),
                  p2 = inPt(b)
                const mx = (p1.x + p2.x) / 2 + (p2.y < p1.y ? (p2.x >= p1.x ? 1 : -1) * (W / 2 + 60) : 0),
                  my = (p1.y + p2.y) / 2
                const rules: Rule[] = e.config?.rules || []
                const txt = e.branch
                  ? branchLabel(a, e.branch)
                  : e.config?.fallback
                    ? 'FALLBACK'
                    : e.config?.category
                      ? e.config.category
                      : rules.length
                        ? ruleText(rules, e.config?.match || 'ALL', allFields)
                        : e.config?.is_else
                          ? 'ELSE'
                          : a.kind === 'AI_ROUTER'
                            ? 'CHOOSE CATEGORY'
                            : ''
                const col =
                  e.branch === 'YES'
                    ? C.green
                    : e.branch === 'NO'
                      ? C.red
                      : e.config?.fallback
                        ? C.amber
                        : e.config?.category
                          ? KIND.AI_ROUTER.color
                          : rules.length
                            ? C.orange
                            : C.muted
                return (
                  <div
                    key={e.id}
                    style={{
                      position: 'absolute',
                      left: mx,
                      top: my,
                      transform: 'translate(-50%,-50%)',
                      display: 'flex',
                      gap: 4,
                      alignItems: 'center',
                    }}
                  >
                    <button
                      type="button"
                      onPointerDown={ev => ev.stopPropagation()}
                      onClick={() => setEdgeEdit(e)}
                      title="Arrow settings and rules"
                      style={{
                        cursor: 'pointer',
                        maxWidth: 180,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        fontFamily: mono,
                        fontSize: 12,
                        letterSpacing: '0.01em',
                        color: col,
                        border: `1px solid ${col}66`,
                        background: C.surface,
                        borderRadius: 999,
                        padding: txt ? '2px 8px' : '2px 6px',
                      }}
                    >
                      {txt || '⋯'}
                    </button>
                    {!ro && (
                      <button
                        type="button"
                        onPointerDown={ev => ev.stopPropagation()}
                        title="Insert a box here"
                        onClick={() =>
                          setAdding({
                            kind: 'TASK',
                            slot: {
                              after: a.id,
                              branch: e.branch,
                              before: b.id,
                              x: Math.round(mx),
                              y: Math.round(my - H / 2),
                            },
                          })
                        }
                        style={{
                          cursor: 'pointer',
                          width: 18,
                          height: 18,
                          borderRadius: '50%',
                          border: `1px dashed ${accent}`,
                          background: C.bg,
                          color: accent,
                          fontSize: 13,
                          lineHeight: '14px',
                          padding: 0,
                        }}
                      >
                        +
                      </button>
                    )}
                  </div>
                )
              })}

            {stickies.map(a => {
              const col = NOTE_COLORS[a.color] || C.amber
              const editingThis = noteEdit === a.id
              return (
                <div
                  key={a.id}
                  style={{
                    position: 'absolute',
                    left: a.pos_x,
                    top: a.pos_y,
                    width: a.width,
                    minHeight: 70,
                    boxSizing: 'border-box',
                    borderRadius: 6,
                    background: `color-mix(in srgb, ${col} 16%, ${'var(--byk-surface)'})`,
                    border: `1px solid ${col}88`,
                    boxShadow: '0 6px 16px rgba(0,0,0,0.2)',
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  <div
                    onPointerDown={e => onDown(e, 'note', a.id)}
                    style={{
                      display: 'flex',
                      gap: 4,
                      alignItems: 'center',
                      padding: '4px 6px',
                      cursor: ro ? 'default' : 'move',
                      borderBottom: `1px solid ${col}44`,
                    }}
                  >
                    {!ro &&
                      Object.entries(NOTE_COLORS).map(([k, v]) => (
                        <button
                          key={k}
                          type="button"
                          aria-label={`${k} note`}
                          onPointerDown={e => e.stopPropagation()}
                          onClick={() => saveNote(a, { color: k })}
                          style={{
                            width: 10,
                            height: 10,
                            padding: 0,
                            borderRadius: '50%',
                            cursor: 'pointer',
                            background: v,
                            border: a.color === k ? `2px solid ${C.text}` : '1px solid transparent',
                          }}
                        />
                      ))}
                    <span style={{ flex: 1 }} />
                    {!ro && (
                      <button
                        type="button"
                        aria-label="Delete note"
                        onPointerDown={e => e.stopPropagation()}
                        onClick={() =>
                          run(() => supabase.from('workflow_annotations').delete().eq('id', a.id), 'Note removed')
                        }
                        style={{
                          cursor: 'pointer',
                          border: 'none',
                          background: 'none',
                          color: C.muted,
                          fontSize: 13,
                          padding: 0,
                        }}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  {editingThis ? (
                    <textarea
                      autoFocus
                      value={noteText}
                      onChange={e => setNoteText(e.target.value)}
                      onBlur={() => saveNote(a, { text: noteText })}
                      onPointerDown={e => e.stopPropagation()}
                      onKeyDown={e => {
                        if (e.key === 'Escape') setNoteEdit(null)
                      }}
                      rows={4}
                      placeholder="Why does this path exist?"
                      style={{
                        flex: 1,
                        resize: 'none',
                        border: 'none',
                        outline: 'none',
                        background: 'transparent',
                        color: C.text,
                        fontFamily: exo,
                        fontSize: 13,
                        padding: 8,
                      }}
                    />
                  ) : (
                    <div
                      onPointerDown={e => e.stopPropagation()}
                      onClick={() => {
                        if (!ro) {
                          setNoteEdit(a.id)
                          setNoteText(a.text)
                        }
                      }}
                      style={{
                        padding: 8,
                        fontSize: 13,
                        color: a.text ? C.text : C.faint,
                        whiteSpace: 'pre-wrap',
                        cursor: ro ? 'default' : 'text',
                        lineHeight: 1.45,
                      }}
                    >
                      {a.text || 'Click to write a note'}
                    </div>
                  )}
                </div>
              )
            })}

            {Object.values(gnodes).map(g => (
              <div
                key={g.id}
                data-node={g.id}
                onPointerDown={e => onDown(e, 'node', g.id)}
                title="Click to open the folder; drag to move it"
                style={{
                  position: 'absolute',
                  left: g.pos_x - W / 2,
                  top: g.pos_y,
                  width: W,
                  height: H,
                  boxSizing: 'border-box',
                  cursor: 'pointer',
                  userSelect: 'none',
                  background: C.surface,
                  border: `1.5px solid ${C.blue}88`,
                  borderRadius: 12,
                  padding: '10px 12px',
                  display: 'flex',
                  gap: 10,
                  boxShadow: `4px 4px 0 -1px ${C.surface}, 4px 4px 0 0 ${C.blue}55, 8px 8px 0 -1px ${C.surface}, 8px 8px 0 0 ${C.blue}33, 0 8px 20px rgba(0,0,0,0.22)`,
                }}
              >
                <span
                  aria-hidden
                  style={{
                    flex: '0 0 30px',
                    height: 30,
                    borderRadius: 8,
                    display: 'grid',
                    placeItems: 'center',
                    background: `${C.blue}22`,
                    color: C.blue,
                    fontSize: 14,
                  }}
                >
                  📁
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <Badge color={C.blue}>FOLDER · {g.count} BOXES</Badge>
                  <span
                    style={{
                      display: 'block',
                      fontFamily: exo,
                      fontWeight: 600,
                      fontSize: 14,
                      color: C.text,
                      marginTop: 4,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {g.label}
                  </span>
                  <span style={{ display: 'block', fontSize: 12, color: C.faint, marginTop: 3 }}>Click to open</span>
                </span>
              </div>
            ))}

            {visible.map(n => {
              const k = KIND[n.kind],
                st = stepOf(n),
                errs = issueFor(n.id)
              const bad = errs.some(i => i.severity === 'ERROR'),
                warn = !bad && errs.length > 0
              const sp = speed?.[speedKey(n)]
              const picked = sel.has(n.id),
                mark = diff?.marks[n.id]
              const rr = replay ? rmap.flow[n.id] : undefined
              const rcol = rr ? RUN_COLOR[rr.status] : undefined
              const border = rcol
                ? rcol
                : replay
                  ? C.border
                  : picked
                    ? accent
                    : mark === 'ADDED'
                      ? C.green
                      : mark === 'CHANGED'
                        ? C.amber
                        : bad
                          ? C.red
                          : warn
                            ? C.amber
                            : hover === n.id
                              ? accent
                              : slowest === n.id
                                ? C.red
                                : `${k.color}66`
              const sub =
                n.kind === 'TASK' || n.kind === 'DECISION'
                  ? [
                      st ? phases.find(p => p.id === st.phase_id)?.name : '',
                      st?.sla_hours ? `SLA ${st.sla_hours}h` : '',
                      st && !assigned.has(st.id) ? 'NOT ASSIGNED' : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : n.kind === 'APPROVAL'
                    ? n.config?.approver === 'ASSIGNMENTS'
                      ? 'Approver: assigned departments'
                      : "Approver: starter's manager"
                    : n.kind === 'WAIT'
                      ? `Wait ${n.config?.amount || '?'} ${n.config?.unit || 'days'}`
                      : n.kind === 'CONDITION'
                        ? n.config?.rules?.length
                          ? ruleText(n.config.rules, n.config.match, fields)
                          : 'No rule yet'
                        : n.kind === 'EMAIL'
                          ? `To: ${[...(Array.isArray(n.config?.to) ? n.config.to : []), ...(n.config?.department_ids || []).map((d: string) => depts.find(x => x.id === d)?.name)].filter(Boolean).join(', ') || 'nobody yet'}`
                          : n.kind === 'WEBHOOK'
                            ? n.config?.url
                              ? `${n.config?.method || 'POST'} ${n.config.url}`
                              : 'No web address yet'
                            : n.kind === 'NOTIFY'
                              ? `To: ${[...(n.config?.department_ids || []).map((d: string) => depts.find(x => x.id === d)?.name), ...(n.config?.function_ids || []).map((f: string) => fns.find(x => x.id === f)?.name)].filter(Boolean).join(', ') || 'everyone'}`
                              : n.kind === 'AI_AGENT'
                                ? (n.config?.goal ? `Goal: ${n.config.goal}` : 'No goal yet') +
                                  ((n.config?.tools || []).length ? ` · ${(n.config.tools || []).length} tools` : '')
                                : n.kind === 'AI_ROUTER'
                                  ? (n.config?.categories || []).length
                                    ? (n.config.categories || []).map((c: any) => c.name).join(' / ')
                                    : 'No categories yet'
                                  : n.kind === 'AI_EXTRACT'
                                    ? (n.config?.fields || []).length
                                      ? `Finds: ${(n.config.fields || []).map((f: any) => f.label || f.key).join(', ')}`
                                      : 'No fields yet'
                                    : n.kind === 'AI_WRITE'
                                      ? n.config?.instruction
                                        ? `${n.config.style || 'free'}: ${n.config.instruction}`
                                        : 'No instruction yet'
                                      : n.kind === 'AI_GUARD'
                                        ? n.config?.text
                                          ? `Checks ${n.config.text}`
                                          : 'No text to check yet'
                                        : n.kind === 'SUBFLOW'
                                          ? n.config?.template_id
                                            ? `Runs “${tplList.find(t => t.id === n.config.template_id)?.name || 'another workflow'}”`
                                            : 'No workflow chosen yet'
                                          : n.kind === 'START'
                                            ? 'Trigger'
                                            : ''
              const warnSub = /NOT ASSIGNED|nobody|No rule|No web|yet$/.test(sub)
              return (
                <div
                  key={n.id}
                  data-node={n.id}
                  onPointerDown={e => onDown(e, 'node', n.id)}
                  style={{
                    position: 'absolute',
                    left: n.pos_x - W / 2,
                    top: n.pos_y,
                    width: W,
                    height: H,
                    boxSizing: 'border-box',
                    cursor: 'pointer',
                    userSelect: 'none',
                    background: picked ? `color-mix(in srgb, ${accent} 10%, var(--byk-surface))` : C.surface,
                    border: `${picked || mark ? 2 : 1.5}px solid ${border}`,
                    borderRadius: n.kind === 'START' || n.kind === 'END' ? 30 : 12,
                    padding: '10px 12px',
                    boxShadow: rcol
                      ? `0 0 0 3px ${rcol}22, 0 8px 20px rgba(0,0,0,0.22)`
                      : `0 0 0 1px ${k.color}10, 0 8px 20px rgba(0,0,0,0.22)`,
                    display: 'flex',
                    gap: 10,
                    opacity: replay ? (!rr ? 0.35 : rr.status === 'SKIPPED' ? 0.5 : 1) : 1,
                    animation:
                      rr && (rr.status === 'ACTIVE' || rr.status === 'RETRY')
                        ? 'bykPulse 1.4s ease-in-out infinite'
                        : undefined,
                  }}
                >
                  <span
                    aria-hidden
                    style={{
                      flex: '0 0 30px',
                      height: 30,
                      borderRadius: '50%',
                      display: 'grid',
                      placeItems: 'center',
                      background: `${k.color}22`,
                      color: k.color,
                      border: `1px solid ${k.color}55`,
                      fontSize: 14,
                    }}
                  >
                    {k.icon}
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                      <Badge color={k.color}>{k.label}</Badge>
                      {mark && !replay && (
                        <Badge color={mark === 'ADDED' ? C.green : C.amber}>
                          {mark === 'ADDED' ? 'NEW' : 'CHANGED'}
                        </Badge>
                      )}
                      {rr && (
                        <Badge color={rcol}>
                          {RUN_WORD[rr.status] || rr.status}
                          {rr.outcome && rr.status === 'DONE' ? ` · ${branchLabel(n, rr.outcome as any)}` : ''}{' '}
                          {dur(rr.entered_at, rr.done_at)}
                        </Badge>
                      )}
                      {n.config?.pin && (
                        <span title="Pinned output: test runs reuse it" aria-label="Pinned">
                          📌
                        </span>
                      )}
                      {sp?.avg != null && (
                        <Badge color={slowest === n.id ? C.red : C.sec}>
                          AVG {Number(sp.avg) < 1 ? `${Math.round(Number(sp.avg) * 60)}M` : `${sp.avg}H`}
                        </Badge>
                      )}
                      {!!sp?.running && <Badge color={C.blue}>{sp.running} NOW</Badge>}
                    </span>
                    <span
                      style={{
                        display: 'block',
                        fontFamily: exo,
                        fontWeight: 600,
                        fontSize: 14,
                        color: C.text,
                        marginTop: 4,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {title(n)}
                    </span>
                    <span
                      style={{
                        display: 'block',
                        fontSize: 12,
                        color: warnSub ? C.amber : C.faint,
                        marginTop: 3,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {sub}
                    </span>
                  </span>
                  {errs.length > 0 && (
                    <span
                      role="img"
                      aria-label={errs.map(i => i.message).join('. ')}
                      title={errs.map(i => `• ${i.message}`).join('\n')}
                      style={{
                        position: 'absolute',
                        right: -8,
                        top: -8,
                        minWidth: 18,
                        height: 18,
                        padding: '0 4px',
                        boxSizing: 'border-box',
                        borderRadius: 9,
                        display: 'grid',
                        placeItems: 'center',
                        background: bad ? C.red : C.amber,
                        color: '#111',
                        fontFamily: mono,
                        fontSize: 12,
                        fontWeight: 700,
                        border: `2px solid ${C.bg}`,
                      }}
                    >
                      {bad ? '!' : '?'}
                      {errs.length > 1 ? errs.length : ''}
                    </span>
                  )}
                  {n.kind !== 'START' && (
                    <span
                      aria-hidden
                      style={{
                        position: 'absolute',
                        left: W / 2 - 5,
                        top: -6,
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        background: C.bg,
                        border: `1.5px solid ${accent}`,
                      }}
                    />
                  )}
                  {n.kind !== 'END' &&
                    !ro &&
                    (BRANCHING.includes(n.kind) ? (['YES', 'NO'] as const) : [null]).map(b => (
                      <span
                        key={b || 'out'}
                        title={b ? `Drag to draw the ${branchLabel(n, b)} arrow` : 'Drag to draw an arrow'}
                        onPointerDown={e => onDown(e, 'link', n.id, b)}
                        style={{
                          position: 'absolute',
                          left: W / 2 + (b === 'YES' ? -60 : b === 'NO' ? 60 : 0) - 7,
                          top: H - 7,
                          width: 14,
                          height: 14,
                          borderRadius: '50%',
                          cursor: 'crosshair',
                          background: b === 'YES' ? C.green : b === 'NO' ? C.red : accent,
                          border: `2px solid ${C.surface}`,
                        }}
                      />
                    ))}
                  {BRANCHING.includes(n.kind) && (
                    <>
                      <span
                        style={{
                          position: 'absolute',
                          left: W / 2 - 60 - 22,
                          top: H + 9,
                          fontFamily: mono,
                          fontSize: 11,
                          color: C.green,
                        }}
                      >
                        {branchLabel(n, 'YES')}
                      </span>
                      <span
                        style={{
                          position: 'absolute',
                          left: W / 2 + 60 - 14,
                          top: H + 9,
                          fontFamily: mono,
                          fontSize: 11,
                          color: C.red,
                        }}
                      >
                        {branchLabel(n, 'NO')}
                      </span>
                    </>
                  )}
                </div>
              )
            })}

            {marquee && (
              <div
                style={{
                  position: 'absolute',
                  left: Math.min(marquee.a.x, marquee.b.x),
                  top: Math.min(marquee.a.y, marquee.b.y),
                  width: Math.abs(marquee.b.x - marquee.a.x),
                  height: Math.abs(marquee.b.y - marquee.a.y),
                  border: `1px dashed ${accent}`,
                  background: `${accent}12`,
                  pointerEvents: 'none',
                }}
              />
            )}
          </div>

          {/* top overlays: selection bar, compare banner */}
          <div
            style={{
              position: 'absolute',
              left: 10,
              right: 10,
              top: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              alignItems: 'flex-start',
              pointerEvents: 'none',
            }}
          >
            {sel.size > 0 && (
              <div
                onPointerDown={e => e.stopPropagation()}
                style={{
                  pointerEvents: 'auto',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 4,
                  alignItems: 'center',
                  padding: '5px 8px',
                  borderRadius: 8,
                  background: C.surface,
                  border: `1px solid ${accent}66`,
                  boxShadow: '0 6px 16px rgba(0,0,0,0.25)',
                }}
              >
                <span style={{ fontFamily: mono, fontSize: 12, color: C.text, marginRight: 4 }}>
                  {sel.size} SELECTED
                </span>
                {tbtn('COPY', () => copySel())}
                {tbtn('DUPLICATE', duplicate, { disabled: ro })}
                {tbtn('SELECT WHAT FOLLOWS', selectBranch, {
                  title: 'Add every box after these to the selection (a whole branch)',
                })}
                {tbtn('PUT IN FOLDER', groupSel, { disabled: ro || sel.size < 2 })}
                {tbtn('DELETE', deleteSel, { disabled: ro, color: C.red })}
                {tbtn('CLEAR', () => setSel(new Set()))}
              </div>
            )}
            {replay && (
              <div
                onPointerDown={e => e.stopPropagation()}
                style={{
                  pointerEvents: 'auto',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 8,
                  alignItems: 'center',
                  padding: '6px 10px',
                  borderRadius: 8,
                  background: C.surface,
                  border: `1px solid ${RUN_COLOR[replay.flow_status === 'COMPLETED' ? 'DONE' : replay.flow_status === 'RUNNING' ? 'ACTIVE' : 'FAILED'] || C.border}`,
                  fontSize: 13,
                  color: C.sec,
                }}
              >
                <b style={{ color: C.text }}>
                  {replay.is_test ? 'Test run' : 'Run'} {replay.reference}
                </b>
                <Badge
                  color={
                    replay.flow_status === 'COMPLETED'
                      ? C.green
                      : replay.flow_status === 'RUNNING'
                        ? C.blue
                        : replay.flow_status === 'FAILED'
                          ? C.red
                          : C.muted
                  }
                >
                  {replay.flow_status}
                </Badge>
                <span>
                  {replay.done} of {replay.total} boxes reached are finished
                  {replay.flow_status === 'RUNNING' ? ' · updating live' : ''}
                </span>
                {replay.is_test &&
                  Object.entries(rmap.flow).some(
                    ([id, r]) =>
                      r.status === 'ACTIVE' && ['TASK', 'DECISION', 'APPROVAL'].includes(nodeById(id)?.kind || ''),
                  ) && <span style={{ color: C.blue }}>· click the blue box to answer it</span>}
                <span style={{ display: 'flex', gap: 6, alignItems: 'center', fontFamily: mono, fontSize: 12 }}>
                  {(['DONE', 'ACTIVE', 'WAITING', 'FAILED', 'SKIPPED'] as const).map(s => (
                    <span key={s} style={{ display: 'flex', gap: 3, alignItems: 'center' }}>
                      <span style={{ width: 8, height: 8, borderRadius: 2, background: RUN_COLOR[s] }} />
                      {RUN_WORD[s]}
                    </span>
                  ))}
                </span>
                {tbtn('CHANGE RUN', () => setPicker(true))}
                {tbtn('EXIT REPLAY', () => {
                  setReplay(null)
                  setInspect(null)
                })}
              </div>
            )}
            {diff && (
              <div
                onPointerDown={e => e.stopPropagation()}
                style={{
                  pointerEvents: 'auto',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 8,
                  alignItems: 'center',
                  padding: '6px 10px',
                  borderRadius: 8,
                  background: C.surface,
                  border: `1px solid ${C.blue}66`,
                  fontSize: 13,
                  color: C.sec,
                  maxWidth: '100%',
                }}
              >
                <b style={{ color: C.text }}>Compared with {diff.label}:</b>
                <span style={{ color: C.green }}>
                  {Object.values(diff.marks).filter(m => m === 'ADDED').length} new
                </span>
                ·
                <span style={{ color: C.amber }}>
                  {Object.values(diff.marks).filter(m => m === 'CHANGED').length} changed
                </span>
                ·
                <span style={{ color: C.red }} title={diff.removed.join(', ')}>
                  {diff.removed.length} removed
                  {diff.removed.length
                    ? ` (${diff.removed.slice(0, 3).join(', ')}${diff.removed.length > 3 ? '…' : ''})`
                    : ''}
                </span>
                ·
                <span>
                  arrows +{diff.arrowsAdded} −{diff.arrowsRemoved}
                </span>
                {tbtn('CLOSE', () => setDiff(null))}
              </div>
            )}
          </div>

          <style>{`@keyframes bykPulse { 0%,100% { box-shadow: 0 0 0 2px ${C.blue}33, 0 8px 20px rgba(0,0,0,.22) } 50% { box-shadow: 0 0 0 8px ${C.blue}22, 0 8px 20px rgba(0,0,0,.22) } } @media (prefers-reduced-motion: reduce) { [data-node] { animation: none !important } }`}</style>
          {picker && (
            <RunPicker
              templateId={templateId}
              current={replay?.id}
              canClear={!!lock?.can_edit}
              onClose={() => setPicker(false)}
              onPick={r => {
                setPicker(false)
                loadReplay(r)
              }}
            />
          )}
          {/* mini-map */}
          {mm && (
            <div
              onPointerDown={e => e.stopPropagation()}
              style={{
                position: 'absolute',
                left: 10,
                bottom: 10,
                padding: 4,
                borderRadius: 8,
                background: C.surface,
                border: `1px solid ${C.border}`,
                opacity: 0.95,
              }}
            >
              <svg
                width={mm.w}
                height={mm.h}
                style={{ display: 'block', cursor: 'pointer' }}
                aria-label="Map of the whole workflow; click to jump"
                onPointerDown={e => {
                  mmJump(e)
                  e.currentTarget.setPointerCapture(e.pointerId)
                }}
                onPointerMove={e => {
                  if (e.buttons === 1) mmJump(e)
                }}
              >
                {mmItems.map((i, k) => (
                  <rect
                    key={k}
                    x={(i.x - mm.x0) * mm.s}
                    y={(i.y - mm.y0) * mm.s}
                    width={Math.max(2, i.w * mm.s)}
                    height={Math.max(2, i.h * mm.s)}
                    rx={1.5}
                    fill={i.s ? accent : i.c}
                    opacity={i.s ? 0.95 : 0.6}
                  />
                ))}
                <rect
                  x={(-pan.x / zoom - mm.x0) * mm.s}
                  y={(-pan.y / zoom - mm.y0) * mm.s}
                  width={(box.w / zoom) * mm.s}
                  height={(box.h / zoom) * mm.s}
                  fill={`${accent}14`}
                  stroke={accent}
                  strokeWidth={1}
                  rx={2}
                />
              </svg>
            </div>
          )}

          <div
            style={{ position: 'absolute', right: 10, bottom: 10, display: 'flex', gap: 4, alignItems: 'center' }}
            onPointerDown={e => e.stopPropagation()}
          >
            {tbtn('↶', undo, {
              disabled: ro || busy || !undoS.current.length,
              title: `Undo (Ctrl+Z)${undoS.current.length ? ` · ${undoS.current.length} step${undoS.current.length > 1 ? 's' : ''}` : ''}`,
            })}
            {tbtn('↷', redo, { disabled: ro || busy || !redoS.current.length, title: 'Redo (Ctrl+Y)' })}
            <span style={{ width: 6 }} />
            {tbtn('−', () => zoomAt(zoom * 0.85), { title: 'Zoom out' })}
            <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, minWidth: 34, textAlign: 'center' }}>
              {Math.round(zoom * 100)}%
            </span>
            {tbtn('+', () => zoomAt(zoom * 1.15), { title: 'Zoom in' })}
            {tbtn('FIT', fit, { title: 'Show the whole workflow (0)' })}
          </div>
        </div>
      </div>

      {showIssues && issues.length > 0 && (
        <Panel
          title={`CHECK · ${errors} MISTAKE${errors !== 1 ? 'S' : ''} · ${warns} WARNING${warns !== 1 ? 'S' : ''}`}
          style={{ marginTop: 12 }}
          right={
            <Btn small variant="ghost" color={C.muted} onClick={() => setShowIssues(false)}>
              CLOSE
            </Btn>
          }
        >
          <div style={{ padding: '6px 16px 12px' }}>
            {issues.map((i, k) => (
              <div
                key={k}
                style={{
                  display: 'flex',
                  gap: 10,
                  alignItems: 'center',
                  padding: '6px 0',
                  borderBottom: `1px solid ${C.border}`,
                }}
              >
                <Badge color={i.severity === 'ERROR' ? C.red : C.amber}>
                  {i.severity === 'ERROR' ? 'MUST FIX' : 'CHECK'}
                </Badge>
                <span style={{ flex: 1, fontSize: 13, color: C.sec }}>{i.message}</span>
                {i.node_id && nodeById(i.node_id) && (
                  <Btn small variant="ghost" color={C.sec} onClick={() => setEditing(nodeById(i.node_id!)!)}>
                    OPEN
                  </Btn>
                )}
              </div>
            ))}
          </div>
        </Panel>
      )}

      {adding && (
        <AddDrawer
          kind={adding.kind}
          slot={adding.slot}
          phases={phases}
          busy={busy}
          onClose={() => setAdding(null)}
          onAdd={async (k, name, phase) => {
            const s = adding.slot
            const id = await run<string>(() =>
              supabase.rpc('fn_flow_add', {
                p_template: templateId,
                p_kind: k,
                p_label: name.trim() || null,
                p_phase: phase || null,
                p_x: s.x,
                p_y: s.y,
                p_after: s.after,
                p_branch: s.branch,
                p_before: s.before,
              }),
            )
            setAdding(null)
            if (typeof id === 'string' && k !== 'END') {
              const fresh = (
                await supabase
                  .from('workflow_nodes')
                  .select('id,kind,label,step_id,config,pos_x,pos_y')
                  .eq('id', id)
                  .maybeSingle()
              ).data as WNode | null
              if (fresh) setEditing(fresh)
            }
          }}
        />
      )}

      {editing && (
        <NodeDrawer
          key={editing.id}
          n={editing}
          step={stepOf(editing)}
          phases={phases}
          steps={steps}
          fields={allFields}
          depts={depts}
          fns={fns}
          templates={tplList}
          knowledge={kb}
          incoming={edges.filter(e => e.to_node === editing.id).length}
          vars={varsFor(editing)}
          readOnly={ro}
          beforeSave={checkpoint}
          onClose={() => setEditing(null)}
          onForm={s => setFormFor(s)}
          onSaved={async () => {
            setEditing(null)
            flash('Saved')
            await load()
            onChanged?.()
          }}
          onDelete={async () => {
            const ok = await run(
              () => supabase.rpc('fn_flow_delete_node', { p_node: editing.id }),
              'Box removed · Ctrl+Z brings it back',
            )
            if (ok) setEditing(null)
          }}
        />
      )}

      {edgeEdit && (
        <EdgeDrawer
          key={edgeEdit.id}
          e={edgeEdit}
          from={nodeById(edgeEdit.from_node)}
          to={nodeById(edgeEdit.to_node)}
          title={title}
          steps={steps}
          fields={allFields}
          readOnly={ro}
          onClose={() => setEdgeEdit(null)}
          onSave={async cfg => {
            const ok = await run(
              () => supabase.from('workflow_edges').update({ config: cfg }).eq('id', edgeEdit.id),
              'Arrow saved',
            )
            if (ok) setEdgeEdit(null)
          }}
          onBranch={async b => {
            const ok = await run(
              () => supabase.from('workflow_edges').update({ branch: b }).eq('id', edgeEdit.id),
              'Arrow saved',
            )
            if (ok) setEdgeEdit(null)
          }}
          onDelete={async () => {
            const ok = await run(() => supabase.from('workflow_edges').delete().eq('id', edgeEdit.id), 'Arrow removed')
            if (ok) setEdgeEdit(null)
          }}
        />
      )}

      {formFor && (
        <FormBuilder
          stepId={formFor.id}
          stepName={formFor.name}
          accent={accent}
          onClose={() => setFormFor(null)}
          onSaved={n => {
            flash(`Form saved · ${n} field${n !== 1 ? 's' : ''}`)
            setFormFor(null)
            load()
          }}
        />
      )}

      {showGallery && (
        <GalleryDrawer
          templateId={templateId}
          hasBoxes={nodes.length > 1}
          onClose={() => setShowGallery(false)}
          onBuilt={async () => {
            setShowGallery(false)
            undoS.current = []
            redoS.current = []
            await load()
            onChanged?.()
            setTimeout(fit, 80)
            flash('Ready-made workflow added')
          }}
        />
      )}
      {showDescribe && (
        <DescribeDrawer
          templateId={templateId}
          hasBoxes={nodes.length > 1}
          connected={!!ai?.connected}
          onClose={() => setShowDescribe(false)}
          onBuilt={async () => {
            setShowDescribe(false)
            undoS.current = []
            redoS.current = []
            await load()
            onChanged?.()
            setTimeout(fit, 80)
            flash('Drawn from your description')
          }}
        />
      )}
      {showAi && tpl && <AiSettingsDrawer company={tpl.tenant_id} onClose={() => setShowAi(false)} onChanged={load} />}

      {testing && (
        <TestDrawer
          templateId={templateId}
          start={start}
          nodes={nodes}
          title={title}
          onClose={() => setTesting(false)}
          onStarted={id => {
            setTesting(false)
            flash('Test run started')
            loadReplay({
              id,
              reference: 'TEST',
              is_test: true,
              flow_status: 'RUNNING',
              flow_version: 0,
              created_at: new Date().toISOString(),
              done: 0,
              total: 0,
            })
          }}
        />
      )}

      {inspect && replay && (
        <InspectDrawer
          key={inspect.id + (rmap.flow[inspect.id]?.status || '')}
          run={replay}
          node={nodes.find(x => x.id === inspect.id) || inspect}
          row={rmap.flow[inspect.id]}
          runNodeId={rmap.runNode[inspect.id]}
          fields={fields}
          title={title(inspect)}
          canPin={!ro}
          onClose={() => setInspect(null)}
          onChanged={async () => {
            await load()
            await loadReplay(replay)
          }}
        />
      )}

      {showHistory && (
        <FlowHistory
          templateId={templateId}
          readOnly={ro}
          onClose={() => setShowHistory(false)}
          onCompare={compare}
          onRestored={async () => {
            setShowHistory(false)
            undoS.current = []
            redoS.current = []
            bump(x => x + 1)
            await load()
            onChanged?.()
            flash('Restored into the draft · publish to make it live')
          }}
        />
      )}
    </div>
  )
}
