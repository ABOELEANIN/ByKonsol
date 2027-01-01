import { extensionsHome, saveExtension, undoExtension } from '../data/claims'
import { extensionToSave, type ExtensionForm, type ExtensionsHome } from '../lib/extensions'
import { useOwnList } from '@/features/customs/list'

/** The tab EXTRA MONTHS */
export function useExtensions(flash: (msg: string, ok?: boolean) => void, after: () => void) {
  const { db, change, ...list } = useOwnList<ExtensionsHome, ExtensionForm>(extensionsHome, flash, after)
  return {
    ...list,
    save: (f: ExtensionForm, h: ExtensionsHome) =>
      list.form.save(() => change(() => saveExtension(db, extensionToSave(f, h)), 'Saved')),
    undo: (id: number, note: string) => change(() => undoExtension(db, id, note), 'Taken back'),
  }
}
export type Extensions = ReturnType<typeof useExtensions>
