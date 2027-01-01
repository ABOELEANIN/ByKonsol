'use client'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn, C, errMsg, Field } from '@/shared/ui/kit'
import { grid, Hint, RecordWindow, Value } from '@/shared/ui/register'
import { putReceipt, receiptUrl, saveReceipt } from '../data/provider'
import type { Cost } from '../lib/provider'
import type { JobProps } from './JobPage'
import { Box } from './parts'

/** The file of a receipt, opened in a tab of its own */
export function ReceiptFile({ path, file }: { path: string | null | undefined; file: string | null | undefined }) {
  const [why, setWhy] = useState('')
  if (!path) return null
  async function open() {
    const { data, error } = await receiptUrl(createClient(), path!)
    setWhy(error ? errMsg(error) : '')
    if (data) window.open(data.signedUrl, '_blank', 'noopener')
  }
  return (
    <>
      <Btn small variant="ghost" onClick={() => void open()}>
        <Value>{file ?? '—'}</Value>
      </Btn>
      {why && (
        <div role="alert" style={{ color: C.red, fontSize: 12 }}>
          {why}
        </div>
      )}
    </>
  )
}

/** Chooses the file of a receipt; it is uploaded when the window is saved */
export function PickReceipt({ file, set }: { file: File | null; set: (file: File | null) => void }) {
  return (
    <Field label="FILE OF THE RECEIPT">
      <input
        type="file"
        aria-label="FILE OF THE RECEIPT"
        accept="application/pdf,image/*"
        onChange={e => set(e.target.files?.[0] ?? null)}
        style={{ color: C.sec, fontSize: 13, maxWidth: '100%' }}
      />
      {file && <Value>{file.name}</Value>}
    </Field>
  )
}

/** Uploads the file, if there is one, and gives what the database needs of it */
export async function kept(job: JobProps['job'], file: File | null): Promise<{ path?: string; file?: string }> {
  if (!file || !job.folder) return {}
  const { path, error } = await putReceipt(createClient(), job.folder, job.id, file)
  if (error) throw error
  return { path, file: file.name }
}

/** The number and the file of a receipt that came later */
export function ReceiptWindow({ job, cost, busy, change, close }: JobProps & { cost: Cost; close: () => void }) {
  const [paper, setPaper] = useState(cost.paper ?? '')
  const [file, setFile] = useState<File | null>(null)
  const save = async () => {
    const { ok } = await change(async db => {
      try {
        return await saveReceipt(db, { p_cost: cost.id, p: { paper, ...(await kept(job, file)) } })
      } catch (error) {
        return { data: null, error: error as Error }
      }
    }, 'Receipt saved')
    if (ok) close()
  }
  return (
    <RecordWindow kicker={cost.description} title="PAYMENT RECEIPT" busy={busy} close={close} save={() => void save()}>
      <div style={grid}>
        <Field label="NUMBER OF THE RECEIPT" required>
          <Box value={paper} set={setPaper} max={60} />
        </Field>
        <PickReceipt file={file} set={setFile} />
      </div>
      <Hint>A claim request is sent only when every line has the number and the file of its receipt.</Hint>
    </RecordWindow>
  )
}
