'use client'

import { C, Drawer, Btn } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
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
  const { id, meta, h, busy, edit, act, newVersion } = m
  const saved = meta.can_write && id !== null
  return (
    <>
      {saved && h.status === 'DRAFT' && (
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
      {saved && h.status !== 'DRAFT' && (
        <Btn disabled={busy} onClick={newVersion}>
          NEW VERSION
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
