import { useState } from 'react'
import {
  applyPayload,
  changedAt,
  EXTERNALS,
  isExternal,
  NEXT,
  OWNERS,
  samplePayload,
  STATUSES,
  type Task,
} from './model'
import { Heading, Line, Pick } from './parts'
import type { WorkspaceModel } from './useWorkspace'

/** Who does which step, until when, and how far it is */
export function AssignmentTool({ m }: { m: WorkspaceModel }) {
  const change = (i: number, next: Partial<Task>) => {
    m.changeTasks(changedAt(m.tasks, i, next), `${m.tasks[i].name} updated.`)
    if (next.owner && isExternal(next.owner)) m.setExternal(next.owner)
  }
  return (
    <>
      <Heading
        title="Task assignment"
        text="Set the owner, due date and status. Tasks of external organizations appear in their portal."
      />
      {m.tasks.map((t, i) => {
        const { owner } = t
        return (
          <div className="entry" key={t.name}>
            <b>
              {i + 1}. <span>{t.name}</span>
            </b>
            <div className="pair">
              <Pick label="Owner" options={OWNERS} value={owner} onPick={v => change(i, { owner: v })} />
              <Line
                label="Due date"
                type="date"
                value={t.due}
                required={false}
                onChange={e => change(i, { due: e.target.value })}
              />
              <Pick label="Status" options={STATUSES} value={t.status} onPick={status => change(i, { status })} />
            </div>
            {isExternal(owner) && (
              <button
                type="button"
                onClick={() => {
                  m.setExternal(owner)
                  m.go('portals')
                }}
              >
                View portal →
              </button>
            )}
          </div>
        )
      })}
      <button type="button" onClick={() => m.go('workflow')}>
        Edit workflow
      </button>
    </>
  )
}

/** What one external organization sees: only its own tasks */
export function PortalTool({ m }: { m: WorkspaceModel }) {
  const own = m.tasks.flatMap((t, i) => (t.owner === m.external ? [{ t, i }] : []))
  const advance = (t: Task, i: number) => {
    const { status } = NEXT[t.status]
    m.changeTasks(changedAt(m.tasks, i, { status }), `${t.name} · ${STATUSES[status]}`)
  }
  return (
    <>
      <Heading
        title="External portals"
        text="Switch roles to see the tasks assigned to each external organization. Try completing one to update the shared workflow."
      />
      <div className="row">
        <Pick label="Preview as" options={EXTERNALS} value={m.external} onPick={m.setExternal} />
      </div>
      {own.map(({ t, i }) => (
        <div className="entry" key={t.name}>
          <div className="grow">
            <b>{t.name}</b>
            <small>{`Due ${t.due || '—'} · ${STATUSES[t.status]}`}</small>
          </div>
          <button type="button" className="solid" onClick={() => advance(t, i)}>
            {NEXT[t.status].label}
          </button>
        </div>
      ))}
      {!own.length && <p>No tasks assigned to this external organization.</p>}
      <div className="row">
        <button type="button" onClick={() => m.go('tasks')}>
          Assign tasks
        </button>
        <button type="button" onClick={() => m.go('integrations')}>
          Test integration →
        </button>
      </div>
    </>
  )
}

const CHANNELS = { API: 'API', WEBHOOK: 'Webhook' } as const

function Message({ m }: { m: WorkspaceModel }) {
  const [text, setText] = useState(() => samplePayload(m.external, m.tasks))
  const [receipt, setReceipt] = useState('')
  const send = (apply: boolean) => {
    const after = applyPayload(text, m.external, m.tasks)
    const message =
      'problem' in after
        ? after.problem
        : apply
          ? `${after.count} sample updates applied.`
          : `Valid payload · ${after.count} matching tasks.`
    if (apply && 'tasks' in after) m.changeTasks(after.tasks, message)
    else m.say(message)
    setReceipt(message)
  }
  return (
    <>
      <label>
        Sample payload
        <textarea dir="ltr" rows={10} spellCheck={false} value={text} onChange={e => setText(e.target.value)} />
      </label>
      <div className="row">
        <button type="button" onClick={() => send(false)}>
          Validate payload
        </button>
        <button type="button" className="solid" onClick={() => send(true)}>
          Apply sample update
        </button>
      </div>
      <p className="flag">{receipt}</p>
    </>
  )
}

/** A status update as an external organization would send it, checked in the browser */
export function IntegrationTool({ m }: { m: WorkspaceModel }) {
  const [channel, setChannel] = useState<keyof typeof CHANNELS>('API')
  const has = m.tasks.some(t => t.owner === m.external)
  return (
    <>
      <Heading
        title="External integrations"
        text="Simulate an incoming status update. Edit the JSON and validate it before applying changes to this demo. No data is sent."
      />
      <div className="row">
        <Pick label="Source" options={EXTERNALS} value={m.external} onPick={m.setExternal} />
        <Pick label="Delivery method" options={CHANNELS} value={channel} onPick={setChannel} />
      </div>
      {has ? (
        <Message key={`${m.external} ${channel}`} m={m} />
      ) : (
        <p>Assign a task to this external organization first.</p>
      )}
      <button type="button" onClick={() => m.go('portals')}>
        View external portal
      </button>
    </>
  )
}
