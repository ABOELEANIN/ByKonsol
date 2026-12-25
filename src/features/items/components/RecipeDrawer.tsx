'use client'

import { C, Drawer, Btn } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { recipeActions } from '../lib/recipeRules'
import { RecipeHeader } from './RecipeHeader'
import { RecipeLevels } from './RecipeLevels'
import { RecipeLines } from './RecipeLines'
import { useRecipe, type RecipeModel, type RecipeProps } from './useRecipe'

function SaveButtons({ m: { busy, loaded, save } }: { m: RecipeModel }) {
  const wait = busy || !loaded
  return (
    <>
      <Btn variant="ghost" disabled={wait} onClick={() => save()}>
        {busy ? 'SAVING…' : 'SAVE DRAFT'}
      </Btn>
      <Btn disabled={wait} onClick={() => save('APPROVE')}>
        APPROVE
      </Btn>
    </>
  )
}
/** What can be done with it now: a draft is saved, approved or deleted; an approved one gets a new version or is retired. */
function RecipeButtons({ m, onClose }: { m: RecipeModel; onClose: () => void }) {
  const { id, meta, h, busy, byHand, edit, act, newVersion } = m
  const can = recipeActions({ mayWrite: meta.can_write, byHand, saved: id !== null, status: h.status })
  return (
    <>
      {can.remove && (
        <Btn variant="ghost" color="#FB7185" disabled={busy} onClick={() => act('DELETE')}>
          DELETE DRAFT
        </Btn>
      )}
      {can.retire && (
        <Btn variant="ghost" color="#FB7185" disabled={busy} onClick={() => act('RETIRE')}>
          RETIRE
        </Btn>
      )}
      <Btn variant="ghost" color={C.sec} onClick={onClose} disabled={busy}>
        CLOSE
      </Btn>
      {can.renew && (
        <Btn disabled={busy} onClick={newVersion}>
          NEW VERSION
        </Btn>
      )}
      {can.approve && (
        <Btn disabled={busy} onClick={() => act('APPROVE')}>
          APPROVE
        </Btn>
      )}
      {edit && <SaveButtons m={m} />}
    </>
  )
}

export function RecipeDrawer({ onClose, ...props }: RecipeProps & { onClose: () => void }) {
  const m = useRecipe(props)
  const { id, meta, h, loaded } = m
  return (
    <Drawer
      open
      onClose={onClose}
      width={1100}
      kicker={`BILL OF MATERIAL · ${(meta.organization_name || '').toUpperCase()}`}
      title={id === null ? 'New bill of material' : loaded ? `${h.item_code} · v${h.version}` : '…'}
      footer={<RecipeButtons m={m} onClose={onClose} />}
    >
      <NoAnswer why={m.why} again={m.again} />
      {loaded && <RecipeHeader m={m} />}
      {loaded && <RecipeLines m={m} />}
      {id !== null && h.item_code && <RecipeLevels m={m} />}
    </Drawer>
  )
}
