'use client'
import { useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { partnerDeleteRow, partnerSaveRow } from '../data/partnerData'
import { usePartnerData } from '../hooks/usePartnerData'
import { CODES, missingIn, placeOf, toSave, type Code, type Col, type Values } from '../lib/partnerRows'
import {
  Btn,
  C,
  Drawer,
  Empty,
  Field,
  Input,
  PageHeader,
  Panel,
  Select,
  Td,
  Th,
  errMsg,
  exo,
  mono,
  useToast,
} from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { pressRow } from '@/shared/ui/press'
import { SitePlace } from '@/shared/ui/SitePlace'

const TAB: Record<Code, string> = { PRB: 'BRANCHES', PDP: 'DEPARTMENTS', PUS: 'USERS' }
const KEY: Record<Code, string> = { PRB: 'BRN_CODE', PDP: 'PDP_CODE', PUS: 'PUS_CODE' }
// Filled in by the portal, not typed
const AUTO = new Set(['PRT_CODE', 'PRT_NAME', 'BRN_CODE', 'PDP_CODE', 'PUS_CODE', 'BRN_NAME', 'PRC_CODE', 'LOC_CODE'])
// Columns shown in each list
const LIST: Record<Code, string[]> = {
  PRB: ['BRN_CODE', 'BRN_NAME', 'BTY_CODE', 'CITY', 'PHONE', 'EMAIL', 'ACTIVE'],
  PDP: ['PDP_CODE', 'PDP_NAME', 'BRN_NAME', 'PDT_CODE', 'EMAIL', 'PHONE', 'ACTIVE'],
  PUS: ['PUS_CODE', 'FULL_NAME', 'JOB_TITLE', 'PDP_CODE', 'EMAIL', 'MOBILE', 'ACTIVE'],
}
const label = (n: string) => n.replace(/_/g, ' ')

type Choices = { value: string; label: string }[]
type FieldProps = {
  c: Col
  tab: Code
  data: Values
  put: (part: Values) => void
  rows: ReturnType<typeof usePartnerData>['rows']
  country?: string
}
const YES_NO: Choices = [
  { value: 'Y', label: 'Yes' },
  { value: 'N', label: 'No' },
]
const Branch = ({ data, put, rows, tab }: FieldProps) => (
  <Field label="BRANCH" required>
    <Select
      value={data.BRN_CODE ?? ''}
      // a department belongs to one branch: another branch, another choice of department
      onChange={x => put({ ...(tab === 'PUS' ? { PDP_CODE: '' } : {}), BRN_CODE: x })}
      placeholder="Choose…"
      options={rows.PRB.map(r => ({ value: r.row_key, label: `${r.data.BRN_NAME || r.row_key} · ${r.row_key}` }))}
    />
  </Field>
)
const Department = ({ data, put, rows }: FieldProps) => (
  <Field label="DEPARTMENT">
    <Select
      value={data.PDP_CODE ?? ''}
      onChange={x => put({ PDP_CODE: x })}
      placeholder="None"
      options={rows.PDP.filter(r => !data.BRN_CODE || r.data.BRN_CODE === data.BRN_CODE).map(r => ({
        value: r.row_key,
        label: `${r.data.PDP_NAME || r.row_key} · ${r.row_key}`,
      }))}
    />
  </Field>
)
/** Where a branch is: a UN/LOCODE; a location that the customer chose from its own list stays until another place is chosen */
const Place = ({ data, put, country }: FieldProps) => (
  <Field label="UN/LOCODE" required>
    <SitePlace
      tenant={null}
      codesOnly
      country={data.CNT_CODE || country}
      value={placeOf(data)}
      name={data.LOC_CODE}
      onChange={x => put({ LOC_CODE: '', UNL_CODE: x.replace(/^UNL:/, '') })}
    />
  </Field>
)
const isAuto = ({ n }: Col, tab: Code) => AUTO.has(n) && !(n === 'BRN_NAME' && tab === 'PRB')
/** A column that is typed or chosen as it is */
function OwnField({ c, data, put, country }: FieldProps) {
  const v = data[c.n] ?? ''
  const [standard, empty] = c.n === 'ACTIVE' ? ['Y', undefined] : ['', '—']
  return (
    <Field label={label(c.n)}>
      {c.t === 'yesno' ? (
        <Select value={v || standard} onChange={x => put({ [c.n]: x })} placeholder={empty} options={YES_NO} />
      ) : (
        <Input
          value={v}
          onChange={e => put({ [c.n]: e.target.value })}
          placeholder={c.n === 'CNT_CODE' ? country : undefined}
        />
      )}
    </Field>
  )
}

/** One column of the row; nothing for what the portal fills in itself */
function RowField(p: FieldProps) {
  const { c, tab } = p
  if (c.n === 'BRN_CODE' && tab !== 'PRB') return <Branch {...p} />
  if (c.n === 'PDP_CODE' && tab === 'PUS') return <Department {...p} />
  if (c.n === 'UNL_CODE') return <Place {...p} />
  return isAuto(c, tab) ? null : <OwnField {...p} />
}

type Edit = { key: string | null; data: Values }
/** The lists of the chosen customer, the open row, and saving or deleting it */
function useRows(flash: ReturnType<typeof useToast>['flash']) {
  const supabase = useMemo(() => createClient(), [])
  const lists = usePartnerData()
  const { rows, cust, load } = lists
  const [tab, setTab] = useState<Code>('PRB')
  const [edit, setEdit] = useState<Edit | null>(null)
  const [busy, setBusy] = useState(false)

  async function save() {
    if (!edit || !cust) return
    const missing = missingIn(tab, edit.data)
    if (missing) return flash(missing, false)
    setBusy(true)
    const { data, error } = await partnerSaveRow(supabase, {
      p_tenant: cust,
      p_code: tab,
      p_key: edit.key,
      p_data: toSave(tab, edit.data, rows.PRB),
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash(`${edit.key ? 'Saved' : 'Added'} ${data}`)
    setEdit(null)
    load()
  }
  async function remove() {
    if (!edit?.key || !cust) return
    if (!window.confirm(`Delete ${edit.key}?`)) return
    setBusy(true)
    const { error } = await partnerDeleteRow(supabase, { p_tenant: cust, p_code: tab, p_key: edit.key })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash(`Deleted ${edit.key}`)
    setEdit(null)
    load()
  }

  return {
    ...lists,
    tab,
    setTab,
    edit,
    setEdit,
    busy,
    save,
    remove,
    me: lists.customers.find(c => c.tenant_id === cust),
  }
}
type Part = { m: ReturnType<typeof useRows> }

/** Which customer, and which of the three lists */
const Bar = ({ m: { customers, cust, setCust, me, tab, setTab, rows } }: Part) => (
  <div
    style={{
      padding: 12,
      borderBottom: `1px solid ${C.border}`,
      display: 'flex',
      gap: 14,
      alignItems: 'center',
      flexWrap: 'wrap',
    }}
  >
    <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>CUSTOMER</span>
    <select
      aria-label="Customer"
      value={cust}
      onChange={e => setCust(e.target.value)}
      style={{
        background: C.bg,
        color: C.text,
        border: `1px solid ${C.border}`,
        borderRadius: 6,
        padding: '6px 10px',
        fontFamily: exo,
        fontSize: 13,
      }}
    >
      {customers.map(c => (
        <option key={c.tenant_id} value={c.tenant_id}>
          {c.customer}
        </option>
      ))}
    </select>
    {me && (
      <span style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
        You are <b style={{ color: C.text }}>{me.prt_name}</b> · external organization code {me.prt_code}
      </span>
    )}
    <span style={{ marginInlineStart: 'auto', display: 'flex', gap: 4 }}>
      {CODES.map(k => (
        <button
          key={k}
          onClick={() => setTab(k)}
          style={{
            background: 'none',
            border: 'none',
            borderBottom: `2px solid ${tab === k ? C.orange : 'transparent'}`,
            padding: '6px 10px',
            color: tab === k ? C.text : C.muted,
            fontFamily: mono,
            fontSize: 12,
            letterSpacing: '0.03em',
            cursor: 'pointer',
          }}
        >
          {TAB[k]} ({rows[k].length})
        </button>
      ))}
    </span>
  </div>
)
function Rows({ m: { failed, loading, again, rows, tab, setEdit } }: Part) {
  if (failed || loading) return <Waiting why={failed} again={again} />
  if (!rows[tab].length) return <Empty>NONE YET — ADD THE FIRST ONE</Empty>
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            {LIST[tab].map(c => (
              <Th key={c}>{label(c)}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows[tab].map(r => (
            <tr
              key={r.row_key}
              {...pressRow(() => setEdit({ key: r.row_key, data: { ...r.data } }))}
              style={{ cursor: 'pointer' }}
            >
              {LIST[tab].map(c => (
                <Td key={c} style={{ fontFamily: c === KEY[tab] ? mono : exo, fontSize: 13, whiteSpace: 'nowrap' }}>
                  {String(r.data[c] ?? '')}
                </Td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
function Fields({ m: { tab, tables, rows, me, setEdit }, edit }: Part & { edit: Edit }) {
  const put = (part: Values) => setEdit(e => e && { ...e, data: { ...e.data, ...part } })
  const cols = tables.find(t => t.code === tab)?.cols
  return cols?.map(c => <RowField key={c.n} {...{ c, tab, put, rows }} data={edit.data} country={me?.cnt_code} />)
}
function RowDrawer({ m }: Part) {
  const { edit, setEdit, tab, busy, save, remove } = m
  return (
    <Drawer
      open={!!edit}
      onClose={() => setEdit(null)}
      kicker={TAB[tab]}
      title={edit?.key || 'NEW'}
      width={520}
      footer={
        <>
          {edit?.key && (
            <Btn variant="ghost" color={C.red} disabled={busy} onClick={remove}>
              DELETE
            </Btn>
          )}
          <span style={{ flex: 1 }} />
          <Btn variant="ghost" color={C.muted} onClick={() => setEdit(null)}>
            CANCEL
          </Btn>
          <Btn disabled={busy} onClick={save}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
      {!edit?.key && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.6 }}>
          The code is made for you when you save.
        </div>
      )}
      {edit && <Fields m={m} edit={edit} />}
    </Drawer>
  )
}

export default function PartnerDataClient({ companyName }: { companyName: string }) {
  const { flash, node } = useToast()
  const m = useRows(flash)
  const { customers, cust, loading, failed, again, tab, setEdit } = m
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker={companyName.toUpperCase()}
        title="MY DATA AT CUSTOMERS"
        sub="YOUR BRANCHES, DEPARTMENTS AND CONTACT PEOPLE, AS EACH CUSTOMER SEES THEM"
        right={
          cust && !loading && !failed ? (
            <Btn onClick={() => setEdit({ key: null, data: { ACTIVE: 'Y' } })}>
              + ADD {TAB[tab].slice(0, -1).replace('BRANCHE', 'BRANCH')}
            </Btn>
          ) : undefined
        }
      />

      {customers.length === 0 && !loading ? (
        <Panel>
          <NoAnswer why={failed} again={again} />
          {!failed && <Empty>NO CUSTOMER HAS LINKED YOUR ORGANIZATION AS AN EXTERNAL ORGANIZATION YET</Empty>}
        </Panel>
      ) : (
        <Panel>
          <Bar m={m} />
          <Rows m={m} />
        </Panel>
      )}
      <RowDrawer m={m} />
      {node}
    </div>
  )
}
