'use client'

import { C, Drawer, Btn } from '@/shared/ui/kit'
import { RecipeHeader } from './RecipeHeader'
import { RecipeLevels } from './RecipeLevels'
import { RecipeLines } from './RecipeLines'
import { useRecipe, type RecipeProps } from './useRecipe'

export function RecipeDrawer({ onClose, ...props }: RecipeProps & { onClose: () => void }) {
  const m = useRecipe(props)
  const { id, meta, h, busy, loaded, edit, save, act, newVersion } = m
  return (
    <Drawer
      open
      onClose={onClose}
      width={1100}
      kicker={`BILL OF MATERIAL · ${(meta.organization_name || '').toUpperCase()}`}
      title={id === null ? 'New bill of material' : `${h.item_code} · v${h.version}`}
      footer={
        <>
          {meta.can_write && id !== null && h.status === 'DRAFT' && (
            <Btn variant="ghost" color="#FB7185" disabled={busy} onClick={() => act('DELETE')}>
              DELETE DRAFT
            </Btn>
          )}
          {meta.can_write && h.status === 'APPROVED' && (
            <Btn variant="ghost" color="#FB7185" disabled={busy} onClick={() => act('RETIRE')}>
              RETIRE
            </Btn>
          )}
          <Btn variant="ghost" color={C.sec} onClick={onClose} disabled={busy}>
            CLOSE
          </Btn>
          {meta.can_write && id !== null && h.status !== 'DRAFT' && (
            <Btn disabled={busy} onClick={newVersion}>
              NEW VERSION
            </Btn>
          )}
          {edit && (
            <Btn variant="ghost" disabled={busy || !loaded} onClick={() => save()}>
              {busy ? 'SAVING…' : 'SAVE DRAFT'}
            </Btn>
          )}
          {edit && (
            <Btn disabled={busy || !loaded} onClick={() => save('APPROVE')}>
              APPROVE
            </Btn>
          )}
        </>
      }
    >
      <RecipeHeader m={m} />
      <RecipeLines m={m} />
      {id !== null && h.item_code && <RecipeLevels m={m} />}
    </Drawer>
  )
}
