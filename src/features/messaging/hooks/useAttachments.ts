'use client'
import { useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { removeAttachments, uploadAttachment } from '../data/files'
import { tooLarge } from '../lib/compose'

type Upload = { path: string; name: string; mime: string; size: number }

/** The files uploaded for one e-mail. `original` is the size of the attachments that go along from a forwarded one. */
export function useAttachments(companyId: string, original: number) {
  const supabase = useMemo(() => createClient(), [])
  const [uploads, setUploads] = useState<Upload[]>([])
  const [uploading, setUploading] = useState(false)
  const [problems, setProblems] = useState<string[]>([])

  const add = async (files: File[]) => {
    if (!files.length || uploading) return
    setUploading(true)
    setProblems([])
    const say = (text: string) => setProblems(p => (p.includes(text) ? p : [...p, text]))
    const {
      data: { user },
    } = await supabase.auth.getUser()
    let used = original + uploads.reduce((sum, u) => sum + u.size, 0)
    for (const f of files) {
      const refused = tooLarge(f, used)
      if (refused) {
        say(refused)
        continue
      }
      const path = `${companyId}/outbox/${user?.id}/${Date.now()}-${f.name.replace(/[^\w.\-() ]+/g, '_')}`
      const { error } = await uploadAttachment(supabase, path, f)
      if (error) say(`Could not upload ${f.name}: ${error.message}`)
      else {
        used += f.size
        setUploads(u => [...u, { path, name: f.name, mime: f.type || 'application/octet-stream', size: f.size }])
      }
    }
    setUploading(false)
  }
  const remove = async (gone: Upload[]) => {
    if (!gone.length) return
    setUploads(list => list.filter(u => !gone.includes(u)))
    // eslint-disable-next-line local/answer-read -- it is no longer in the e-mail; a left-over in the storage harms nobody
    await removeAttachments(
      supabase,
      gone.map(u => u.path),
    )
  }
  return { uploads, uploading, problems, add, remove }
}
