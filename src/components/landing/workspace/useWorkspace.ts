'use client'
import { useState } from 'react'
import { startTables, startTasks, type External, type Table, type Task } from './model'

export const TOOLS = ['workflow', 'tables', 'tasks', 'portals', 'integrations'] as const
export type Tool = (typeof TOOLS)[number]

const HINTS: Record<Tool, string> = {
  workflow: 'Start with the sample steps or add one of your own.',
  tables: 'Tables are local. Export a CSV to keep your work.',
  tasks: 'Changes update the workflow automatically.',
  portals: 'Only assigned tasks appear in this sample view.',
  integrations: 'Use sample data only.',
}

/** The state of the sample workspace. `go` opens another tool from inside a tool. */
export function useWorkspace(onGo: () => void) {
  const [tool, setTool] = useState<Tool>('workflow')
  const [tasks, setTasks] = useState(startTasks)
  const [tables, setTables] = useState(startTables)
  const [external, setExternal] = useState<External>('CARRIER')
  const [note, say] = useState('')
  const [asked, setAsked] = useState(false)
  const [round, setRound] = useState(0)

  const open = (t: Tool) => {
    setTool(t)
    setAsked(false)
    say('')
  }
  const go = (t: Tool) => {
    open(t)
    onGo()
  }
  const changeTasks = (next: Task[], message = 'Saved in this demo.') => {
    setTasks(next)
    setAsked(false)
    say(message)
  }
  const changeTables = (next: Table[], message = 'Saved in this demo.') => {
    setTables(next)
    setAsked(false)
    say(message)
  }
  /** The first press asks, the second one clears */
  const reset = () => {
    if (!asked) {
      setAsked(true)
      say('Click again to clear all demo edits.')
      return
    }
    setTasks(startTasks())
    setTables(startTables())
    setExternal('CARRIER')
    setRound(round + 1)
    open('workflow')
    say('Sample workspace restored.')
  }
  const hint = note || HINTS[tool]
  return {
    tool,
    open,
    go,
    tasks,
    changeTasks,
    tables,
    changeTables,
    external,
    setExternal,
    say,
    hint,
    asked,
    reset,
    round,
  }
}
export type WorkspaceModel = ReturnType<typeof useWorkspace>
