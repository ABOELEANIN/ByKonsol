import type React from 'react'
import type { Db } from '@/infra/supabase/types'
import type { RunRow } from '../FlowDebug'
import type { Ann, Drag, Kind, Pt, Slot, WEdge, WNode } from '../flowShared'

/** What the canvas works on */
export type CanvasIn = {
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
