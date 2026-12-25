'use client'
/**
 * Organisation: the company's departments → job functions → people, one department per row, each level collapsible,
 * with the same person actions as the user card in Users, plus a full hierarchy diagram.
 * The seven mandatory departments of a Portal Customer cannot be renamed, switched off or deleted.
 */
import { PlusBox } from '@/shared/ui/Collapse'
import { Badge, C, mono } from '@/shared/ui/kit'

export type Dept = {
  id: string
  name: string
  is_active: boolean
  display_order: number | null
  is_default: boolean
  is_mandatory?: boolean
}
export type Mailbox = {
  email: string
  provider: string
  status: string
  active: boolean
  last_synced_at: string | null
}
export type Fn = {
  id: string
  name: string
  department_id: string | null
  module_code: string | null
  is_active: boolean
  display_order: number | null
  people: number
  steps: number
  mailbox: Mailbox | null
}
export type FnForm = { id: string | null; name: string; department_id: string; module_code: string; is_active: boolean }
export type AssignedStep = { id: string; step_name: string; process_name: string; customer: string }
export type Counts = { active: number; open: number }

export const NO_DEPT = '__none__'
export const NO_FN = '__nofn__'
export const LOCK_TIP = 'Mandatory for every Portal Customer: it cannot be renamed, switched off or deleted'

export function MailboxChip({ m }: { m: Mailbox | null }) {
  if (!m) return <Badge color={C.muted}>NO MAILBOX</Badge>
  if (!m.active) return <Badge color={C.muted}>MAILBOX OFF · {m.email}</Badge>
  if (m.status === 'error') return <Badge color={C.red}>MAILBOX ERROR · {m.email}</Badge>
  if (m.status === 'ok') return <Badge color={C.green}>✓ {m.email}</Badge>
  return <Badge color={C.amber}>CONNECTING · {m.email}</Badge>
}

export const meta: React.CSSProperties = { fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }

export function Toggle({ open, onClick, label }: { open: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      aria-label={`${open ? 'Collapse' : 'Expand'} ${label}`}
      title={open ? 'Collapse' : 'Expand'}
      style={{
        background: 'none',
        border: 'none',
        color: C.sec,
        cursor: 'pointer',
        padding: 0,
        lineHeight: 0,
        display: 'inline-flex',
        flexShrink: 0,
      }}
    >
      <PlusBox open={open} />
    </button>
  )
}

/* ---------- Hierarchy diagram ---------- */
export const TREE_CSS = `
.byk-tree{overflow:auto;padding:8px 4px 16px}
.byk-tree ul{position:relative;display:flex;justify-content:center;margin:0;padding:18px 0 0}
.byk-tree li{list-style:none;position:relative;padding:18px 6px 0;display:flex;flex-direction:column;align-items:center}
.byk-tree li::before,.byk-tree li::after{content:'';position:absolute;top:0;inset-inline-end:50%;width:50%;height:18px;border-top:1px solid var(--byk-line)}
.byk-tree li::after{inset-inline-end:auto;inset-inline-start:50%;border-inline-start:1px solid var(--byk-line)}
.byk-tree li:only-child::before,.byk-tree li:only-child::after{display:none}
.byk-tree li:only-child{padding-top:0}
.byk-tree li:first-child::before,.byk-tree li:last-child::after{border:0 none}
.byk-tree li:last-child::before{border-inline-end:1px solid var(--byk-line);border-start-end-radius:5px}
.byk-tree li:first-child::after{border-start-start-radius:5px}
.byk-tree ul ul::before{content:'';position:absolute;top:0;inset-inline-start:50%;height:18px;border-inline-start:1px solid var(--byk-line)}
.byk-tree>ul{padding-top:0}
.byk-node{border:1px solid var(--byk-line);border-radius:6px;padding:7px 10px;background:var(--byk-surface);min-width:120px;max-width:230px;text-align:start}
.byk-stack{display:flex;flex-direction:column;gap:8px;margin-top:0;padding-top:14px;position:relative;align-items:stretch}
.byk-stack::before{content:'';position:absolute;top:0;inset-inline-start:50%;height:14px;border-inline-start:1px solid var(--byk-line)}
`
