'use client'
import { Btn, C, Drawer } from '@/shared/ui/kit'
import type { Dec } from '../../lib/customs'
import { isExport } from '../../lib/declaration'
import type { Customs } from '../../hooks/useCustoms'
import { Corrections } from './Corrections'
import { DeclarationHead } from './DeclarationHead'
import { DeclarationLines } from './DeclarationLines'

/** The form of one customs declaration */
export function DeclarationDrawer({ m }: { m: Customs }) {
  const { record: dec, setRecord, busy, show } = m.declaration
  const change = (to: (d: Dec) => Dec) => setRecord(d => d && to(d))
  const close = () => show(null)
  return (
    <Drawer
      open={!!dec}
      onClose={close}
      kicker={isExport(dec) ? 'EXPORT CUSTOMS DECLARATION' : 'IMPORT CUSTOMS DECLARATION'}
      title={`${dec?.decl_type || 'ICD'} · ${dec?.declaration_no || (dec?.id ? 'DRAFT' : 'NEW')}`}
      width={1180}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <Btn variant="ghost" color={C.muted} onClick={close}>
            CANCEL
          </Btn>
          <Btn disabled={busy} onClick={m.saveDeclaration}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
      {dec && (
        <>
          <DeclarationHead m={m} dec={dec} change={change} />
          <DeclarationLines m={m} dec={dec} change={change} />
          <Corrections key={dec.id} m={m} dec={dec} />
        </>
      )}
    </Drawer>
  )
}
