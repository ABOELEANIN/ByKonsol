// The rows of a process: a change of a row that is gone, or that belongs to somebody else, is an error and never "saved".
import { describe, expect, it } from 'vitest'
import * as rows from '@/features/flows/data/tables'
import type { Db } from '@/infra/supabase/types'
import { GONE } from '@/shared/lib/changed'
import { fakeDb } from './support/fakeDb'

const { updateAnnotation, deleteAnnotation, updateEdge, deleteEdge, updateNode, updateKnowledge } = rows
const { deleteKnowledge, updateStep, deleteStep, updatePhase, deletePhase, updateTemplate, deleteAiRecipient } = rows
type Change = (db: Db, id: string, patch: object) => PromiseLike<{ data: unknown; error: { message: string } | null }>
const CHANGES: [string, Change][] = [
  ['workflow_annotations', updateAnnotation],
  ['workflow_annotations', deleteAnnotation],
  ['workflow_edges', updateEdge],
  ['workflow_edges', deleteEdge],
  ['workflow_nodes', updateNode],
  ['workflow_knowledge', updateKnowledge],
  ['workflow_knowledge', deleteKnowledge],
  ['steps', updateStep],
  ['steps', deleteStep],
  ['phases', updatePhase],
  ['phases', deletePhase],
  ['templates', updateTemplate],
  ['workflow_ai_recipients', deleteAiRecipient],
]

describe.each(CHANGES)('%s', (table, change) => {
  const ask = async (answer: unknown) => {
    const fake = fakeDb({ [`${table}.update`]: answer, [`${table}.delete`]: answer })
    const { error } = await change(fake.db as unknown as Db, 'r1', {})
    expect(fake.calls.at(-1)?.filters).toContainEqual(['eq', 'id', 'r1'])
    return error?.message ?? null
  }

  it(`${change.name}: only that row, and only when the database did it`, async () => {
    expect(await ask([{ id: 'r1' }])).toBeNull()
    expect(await ask([])).toBe(GONE)
    expect(await ask({ error: { message: 'Not allowed' } })).toBe('Not allowed')
  })
})
