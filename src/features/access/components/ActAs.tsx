'use client'

import { Btn, C, mono } from '@/shared/ui/kit'
import { useActing } from '../hooks/useActing'
import { useActPicker } from '../hooks/useActPicker'
import { useStillActing } from '../hooks/useStillActing'
import { PartnerPage } from './act-as/PartnerPage'
import { PersonBar } from './act-as/PersonBar'
import { Picker } from './act-as/Picker'
import { ACT_COLOR, useActAs } from './actAsShared'
import { InternalBanner } from './InternalAs'

export { ActAsTasks, ActAsButton, UpgradeButton, UpgradeRequests } from './ActAsExtras'

const light = { fontWeight: 400, color: C.sec } as const

const mayAct = (st: BarProps['st'] | null): st is BarProps['st'] =>
  !!st && !!(st.types.length || st.as_admin || st.internal_ok || st.internal_user_id)
/** As Portal Admin, and not as somebody else on top of it: that one has its own bar */
const onlyAdmin = (st: BarProps['st']) =>
  !!st.admin_active && !st.active && !st.internal_user_id && !st.manager_customer_id
type Acting = ReturnType<typeof useActing>
type BarProps = {
  st: NonNullable<ReturnType<typeof useActAs>[0]>
  acting: Acting
  bar: { color: string; busy: Acting['busy']; msg: string; stopText: string }
  show: () => void
}
const AsExternal = ({ st, acting, bar }: BarProps) => (
  <PersonBar
    {...bar}
    stopText={st.back_to_manager ? 'STOP · BACK TO LOGISTICS MANAGER' : bar.stopText}
    title="ACTING AS EXTERNAL ADMIN"
    onStop={acting.stop}
    who={
      <span translate="no">
        {st.name}
        {st.prt_code ? (
          <span style={{ fontFamily: mono, fontSize: 11, fontWeight: 400, color: C.faint }}> · {st.prt_code}</span>
        ) : null}
        {st.customer_name ? <span style={light}> · {st.customer_name}</span> : null}
      </span>
    }
  />
)
const AsManager = ({ st, acting, bar, show }: BarProps) => (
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
)

const AsPortalAdmin = ({ st, acting, bar }: BarProps) =>
  onlyAdmin(st) ? <PersonBar {...bar} title="ACTING AS PORTAL ADMIN" onStop={acting.stopAdmin} who={null} /> : null

/** Acting ended by itself: the pages show one's own organization again, and that has to be said */
function Ended({ st, bar, hidden, show }: Omit<BarProps, 'acting'> & { hidden: boolean }) {
  const [ended, close] = useStillActing(st)
  if (!ended || hidden) return null
  return (
    <PersonBar
      {...bar}
      title="ACT AS HAS ENDED"
      who={<span style={light}>It stops by itself after 2 hours. The pages show your own organization again.</span>}
      stopText="OK"
      onStop={close}
    >
      <Btn small variant="ghost" color={C.sec} onClick={show}>
        ACT AS
      </Btn>
    </PersonBar>
  )
}

/** The "ACT AS" control shown on every page to users allowed to act on behalf of partners. */
export default function ActAsBar() {
  const [st] = useActAs()
  const picker = useActPicker(st)
  const acting = useActing(st, picker)
  if (!mayAct(st)) return null

  const show = () => {
    acting.forget()
    picker.show()
  }
  const said = picker.open ? '' : acting.msg
  const bar = { color: ACT_COLOR, busy: acting.busy, msg: said, stopText: 'STOP' }
  const bars = { st, acting, bar, show }
  return (
    <>
      <Ended {...{ st, bar, show }} hidden={picker.open} />
      {st.active && !st.as_admin ? (
        <PartnerPage st={st} acting={acting} onSwitch={show} />
      ) : (
        <>
          {st.active && <AsExternal {...bars} />}
          {st.internal_user_id && (
            <InternalBanner
              st={st}
              onSwitch={() => {
                picker.pickType('INT')
                show()
              }}
            />
          )}
          {st.manager_customer_id && !st.internal_user_id && <AsManager {...bars} />}
          <AsPortalAdmin {...bars} />
        </>
      )}
      {picker.open && <Picker st={st} picker={picker} acting={acting} />}
    </>
  )
}
