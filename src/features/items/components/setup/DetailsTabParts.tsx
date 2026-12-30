// Item setup: DETAILS tab (goods_services.goods_services + side tables) and the item files section.
import { dayText } from '@/shared/lib/when'
import { itemFileUrl, removeItemFile, uploadItemFile } from '../../data/files'
import { itemxFileAdd, itemxFileRemove } from '../../data/items'
import { useState } from 'react'
import { Badge, Btn, C, Select, Td, Th, errMsg, exo, mono } from '@/shared/ui/kit'
import { type Any, lab, FILE_KINDS, opt, Section } from './shared'
import type { Db } from '@/infra/supabase/types'
import { press } from '@/shared/ui/press'

type FilesProps = { files: Any[]; canWrite: boolean; busy: boolean; open: (x: Any) => void; remove: (x: Any) => void }
function FilesTable({ files, canWrite, busy, open, remove }: FilesProps) {
  return (
    <table style={{ borderCollapse: 'collapse', width: '100%' }}>
      <thead>
        <tr>
          <Th>KIND</Th>
          <Th>FILE</Th>
          <Th>SIZE</Th>
          <Th>ADDED</Th>
          <Th>BY</Th>
          <Th />
        </tr>
      </thead>
      <tbody>
        {files.map(x => (
          <tr key={x.id}>
            <Td>
              <Badge color={x.is_primary ? '#22C55E' : C.muted}>{x.file_kind}</Badge>
            </Td>
            <Td>
              <span {...press(() => open(x))} style={{ fontFamily: exo, color: '#129AF1', cursor: 'pointer' }}>
                {x.file_name}
              </span>
            </Td>
            <Td style={{ fontFamily: mono }}>{x.size_bytes ? `${Math.ceil(Number(x.size_bytes) / 1024)} KB` : ''}</Td>
            <Td style={{ fontFamily: mono }}>{dayText(x.uploaded_at)}</Td>
            <Td style={{ fontFamily: mono }}>{x.uploaded_by}</Td>
            <Td>
              {canWrite && (
                <Btn small variant="ghost" color="#FB7185" disabled={busy} onClick={() => remove(x)}>
                  REMOVE
                </Btn>
              )}
            </Td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

// ================================================================ ITEM DETAILS

export function FilesSection({
  d,
  meta,
  supabase,
  tenant,
  flash,
  code,
  onChanged,
}: {
  d: Any
  meta: Any
  supabase: Db
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
  code: string
  onChanged: () => void
}) {
  const [kind, setKind] = useState('PHOTO')
  const [busy, setBusy] = useState(false)
  const w = !!meta.can_write
  async function upload(f: File) {
    setBusy(true)
    const path = `${meta.tenant_id}/items/${code}/${Date.now()}_${f.name.replace(/[^A-Za-z0-9._-]/g, '_')}`
    const { error: e1 } = await uploadItemFile(supabase, path, f)
    if (e1) {
      setBusy(false)
      return flash(errMsg(e1), false)
    }
    const { error } = await itemxFileAdd(supabase, {
      p_tenant: tenant,
      p_item: code,
      p_file: {
        kind,
        file_name: f.name,
        storage_path: path,
        mime_type: f.type,
        size_bytes: f.size,
        is_primary: kind === 'PHOTO' && !(d.files || []).some((x: Any) => x.is_primary),
      },
    })
    // eslint-disable-next-line local/answer-read -- the person reads why the file was not added; a left-over harms nobody
    if (error) await removeItemFile(supabase, path)
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('File added')
    onChanged()
  }
  async function open(x: Any) {
    const { data, error } = await itemFileUrl(supabase, x.storage_path)
    if (error) return flash(errMsg(error), false)
    window.open(data.signedUrl, '_blank')
  }
  async function remove(x: Any) {
    if (!window.confirm('Remove this file?')) return
    setBusy(true)
    const { error } = await itemxFileRemove(supabase, { p_tenant: tenant, p_id: x.id })
    // eslint-disable-next-line local/answer-read -- the file is gone from the list; a left-over in the storage harms nobody
    if (!error) await removeItemFile(supabase, x.storage_path)
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('File removed')
    onChanged()
  }
  return (
    <Section
      title="FILES"
      sub="PHOTOS, DATASHEETS, MSDS"
      right={
        w && (
          <>
            <Select
              value={kind}
              onChange={(v: string) => setKind(v)}
              style={{ width: 160 }}
              options={opt(FILE_KINDS)}
            />
            <label style={{ fontFamily: mono, fontSize: 12, color: '#129AF1', cursor: 'pointer' }}>
              {busy ? 'UPLOADING…' : '+ UPLOAD'}
              <input
                type="file"
                style={{ display: 'none' }}
                disabled={busy}
                onChange={e => {
                  const f = e.target.files?.[0]
                  if (f) upload(f)
                  e.target.value = ''
                }}
              />
            </label>
          </>
        )
      }
    >
      {(d.files || []).length === 0 ? (
        <div style={lab}>NO FILES</div>
      ) : (
        <FilesTable files={d.files as Any[]} canWrite={w} {...{ busy, open, remove }} />
      )}
    </Section>
  )
}
