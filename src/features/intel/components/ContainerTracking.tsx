'use client'
// CONTAINER TRACKING screen: journey, events and last known position of a container. API: POST /api/route/container.
import { useState } from 'react'
import { Btn, C, Empty, Field, Input, PageHeader, Panel, errMsg, useToast } from '@/shared/ui/kit'
import type { Tracked } from '../lib/connectors/panvayaTracking'
import { containerNo, isContainerNo } from '../lib/containerNo'
import { TrackedContainer } from './TrackedContainer'

async function track(container: string, line: string): Promise<Tracked> {
  const r = await fetch('/api/route/container', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ container, line }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || !Array.isArray(j?.events)) throw new Error(j?.error || 'Tracking failed')
  return j
}

export default function ContainerTracking() {
  const { flash, node } = useToast()
  const [typed, setTyped] = useState('')
  const [line, setLine] = useState('')
  const [busy, setBusy] = useState(false)
  const [found, setFound] = useState<Tracked[]>([])

  async function run() {
    const no = containerNo(typed)
    if (!isContainerNo(no))
      return flash('This is not a container number. Check the four letters and the seven digits.', false)
    setBusy(true)
    try {
      const box = await track(no, line)
      setFound(before => [box, ...before.filter(b => b.container !== no)])
    } catch (e) {
      flash(errMsg(e), false)
    }
    setBusy(false)
  }

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader title="CONTAINER TRACKING" sub="WHERE A CONTAINER IS, AS THE SHIPPING LINE REPORTS IT" />
      <Panel>
        <div>
          <form
            onSubmit={e => {
              e.preventDefault()
              run()
            }}
            style={{
              padding: 16,
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: 12,
            }}
          >
            <Field label="CONTAINER NUMBER" required>
              <Input value={typed} placeholder="ABCU1234560" onChange={e => setTyped(e.target.value.toUpperCase())} />
            </Field>
            <Field label="SHIPPING LINE CODE">
              <Input
                value={line}
                maxLength={4}
                placeholder="MSCU, or leave it empty"
                onChange={e => setLine(e.target.value.toUpperCase())}
              />
            </Field>
            <div style={{ display: 'flex', alignItems: 'flex-end' }}>
              <Btn type="submit" disabled={busy}>
                {busy ? 'TRACKING…' : 'TRACK'}
              </Btn>
            </div>
          </form>
          <div style={{ padding: '0 16px 16px', fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
            Every answer costs 2 Panvaya credits, also for the same container. An unknown container costs nothing.
          </div>
        </div>
      </Panel>
      {found.map(box => (
        <TrackedContainer key={box.container} box={box} />
      ))}
      {!found.length && (
        <div style={{ marginTop: 16 }}>
          <Panel>
            <Empty>TYPE A CONTAINER NUMBER AND PRESS TRACK</Empty>
          </Panel>
        </div>
      )}
      {node}
    </div>
  )
}
