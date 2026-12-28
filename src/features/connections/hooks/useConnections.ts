import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { connectionsMine, decideConnection } from '../data/connections'
import type { Connection } from '../lib/connection'

/** The connections of the organization, and the answer to a request. */
export function useConnections(flash: (text: string, ok?: boolean) => void) {
  const [db] = useState(createClient)
  const [list, setList] = useState<Connection[] | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState('')
  const load = useCallback(async () => {
    const { data, error } = await connectionsMine(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setList(rowsOf<Connection>(data))
  }, [db])
  useEffect(() => void load(), [load])

  async function decide(c: Connection, accept: boolean, note: string) {
    setBusy(c.id)
    const { error } = await decideConnection(db, { p_id: c.id, p_approve: accept, p_note: note.trim() || undefined })
    setBusy('')
    flash(error ? errMsg(error) : accept ? 'Connection accepted' : 'Connection declined', !error)
    await load() // also after a refusal: somebody else may have answered
  }
  return { list, why, busy, load, decide }
}
export type Connections = ReturnType<typeof useConnections>
