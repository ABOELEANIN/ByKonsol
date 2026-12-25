import { Btn, C } from '@/shared/ui/kit'
import { InternalUserList } from '../InternalAs'
import type { ActAsState } from '../actAsShared'
import type { ActPicker } from '../../hooks/useActPicker'
import type { Acting } from '../../hooks/useActing'
import { PartyList } from './PartyList'
import { Refusal } from './PersonBar'
import { PickerTop } from './PickerTop'

/** The window in which one chooses for whom to act */
export function Picker({ st, picker, acting }: { st: ActAsState; picker: ActPicker; acting: Acting }) {
  return (
    <div
      role="presentation"
      onClick={picker.close}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.45)',
        zIndex: 2000,
        display: 'flex',
        justifyContent: 'flex-end',
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="ACT AS"
        onKeyDown={e => e.key === 'Escape' && picker.close()}
        onClick={e => e.stopPropagation()}
        style={{
          width: 'min(520px, 100vw)',
          height: '100%',
          background: C.surface,
          borderInlineStart: `1px solid ${C.border}`,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <PickerTop {...{ st, picker, acting }} />
        <div style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <Refusal msg={acting.msg} />
          {picker.type === 'INT' ? (
            <InternalUserList q={picker.q} currentId={st.internal_user_id} />
          ) : (
            <PartyList {...{ st, picker, acting }} />
          )}
        </div>
        <div
          style={{
            padding: '12px 20px',
            borderTop: `1px solid ${C.border}`,
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          {st.active ? (
            <Btn variant="ghost" color={C.red} disabled={acting.busy} onClick={acting.stop}>
              STOP ACTING
            </Btn>
          ) : (
            <span />
          )}
          <Btn variant="ghost" color={C.sec} onClick={picker.close}>
            CLOSE
          </Btn>
        </div>
      </div>
    </div>
  )
}
