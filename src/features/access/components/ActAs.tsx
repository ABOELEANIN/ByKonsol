'use client'

import { Btn, C, mono } from '@/shared/ui/kit'
import { useActing } from '../hooks/useActing'
import { useActPicker } from '../hooks/useActPicker'
import { PartnerPage } from './act-as/PartnerPage'
import { PersonBar } from './act-as/PersonBar'
import { Picker } from './act-as/Picker'
import { ACT_COLOR, useActAs } from './actAsShared'
import { InternalBanner } from './InternalAs'

export { ActAsTasks, ActAsButton, UpgradeButton, UpgradeRequests } from './ActAsExtras'

const light = { fontWeight: 400, color: C.sec } as const

/** The "ACT AS" control shown on every page to users allowed to act on behalf of partners. */
export default function ActAsBar() {
  const [st] = useActAs()
  const picker = useActPicker(st)
  const acting = useActing(st, picker)
  if (!st || (!st.types.length && !st.as_admin && !st.internal_ok && !st.internal_user_id)) return null

  const show = () => {
    acting.forget()
    picker.show()
  }
  const said = picker.open ? '' : acting.msg
  const bar = { color: ACT_COLOR, busy: acting.busy, msg: said, stopText: 'STOP' }
  return (
    <>
      {st.active && !st.as_admin ? (
        <PartnerPage st={st} acting={acting} onSwitch={show} />
      ) : (
        <>
          {st.active && (
            <PersonBar
              {...bar}
              title="ACTING AS EXTERNAL ADMIN"
              onStop={acting.stop}
              who={
                <span translate="no">
                  {st.name}
                  {st.prt_code ? (
                    <span style={{ fontFamily: mono, fontSize: 11, fontWeight: 400, color: C.faint }}>
                      {' '}
                      · {st.prt_code}
                    </span>
                  ) : null}
                  {st.customer_name ? <span style={light}> · {st.customer_name}</span> : null}
                </span>
              }
            />
          )}
          {st.internal_user_id && (
            <InternalBanner
              st={st}
              onSwitch={() => {
                picker.pickType('INT')
                show()
              }}
            />
          )}
          {st.manager_customer_id && !st.internal_user_id && (
            <PersonBar
              {...bar}
              title="ACTING AS LOGISTICS MANAGER"
              onStop={acting.stopManager}
              who={
                <>
                  {st.manager_customer_name}
                  {st.manager_names ? <span style={light}> · {st.manager_names}</span> : null}
                </>
              }
            >
              <Btn small variant="ghost" color={C.sec} disabled={acting.busy} onClick={show}>
                ACT AS EXTERNAL ORGANIZATION
              </Btn>
            </PersonBar>
          )}
        </>
      )}
      {picker.open && <Picker st={st} picker={picker} acting={acting} />}
    </>
  )
}
