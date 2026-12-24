'use client'
import { useRef, type ComponentType } from 'react'
import { SHIPMENT } from './model'
import { TablesTool } from './TablesTool'
import { AssignmentTool, IntegrationTool, PortalTool } from './TaskTools'
import { TOOLS, useWorkspace, type Tool, type WorkspaceModel } from './useWorkspace'
import { WorkflowTool } from './WorkflowTool'

const TABS: Record<Tool, { label: string; sign: string; Screen: ComponentType<{ m: WorkspaceModel }> }> = {
  workflow: { label: 'Workflow builder', sign: 'M4 3h6v6H4zM14 15h6v6h-6zM7 9v9h7', Screen: WorkflowTool },
  tables: { label: 'Custom tables', sign: 'M3 4h18v16H3zM3 10h18M3 15h18M10 10v10', Screen: TablesTool },
  tasks: { label: 'Task assignment', sign: 'M4 4h16v17H4zM8 11l3 3 5-6M8 17h8', Screen: AssignmentTool },
  portals: { label: 'External portals', sign: 'M2 20v-9l10-7 10 7v9H2zM9 20v-7h6v7', Screen: PortalTool },
  integrations: {
    label: 'Integrations',
    sign: 'M9 8H6a4 4 0 000 8h3M15 8h3a4 4 0 010 8h-3M7 12h10',
    Screen: IntegrationTool,
  },
}

/** A small logistics workspace to try out: steps, tables, tasks, portals and incoming messages */
export function Workspace() {
  const desk = useRef<HTMLDivElement>(null)
  const m = useWorkspace(() => desk.current?.scrollIntoView({ block: 'start' }))
  const done = m.tasks.filter(t => t.status === 'DONE').length
  const { Screen } = TABS[m.tool]
  return (
    <div ref={desk} className="desk">
      <div className="statusline">
        <b>{SHIPMENT}</b>
        <span>{`${done} of ${m.tasks.length} done`}</span>
        <button type="button" onClick={m.reset}>
          {m.asked ? 'Confirm reset' : 'Reset demo'}
        </button>
      </div>
      <div className="meter">
        <i style={{ width: `${m.tasks.length ? (done / m.tasks.length) * 100 : 0}%` }} />
      </div>
      <div className="deskbody">
        <div className="tools" role="group" aria-label="Workspace tools">
          {TOOLS.map(t => (
            <button key={t} type="button" aria-pressed={m.tool === t} onClick={() => m.open(t)}>
              <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeLinejoin="round"
                strokeWidth="1.7"
              >
                <path d={TABS[t].sign} />
              </svg>
              {TABS[t].label}
            </button>
          ))}
        </div>
        <div className="work">
          <Screen key={m.round} m={m} />
        </div>
      </div>
      <div className="notice" role="status">
        {m.hint}
      </div>
    </div>
  )
}
