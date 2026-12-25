import { useEffect, useState } from 'react'
import { rowsOf } from '@/shared/lib/answers'
import * as data from '../data/ica'
import type { Recipe } from '../lib/ica'
import type { Ica } from './useIca'

/** The bills of material of a product. Nothing is shown of the product before while the answer is on its way. */
export function useRecipes(db: Ica['db'], item: string) {
  const [found, setFound] = useState<{ of: string; rows: Recipe[] } | null>(null)
  useEffect(() => {
    let late = false
    if (item) void data.recipes(db, item).then(a => late || setFound({ of: item, rows: rowsOf(a.data) }))
    return () => {
      late = true
    }
  }, [db, item])
  return found?.of === item ? found.rows : []
}
