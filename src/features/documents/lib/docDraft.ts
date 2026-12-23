// Changes to the document settings on the screen, before they are saved. No database calls.
import { docTypesOf, withDefaults, type DocPart, type DocSettings, type DocTypeCfg } from './doc-letterhead'

type Details = { name?: string; name_local?: string; tax_id?: string; email?: string; phone?: string }
type Answer = { settings: DocSettings; saved: boolean; organization_name: string; company: Details }

/** The settings to start from: the saved ones, or the first time a head and foot with the organization's own details. */
export function firstDraft({ settings, saved, company, organization_name }: Answer): DocSettings {
  if (saved) return settings || {}
  const c = company || {}
  const name = c.name || organization_name || ''
  return {
    ...(settings || {}),
    header: {
      name,
      name2: c.name_local && c.name_local !== c.name ? c.name_local : '',
      lines: [c.phone, c.email, c.tax_id ? 'Tax ID: ' + c.tax_id : ''].filter(Boolean).join('\n'),
    },
    footer: { center: name },
  }
}

const typeOf = (s: DocSettings, type: string): DocTypeCfg => s.types?.[type] || {}

/** Paper, direction or title of one document type. */
export const patchType = (s: DocSettings, type: string, patch: Partial<DocTypeCfg>): DocSettings => ({
  ...s,
  types: { ...(s.types || {}), [type]: { ...typeOf(s, type), ...patch } },
})

/** One part (header …) of a document type, or of the organization default when `type` is empty. */
export function patchPart(s: DocSettings, type: string, part: DocPart, patch: Record<string, unknown>): DocSettings {
  if (!type) return { ...s, [part]: { ...(s[part] || {}), ...patch } }
  return patchType(s, type, { [part]: { ...(typeOf(s, type)[part] || {}), ...patch } })
}

/** Switches a part of a document type between the design of the organization and an own copy of it. */
export function sharePart(s: DocSettings, type: string, part: DocPart, same: boolean): DocSettings {
  if (!same) return patchType(s, type, { [part]: structuredClone(withDefaults(s)[part]) })
  const own = { ...typeOf(s, type) }
  delete own[part]
  return { ...s, types: { ...(s.types || {}), [type]: own } }
}

/** A document type back to the organization default. */
export function resetType(s: DocSettings, type: string): DocSettings {
  const types = { ...(s.types || {}) }
  delete types[type]
  return { ...s, types }
}

/** True when another document type has this name already. */
export const nameTaken = (s: DocSettings, name: string, except = ''): boolean =>
  docTypesOf(s).some(t => t.key !== except && t.label.toLowerCase() === name.toLowerCase())

export const addType = (s: DocSettings, key: string, label: string): DocSettings => ({
  ...s,
  docTypes: [...docTypesOf(s), { key, label }],
})
export const renameType = (s: DocSettings, key: string, label: string): DocSettings => ({
  ...s,
  docTypes: docTypesOf(s).map(t => (t.key === key ? { ...t, label } : t)),
})
export const removeType = (s: DocSettings, key: string): DocSettings => ({
  ...resetType(s, key),
  docTypes: docTypesOf(s).filter(t => t.key !== key),
})
