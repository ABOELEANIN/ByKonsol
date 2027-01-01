import { useCallback } from 'react'
import type { Values } from '@/features/customs/fields'
import { useOwnList } from '@/features/customs/list'
import type { Db } from '@/infra/supabase/types'
import { regimeHome, saveProof } from '../data/crossings'
import type { Code, Home } from '../lib/crossings'

/** One of the four pages: its customs files, and the proof that goods are the same */
export function useCrossings(code: Code, flash: (msg: string, ok?: boolean) => void) {
  const nothing = useCallback(() => {}, [])
  const read = useCallback((db: Db) => regimeHome(db, code), [code])
  const { db, change, form: proof, ...list } = useOwnList<Home, Values>(read, flash, nothing)
  return {
    ...{ ...list, proof },
    saveProof: (v: Values) => proof.save(() => change(() => saveProof(db, v), 'Saved')),
    undoProof: (undo: string, reason: string) => change(() => saveProof(db, { undo, reason }), 'Taken back'),
  }
}
export type Crossings = ReturnType<typeof useCrossings>
