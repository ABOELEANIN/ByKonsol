// System tools: the catalogue the Portal Super Admin manages under Settings › Tools.
export type ToolField = { key: string; label: string; type: string; options?: string[]; required?: boolean }
export type ToolCheck = { category: string; rule: string }
export type SystemTool = {
  id: string
  code: string
  name: string
  description: string | null
  color: string
  icon: string
  status: 'ACTIVE' | 'COMING_SOON' | 'OFF'
  kind: 'BUILT_IN' | 'FORM' | 'CHECKLIST' | 'AI' | 'LINK'
  route: string | null
  url: string | null
  instructions: string | null
  fields: ToolField[]
  checks: ToolCheck[]
  modules: string[]
  show_on_shipment: boolean
  sort: number
  is_system: boolean
  updated_at?: string
}

export const TOOL_KINDS: { value: SystemTool['kind']; label: string; hint: string }[] = [
  { value: 'FORM', label: 'Form', hint: 'People fill in fields; the answers are kept on the shipment.' },
  { value: 'CHECKLIST', label: 'Checklist', hint: 'People tick each rule as pass or fail, with a note.' },
  {
    value: 'AI',
    label: 'AI check',
    hint: 'People fill the fields, then the AI checks them against the rules and instructions.',
  },
  {
    value: 'LINK',
    label: 'Link to another app',
    hint: 'Opens an outside web address; {{reference}} is replaced by the shipment reference.',
  },
  {
    value: 'BUILT_IN',
    label: 'Built-in screen',
    hint: 'Opens a screen that is part of the system (route under the shipment).',
  },
]
export const TOOL_STATUS: { value: SystemTool['status']; label: string; color: string }[] = [
  { value: 'ACTIVE', label: 'Active', color: '#22C55E' },
  { value: 'COMING_SOON', label: 'Coming soon', color: '#FBBF24' },
  { value: 'OFF', label: 'Off', color: '#94A3B8' },
]
export const FIELD_TYPES = ['TEXT', 'NUMBER', 'DATE', 'YES_NO', 'DROPDOWN', 'CURRENCY', 'LONG_TEXT']
export const MODULES = ['FOU', 'FIN', 'LOU', 'LIN']

export const toCode = (s: string) =>
  s
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^(\d)/, 'T_$1')
    .slice(0, 40)
export const toKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)

/** Where a tool opens for a shipment */
export function toolHref(
  t: Pick<SystemTool, 'kind' | 'route' | 'url' | 'code'>,
  shipmentId: string,
  reference?: string | null,
) {
  if (t.kind === 'BUILT_IN' && t.route) return `/shipments/${shipmentId}/${t.route}`
  if (t.kind === 'LINK' && t.url) return t.url.replace(/\{\{\s*reference\s*\}\}/g, encodeURIComponent(reference || ''))
  return `/shipments/${shipmentId}/tool/${t.code}`
}
