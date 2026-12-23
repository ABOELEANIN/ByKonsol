'use client'
// Document settings (owner 15 Dec 2026): the Logistics Manager / Logistics Director sets the header, footer,
// organization stamp and watermark of the organization's generated documents, with a live output preview.
// 16 Dec: per document type (invoice, packing list, bill of lading ...) own paper size, orientation and, if wanted, own design.
import { useDocPreview } from '../hooks/useDocPreview'
import { useDocStore } from '../hooks/useDocStore'
import type { DocPart } from '../lib/doc-letterhead'
import { SAMPLE, Same } from './DocSettingsClientParts'

export function useDocSettings() {
  const { draft, me, ...store } = useDocStore()
  const preview = useDocPreview(draft, SAMPLE, store.got?.organization_id, me)
  const sameBox = (part: DocPart) =>
    draft.cur ? <Same same={!draft.own(part)} onChange={b => draft.setSame(part, b)} /> : null
  return { ...store, ...draft, ...preview, sameBox }
}
export type DsModel = ReturnType<typeof useDocSettings>
