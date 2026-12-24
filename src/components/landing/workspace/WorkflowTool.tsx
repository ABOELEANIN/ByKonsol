import { useState } from 'react'
import { changedAt, moved, OWNERS, STATUSES, taken, type Owner } from './model'
import { Heading, Line, Pick, SmallForm } from './parts'
import type { WorkspaceModel } from './useWorkspace'

/** The steps of the shipment: added, renamed, moved and removed */
export function WorkflowTool({ m }: { m: WorkspaceModel }) {
  const { tasks, changeTasks, say } = m
  const [editing, setEditing] = useState(-1)
  /** A name that is typed and not used by another step */
  const good = (name: string, but = -1) => {
    const others = tasks.filter((_, i) => i !== but).map(t => t.name)
    const problem = !name ? 'Enter a name to continue.' : taken(others, name) ? 'Choose a unique step name.' : ''
    if (problem) say(problem)
    return !problem
  }
  const rename = (i: number, name: string) => {
    if (!good(name, i)) return false
    changeTasks(changedAt(tasks, i, { name }))
    setEditing(-1)
    return true
  }
  const add = (name: string, owner: Owner) => {
    if (!good(name)) return false
    changeTasks([...tasks, { name, owner, due: '', status: 'TO_DO' }])
    return true
  }
  const move = (i: number, by: 1 | -1) => {
    setEditing(-1)
    changeTasks(moved(tasks, i, by))
  }
  const remove = (i: number) => {
    setEditing(-1)
    changeTasks(tasks.filter((_, j) => j !== i))
  }
  return (
    <>
      <Heading title="Workflow builder" text="Add a step or change the order. Each step becomes a task." />
      {tasks.map((t, i) =>
        editing === i ? (
          <SmallForm key={t.name} save="Save" onSave={typed => rename(i, typed('name'))}>
            <Line label="Step name" name="name" defaultValue={t.name} autoFocus />
            <button type="button" onClick={() => setEditing(-1)}>
              Cancel
            </button>
          </SmallForm>
        ) : (
          <div className="entry" key={t.name}>
            <span className="num">{t.status === 'DONE' ? '✓' : i + 1}</span>
            <div className="grow">
              <b>{t.name}</b>
              <small>{`${OWNERS[t.owner]} · ${STATUSES[t.status]}`}</small>
            </div>
            <div className="actions">
              <button type="button" aria-label={`Move earlier · ${t.name}`} disabled={!i} onClick={() => move(i, -1)}>
                ↑
              </button>
              <button
                type="button"
                aria-label={`Move later · ${t.name}`}
                disabled={i === tasks.length - 1}
                onClick={() => move(i, 1)}
              >
                ↓
              </button>
              <button type="button" onClick={() => setEditing(i)}>
                Edit
              </button>
              <button type="button" onClick={() => remove(i)}>
                Remove
              </button>
            </div>
          </div>
        ),
      )}
      <SmallForm save="Add step" onSave={typed => add(typed('name'), typed('owner') as Owner)}>
        <Line label="New step" name="name" />
        <Pick label="Assign to" name="owner" options={OWNERS} />
      </SmallForm>
      <button type="button" onClick={() => m.go('tasks')}>
        Manage tasks →
      </button>
    </>
  )
}
