import { Btn, C, Input, exo } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { INT_COLOR } from '../InternalAs'
import { ACT_COLOR, ACT_SEARCH, ACT_TYPE, lab, type ActAsState } from '../actAsShared'
import type { ActPicker } from '../../hooks/useActPicker'
import type { Acting } from '../../hooks/useActing'

const ACT_PICK = 'or pick one of its external organizations below'
const ADMIN_VIEW = 'You see the pages and have the rights of a Portal Admin until you press STOP, for 2 hours at most.'

type Props = { st: ActAsState; picker: ActPicker; acting: Acting }

/** Title, Portal Customer, kind of organization and search of the ACT AS window */
export function PickerTop({ st, picker, acting }: Props) {
  const { type, plat, q, setQ, pickType } = picker
  const kinds = [
    ...st.types.map(t => ({ t, text: (ACT_TYPE[t] || t).toUpperCase(), color: ACT_COLOR })),
    ...(st.internal_ok ? [{ t: 'INT', text: 'INTERNAL USER', color: INT_COLOR }] : []),
  ]
  const search = ACT_SEARCH[type] || 'Search name or code'
  return (
    <div style={{ padding: '18px 20px', borderBottom: `1px solid ${C.border}` }}>
      <div style={lab}>ACT AS · ON BEHALF</div>
      <div style={{ fontFamily: exo, fontSize: 18, fontWeight: 700, color: C.text, marginTop: 4 }}>
        {type === 'INT' ? 'Act as an internal user' : 'Act on behalf of an external organization'}
      </div>
      <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 6, lineHeight: 1.6 }}>
        <span>
          {plat
            ? 'Choose the Portal Customer you are working for (on behalf of its Logistics Manager), then one of its external organizations.'
            : "Only external organizations in your organization's data are listed."}
        </span>{' '}
        <span>Every step you do is recorded as done by you on their behalf.</span>
      </div>
      {plat && st.admin_ok && !st.admin_active && <AdminChoice acting={acting} />}
      {plat && <CustomerChoice {...{ st, picker, acting }} />}
      <div style={{ display: 'flex', gap: 6, marginTop: 12 }}>
        {kinds.map(k => (
          <Btn
            key={k.t}
            small
            variant={k.t === type ? undefined : 'ghost'}
            color={k.t === type ? k.color : C.sec}
            onClick={() => pickType(k.t)}
          >
            {k.text}
          </Btn>
        ))}
      </div>
      <div style={{ marginTop: 10 }}>
        <Input value={q} aria-label={search} placeholder={search} onChange={e => setQ(e.target.value)} />
      </div>
    </div>
  )
}

/** The Portal Super Admin works with the pages and rights of a Portal Admin */
const AdminChoice = ({ acting }: Pick<Props, 'acting'>) => (
  <div style={{ marginTop: 12 }}>
    <div style={lab}>PORTAL ADMIN</div>
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
      <Btn small color={ACT_COLOR} disabled={acting.busy} onClick={acting.startAdmin}>
        ACT AS PORTAL ADMIN
      </Btn>
      <span style={{ fontFamily: exo, fontSize: 12, color: C.faint }}>{ADMIN_VIEW}</span>
    </div>
  </div>
)

function CustomerChoice({ st, picker, acting }: Props) {
  const { customer, customers, pickCustomer } = picker
  return (
    <div style={{ marginTop: 12 }}>
      <div style={lab}>PORTAL CUSTOMER</div>
      <NoAnswer why={customers.why} again={customers.again} />
      <select
        aria-label="Portal Customer"
        value={customer}
        onChange={e => pickCustomer(e.target.value)}
        style={{
          width: '100%',
          marginTop: 4,
          background: C.bg,
          color: C.text,
          border: `1px solid ${C.border}`,
          borderRadius: 6,
          padding: '7px 10px',
          fontFamily: exo,
          fontSize: 13,
        }}
      >
        {(customers.rows ?? []).map(c => (
          <option key={c.customer_id} value={c.customer_id ?? ''}>
            {c.name}
            {c.manager ? ` · ${c.manager}` : ''}
          </option>
        ))}
      </select>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
        {st.manager_customer_id && st.manager_customer_id === customer ? (
          <span style={{ ...lab, color: ACT_COLOR }}>
            YOU ARE ACTING AS THIS PORTAL CUSTOMER&apos;S LOGISTICS MANAGER
          </span>
        ) : (
          <Btn small color={ACT_COLOR} disabled={acting.busy || !customer} onClick={acting.startManager}>
            ACT AS ITS LOGISTICS MANAGER
          </Btn>
        )}
        <span style={{ fontFamily: exo, fontSize: 12, color: C.faint }}>{ACT_PICK}</span>
      </div>
    </div>
  )
}
