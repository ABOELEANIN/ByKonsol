import type { Db } from '@/infra/supabase/types'
import { fileProblem, paperPath, type Paper } from '@/shared/lib/papers'
import { errMsg } from '@/shared/ui/kit'
import type { PaperWork } from '@/shared/ui/PaperList'
import * as data from '../data/papers'

type Page = {
  db: Db
  organization: string
  busy: boolean
  flash: (msg: string, ok?: boolean) => void
  change: (run: () => PromiseLike<{ error: unknown }>, done?: string) => Promise<boolean>
}

/** Adds, opens and takes out the papers of one record; about says what kind of record it is */
export const usePapers =
  ({ db, organization, busy, flash, change }: Page) =>
  (about: string, id: string): PaperWork => ({
    busy,
    add: async (kind, file, replaces) => {
      const problem = fileProblem(file)
      if (problem) return void flash(problem, false)
      return change(async () => {
        const path = paperPath(organization, 'papers', id, file.name)
        const sent = await data.storeFile(db, path, file)
        if (sent.error) return sent
        const kept = await data.savePaper(db, {
          ...{ about, about_id: id, kind, file_name: file.name, storage_path: path, replaces: replaces ?? null },
        })
        if (kept.error) await data.deleteFile(db, path)
        return kept
      })
    },
    open: async (paper: Paper) => {
      const { data: link, error } = await data.fileUrl(db, paper.storage_path)
      if (error) return flash(errMsg(error), false)
      window.open(link.signedUrl, '_blank', 'noopener')
    },
    remove: (paper, note) => change(() => data.removePaper(db, paper, note), 'Taken out'),
  })
