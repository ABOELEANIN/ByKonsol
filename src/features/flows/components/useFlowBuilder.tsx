'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/infra/supabase/client'
import {
  assignedSteps,
  builderPhases,
  departments,
  draftEdges,
  draftNodes,
  formFields,
  jobFunctions,
  knowledgeTitles,
  listAnnotations,
  otherTemplates,
  runEdges,
  runFlow,
  runShipment,
  templateState,
  versionEdges,
  versionNodes,
} from '../data/reads'
import { insertAnnotation, updateAnnotation } from '../data/tables'
import {
  flowAiStatus,
  flowDiscard,
  flowLoad,
  flowLock,
  flowPublish,
  flowSnapshot,
  flowStartManual,
  flowStats,
  flowValidate,
} from '../data/flow'
import { C, errMsg, mono, useToast } from '@/shared/ui/kit'
import { FlowRow, RunRow } from './FlowDebug'
import type { Json } from '@/infra/supabase/database.types'
import { rowsOf } from '@/shared/lib/answers'
import {
  AI_KINDS,
  Ann,
  FField,
  H,
  Issue,
  KIND,
  Kind,
  NOTE_COLORS,
  Phase,
  STEP_KINDS,
  Slot,
  Step,
  W,
  WEdge,
  WNode,
  Pt,
  Drag,
  Diff,
  Lock,
  type Snapshot,
} from './flowShared'
import { aiFieldsOf } from '../lib/flowVars'

import { useCanvasActions } from './useCanvasActions'

export function useFlowBuilder({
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
  const undoS = useRef<Json[]>([]),
    redoS = useRef<Json[]>([])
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
      draftNodes(supabase, templateId),
      draftEdges(supabase, templateId),
      builderPhases(supabase, templateId),
      templateState(supabase, templateId),
      listAnnotations(supabase, templateId),
    ])
    const phs = rowsOf<Phase & { steps?: Step[] }>(ph.data)
    const st = phs.flatMap(p => p.steps || []) as Step[]
    setNodes((n.data || []) as WNode[])
    setEdges((e.data || []) as WEdge[])
    setNotes((an.data || []) as Ann[])
    setPhases(phs.map(p => ({ id: p.id, name: p.name, position: p.position })))
    setSteps(st)
    setTpl(t.data)
    const company = t.data?.tenant_id
    const [ff, dd, fx, sa, iv, tl, kn, as] = await Promise.all([
      st.length
        ? formFields(
            supabase,
            st.map(s => s.id),
          )
        : Promise.resolve({ data: [] }),
      company ? departments(supabase, company) : Promise.resolve({ data: [] }),
      company ? jobFunctions(supabase, company) : Promise.resolve({ data: [] }),
      st.length
        ? assignedSteps(
            supabase,
            st.map(s => s.id),
          )
        : Promise.resolve({ data: [] }),
      (n.data || []).length ? flowValidate(supabase, { p_template: templateId }) : Promise.resolve({ data: [] }),
      company ? otherTemplates(supabase, company, templateId) : Promise.resolve({ data: [] }),
      company ? knowledgeTitles(supabase, company) : Promise.resolve({ data: [] }),
      flowAiStatus(supabase),
    ])
    setTplList(tl.data || [])
    setKb(kn.data || [])
    setAi(as.data || null)
    setFields((ff.data || []) as FField[])
    setDepts(dd.data || [])
    setFns(fx.data || [])
    setAssigned(new Set((sa.data || []).map(r => r.step_id)))
    setIssues((iv.data || []) as Issue[])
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
      const { data } = await flowLock(supabase, { p_template: templateId, p_action: action })
      if (!alive || !data) return
      const was = mine
      mine = !!(data as Lock).mine
      setLock(data as Lock)
      if (!mine || !was) load()
    }
    take()
    const iv = setInterval(() => take(), 30000)
    const release = () => {
      if (mine) flowLock(supabase, { p_template: templateId, p_action: 'release' })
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
    const { data, error } = await flowLock(supabase, { p_template: templateId, p_action: 'force' })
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
    const { data, error } = await flowSnapshot(supabase, { p_template: templateId })
    if (error || !data) return
    undoS.current.push(data)
    if (undoS.current.length > 40) undoS.current.shift()
    redoS.current = []
    bump(x => x + 1)
  }
  async function swap(from: React.MutableRefObject<Json[]>, to: React.MutableRefObject<Json[]>, word: string) {
    if (ro || busy || !from.current.length) return
    setBusy(true)
    const cur = (await flowSnapshot(supabase, { p_template: templateId })).data
    const snap = from.current.pop() ?? null
    const { error } = await flowLoad(supabase, {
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

  async function run<T = unknown>(
    fn: () => PromiseLike<{ data?: unknown; error: { message: string } | null }>,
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

  const {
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
  } = useCanvasActions({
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
  })

  // ── Sticky notes ────────────────────────────────────────────────────────
  async function addNote(x?: number, y?: number) {
    const c = centreSlot()
    const { data, error } = await (async () => {
      if (ro) return { data: null, error: { message: 'View only' } }
      await checkpoint()
      return insertAnnotation(supabase, {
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
      setNoteEdit(data.id)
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
    const { error } = await updateAnnotation(supabase, a.id, patch)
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
    const { data, error } = await flowStats(supabase, { p_template: templateId })
    if (error) {
      flash(errMsg(error), false)
      return
    }
    const m: Record<string, { avg: number | null; runs: number; running: number }> = {}
    for (const r of (data || []) as { step_key: string; avg_hours: number | null; runs: number; running: number }[])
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
    const { data, error } = await flowValidate(supabase, { p_template: templateId })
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
    const v = await run<number>(() => flowPublish(supabase, { p_template: templateId }), undefined, false)
    if (v) flash(`Published as version ${v}. New runs use it from now on.`)
  }
  async function discard() {
    if (!window.confirm('Throw away the changes since the last publish? (You can undo this with Ctrl+Z.)')) return
    await run(() => flowDiscard(supabase, { p_template: templateId }), 'Back to the published version')
  }
  async function startRun() {
    const ref = window.prompt('Reference for this run (leave empty to number it automatically):', '')
    if (ref === null) return
    const { data, error } = await flowStartManual(supabase, {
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
  function compare(label: string, snap: Snapshot) {
    const oldSteps: Record<string, Step> = {}
    for (const s of snap.steps || []) oldSteps[s.id] = s
    const keyOf = (n: { kind: string; label: string | null; step_id: string | null }) =>
      n.step_id ? 's:' + n.step_id : `${n.kind}:${(n.label || '').trim().toLowerCase()}`
    const oldMap: Record<string, NonNullable<Snapshot['nodes']>[number]> = {},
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
    const ea = new Set((snap.edges || []).map(e => `${oldKey[e.from_node]}>${oldKey[e.to_node]}>${e.branch || ''}`))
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
      runShipment(supabase, r.id),
      runFlow(supabase, r.id),
      runEdges(supabase, r.id),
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
        versionNodes(supabase, templateId, r.flow_version),
        versionEdges(supabase, templateId, r.flow_version),
      ])
      const rk = keyed(vn.data || []),
        dk = keyed(nodes),
        byKey: Record<string, string> = {}
      for (const [id, k] of Object.entries(dk)) byKey[k] = id
      for (const [id, k] of Object.entries(rk)) if (byKey[k]) toDraft[id] = byKey[k]
      for (const e of ve.data || []) {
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
    for (const x of re.data || []) {
      const d = edgeToDraft[x.edge_id]
      if (d) fired[d] = fired[d] || x.fired
    }
    setRmap({ flow, fired, runNode })
    setReplay({
      ...r,
      flow_status: sh.data?.flow_status || r.flow_status,
      reference: sh.data?.reference || r.reference,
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

  const aiFields = nodes
    .filter(x => AI_KINDS.includes(x.kind) || x.kind === 'SUBFLOW')
    .flatMap(x => aiFieldsOf(x, title))
  const allFields = [...fields, ...aiFields]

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

  return {
    templateId,
    accent,
    onChanged,
    supabase,
    flash,
    toast,
    nodes,
    edges,
    steps,
    phases,
    fields,
    depts,
    fns,
    assigned,
    tpl,
    busy,
    adding,
    setAdding,
    editing,
    setEditing,
    edgeEdit,
    setEdgeEdit,
    formFor,
    setFormFor,
    issues,
    showIssues,
    setShowIssues,
    speed,
    zoom,
    pan,
    box,
    boxRef,
    rootRef,
    fsPage,
    fs,
    toggleFs,
    linkTo,
    hover,
    sel,
    setSel,
    marquee,
    undoS,
    redoS,
    bump,
    lock,
    ro,
    showHistory,
    setShowHistory,
    diff,
    setDiff,
    noteEdit,
    setNoteEdit,
    noteText,
    setNoteText,
    testing,
    setTesting,
    picker,
    setPicker,
    replay,
    setReplay,
    rmap,
    inspect,
    setInspect,
    showGallery,
    setShowGallery,
    showDescribe,
    setShowDescribe,
    showAi,
    setShowAi,
    ai,
    tplList,
    kb,
    load,
    takeOver,
    stepOf,
    nodeById,
    start,
    issueFor,
    title,
    checkpoint,
    undo,
    redo,
    run,
    groups,
    stickies,
    gbox,
    gnodes,
    visible,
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
    duplicate,
    deleteSel,
    selectBranch,
    groupSel,
    toggleGroup,
    renameGroup,
    ungroup,
    addNote,
    saveNote,
    toggleSpeed,
    speedKey,
    slowest,
    check,
    publish,
    discard,
    startRun,
    compare,
    loadReplay,
    allFields,
    errors,
    warns,
    status,
    linking,
    drawn,
    mmItems,
    mm,
    mmJump,
    tbtn,
    loading,
    centred,
  }
}
export type FlowB = ReturnType<typeof useFlowBuilder>
