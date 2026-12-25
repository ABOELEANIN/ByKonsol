import { Btn, C, exo, mono } from '@/shared/ui/kit'
import { ActAsTasks } from '../ActAsExtras'
import { ACT_COLOR, ACT_PORTAL, lab, type ActAsState } from '../actAsShared'
import type { Acting } from '../../hooks/useActing'
import { PartnerRecords } from './PartnerRecords'
import { Refusal } from './PersonBar'

/** Covers the app while acting for an external organization: its open steps, and in a demo its shipments and orders */
export function PartnerPage({ st, acting, onSwitch }: { st: ActAsState; acting: Acting; onSwitch: () => void }) {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1800,
        background: C.surface,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 1,
          background: C.surface,
          borderBottom: `2px solid ${ACT_COLOR}`,
          padding: '14px 24px',
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ ...lab, color: ACT_COLOR }}>
            <span>{ACT_PORTAL[st.party_type || ''] || 'EXTERNAL ORGANIZATION PORTAL'}</span> ·{' '}
            <span>YOU ARE ACTING ON THEIR BEHALF</span>
            {st.platform && st.customer_name ? (
              <>
                {' '}
                · <span>FOR</span> <span translate="no">{st.customer_name.toUpperCase()}</span>
              </>
            ) : null}
          </div>
          <div style={{ fontFamily: exo, fontSize: 20, fontWeight: 700, color: C.text, marginTop: 2 }}>
            {st.name}
            {st.prt_code ? (
              <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, fontWeight: 400 }}> · {st.prt_code}</span>
            ) : null}
          </div>
        </div>
        <Btn small variant="ghost" color={C.sec} disabled={acting.busy} onClick={onSwitch}>
          SWITCH EXTERNAL ORGANIZATION
        </Btn>
        <Btn small color={C.red} disabled={acting.busy} onClick={acting.stop}>
          {st.manager_customer_id ? 'STOP · BACK TO LOGISTICS MANAGER' : 'STOP · BACK TO MY PAGE'}
        </Btn>
        <Refusal msg={acting.msg} />
      </div>
      <ActAsTasks header={false} />
      <PartnerRecords />
    </div>
  )
}
