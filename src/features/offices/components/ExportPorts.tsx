import { useCallback, useEffect, useMemo, useState } from 'react'
import { PlacePicker } from '@/features/customs/places'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { todayIso } from '@/shared/lib/format'
import { Btn, Empty, errMsg, Field, Input, Td } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { Card, Hint, Table, Value } from '@/shared/ui/register'
import { exportPorts, savePort } from '../data/offices'

type Ports = { super: boolean; ports: { code: string; name: string | null; since: string }[] }
type Save = (port: string, since?: string) => Promise<boolean>

function NewPort({ save, busy }: { save: Save; busy: boolean }) {
  const [port, setPort] = useState('')
  const [since, setSince] = useState(todayIso)
  const add = async () => {
    if (await save(port, since)) setPort('')
  }
  return (
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end', padding: '0 14px 14px' }}>
      <div style={{ flex: '1 1 260px' }}>
        <Field label="PORT OF LOADING">
          <PlacePicker role="POL" value={port} onChange={setPort} />
        </Field>
      </div>
      <Field label="SINCE">
        <Input type="date" value={since} max={todayIso()} onChange={e => setSince(e.target.value)} />
      </Field>
      <Btn disabled={busy || !port || !since} onClick={() => void add()}>
        ADD PORT
      </Btn>
    </div>
  )
}

/** The ports where the new export system of Nafeza runs. One list for everybody; the Portal Super Admin keeps it. */
export function ExportPorts({ flash }: { flash: (msg: string, ok?: boolean) => void }) {
  const db = useMemo(() => createClient(), [])
  const [got, setGot] = useState<Ports | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const { data, error } = await exportPorts(db)
    setWhy(error ? errMsg(error) : '')
    if (!error) setGot(recordOf<Ports>(data))
  }, [db])
  useEffect(() => void load(), [load])
  const save: Save = async (port, since) => {
    setBusy(true)
    const { error } = await savePort(db, port, since)
    setBusy(false)
    flash(error ? errMsg(error) : since ? 'Saved' : 'Removed', !error)
    if (!error) await load()
    return !error
  }
  if (!got?.ports) return <Waiting why={why} again={load} />
  return (
    <Card title="PORTS OF THE NEW EXPORT SYSTEM">
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Exports from these ports need three more papers in the customs file: the empty container permit, the stowage
          list and number 46.
        </Hint>
      </div>
      {got.super && <NewPort save={save} busy={busy} />}
      {got.ports.length === 0 ? (
        <Empty>No port yet.</Empty>
      ) : (
        <Table list="export-system-ports" heads={['PORT OF LOADING', 'SINCE', ...(got.super ? [''] : [])]}>
          {got.ports.map(p => (
            <tr key={p.code}>
              <Td>
                <Value>{[p.code, p.name].filter(Boolean).join(' · ')}</Value>
              </Td>
              <Td>
                <Value>{p.since}</Value>
              </Td>
              {got.super && (
                <Td>
                  <Btn small variant="ghost" disabled={busy} onClick={() => void save(p.code)}>
                    REMOVE
                  </Btn>
                </Td>
              )}
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}
