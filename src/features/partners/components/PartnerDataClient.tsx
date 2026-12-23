'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { partnerDeleteRow, partnerMyCustomers, partnerRows, partnerSaveRow, partnerTables } from '../data/partnerData'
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
import { rowsOf } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { pressRow } from '@/shared/ui/press'

const CODES = ['PRB', 'PDP', 'PUS'] as const
type Code = (typeof CODES)[number]
interface Col {
  n: string
  t: string
}
interface Tbl {
  code: Code
  title: string
  cols: Col[]
  key_cols: string[]
}
interface Customer {
  tenant_id: string
  customer: string
  prt_code: string
  prt_name: string
  cnt_code: string
}
interface Row {
  row_key: string
  data: Record<string, string | undefined>
}

const TAB: Record<Code, string> = { PRB: 'BRANCHES', PDP: 'DEPARTMENTS', PUS: 'USERS' }
const KEY: Record<Code, string> = { PRB: 'BRN_CODE', PDP: 'PDP_CODE', PUS: 'PUS_CODE' }
// Filled in by the portal, not typed
const AUTO = new Set(['PRT_CODE', 'PRT_NAME', 'BRN_CODE', 'PDP_CODE', 'PUS_CODE', 'BRN_NAME', 'PRC_CODE'])
// Columns shown in each list
const LIST: Record<Code, string[]> = {
  PRB: ['BRN_CODE', 'BRN_NAME', 'BTY_CODE', 'CITY', 'PHONE', 'EMAIL', 'ACTIVE'],
  PDP: ['PDP_CODE', 'PDP_NAME', 'BRN_NAME', 'PDT_CODE', 'EMAIL', 'PHONE', 'ACTIVE'],
  PUS: ['PUS_CODE', 'FULL_NAME', 'JOB_TITLE', 'PDP_CODE', 'EMAIL', 'MOBILE', 'ACTIVE'],
}
const label = (n: string) => n.replace(/_/g, ' ')

export default function PartnerDataClient({ companyName }: { companyName: string }) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [customers, setCustomers] = useState<Customer[]>([])
  const [tables, setTables] = useState<Tbl[]>([])
  const [cust, setCust] = useState('')
  const [tab, setTab] = useState<Code>('PRB')
  const [rows, setRows] = useState<Record<Code, Row[]>>({ PRB: [], PDP: [], PUS: [] })
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState('')
  const ask = useLatest()
  const [edit, setEdit] = useState<{ key: string | null; data: Record<string, string | undefined> } | null>(null)
  const [busy, setBusy] = useState(false)

  const start = useCallback(async () => {
    const [mine, lists] = await Promise.all([partnerMyCustomers(supabase), partnerTables(supabase)])
    const error = mine.error || lists.error
    setFailed(error ? errMsg(error) : '')
    const list = rowsOf<Customer>(mine.data)
    setCustomers(list)
    setTables(rowsOf<Tbl>(lists.data))
    if (list.length && !error) setCust(list[0].tenant_id)
    else setLoading(false)
  }, [supabase])
  useEffect(() => {
    start()
  }, [start])

  const load = useCallback(async () => {
    if (!cust) return
    const newest = ask()
    setLoading(true)
    const [prb, pdp, pus] = await Promise.all(
      CODES.map(code => partnerRows(supabase, { p_tenant: cust, p_code: code })),
    )
    if (!newest()) return // another customer was chosen meanwhile
    const error = prb.error || pdp.error || pus.error
    setFailed(error ? errMsg(error) : '')
    setRows({ PRB: rowsOf<Row>(prb.data), PDP: rowsOf<Row>(pdp.data), PUS: rowsOf<Row>(pus.data) })
    setLoading(false)
  }, [ask, cust, supabase])
  useEffect(() => {
    load()
  }, [load])

  const me = customers.find(c => c.tenant_id === cust)
  const tbl = tables.find(t => t.code === tab)
  const branches = rows.PRB.map(r => ({ value: r.row_key, label: `${r.data.BRN_NAME || r.row_key} · ${r.row_key}` }))
  const depts = rows.PDP.map(r => ({ value: r.row_key, label: `${r.data.PDP_NAME || r.row_key} · ${r.row_key}` }))

  async function save() {
    if (!edit || !cust) return
    if (tab !== 'PRB' && !edit.data.BRN_CODE) {
      flash('Choose the branch', false)
      return
    }
    if (tab === 'PRB' && !edit.data.BRN_NAME) {
      flash('Type the branch name', false)
      return
    }
    if (tab === 'PDP' && !edit.data.PDP_NAME) {
      flash('Type the department name', false)
      return
    }
    if (tab === 'PUS' && !edit.data.FULL_NAME) {
      flash('Type the full name', false)
      return
    }
    const d: Record<string, string | undefined> = { ...edit.data }
    if (d.BRN_CODE && tab !== 'PRB')
      d.BRN_NAME = rows.PRB.find(r => r.row_key === d.BRN_CODE)?.data.BRN_NAME || d.BRN_NAME
    for (const k of Object.keys(d))
      if (typeof d[k] === 'string') {
        d[k] = d[k].trim()
        if (!d[k]) delete d[k]
      }
    setBusy(true)
    const { data, error } = await partnerSaveRow(supabase, {
      p_tenant: cust,
      p_code: tab,
      p_key: edit.key,
      p_data: d,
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

  const field = (c: Col) => {
    const v = edit?.data[c.n] ?? ''
    // a department belongs to one branch: another branch, another choice of department
    const also = c.n === 'BRN_CODE' && tab === 'PUS' ? { PDP_CODE: '' } : {}
    const set = (x: string) => setEdit(e => e && { ...e, data: { ...e.data, ...also, [c.n]: x } })
    if (c.n === 'BRN_CODE' && tab !== 'PRB')
      return (
        <Field key={c.n} label="BRANCH" required>
          <Select value={v} onChange={set} placeholder="Choose…" options={branches} />
        </Field>
      )
    if (c.n === 'PDP_CODE' && tab === 'PUS')
      return (
        <Field key={c.n} label="DEPARTMENT">
          <Select
            value={v}
            onChange={set}
            placeholder="None"
            options={depts.filter(
              o =>
                !edit?.data.BRN_CODE ||
                rows.PDP.find(r => r.row_key === o.value)?.data.BRN_CODE === edit?.data.BRN_CODE,
            )}
          />
        </Field>
      )
    if (AUTO.has(c.n) && !(c.n === 'BRN_NAME' && tab === 'PRB')) return null
    if (c.t === 'yesno')
      return (
        <Field key={c.n} label={label(c.n)}>
          <Select
            value={v || (c.n === 'ACTIVE' ? 'Y' : '')}
            onChange={set}
            placeholder={c.n === 'ACTIVE' ? undefined : '—'}
            options={[
              { value: 'Y', label: 'Yes' },
              { value: 'N', label: 'No' },
            ]}
          />
        </Field>
      )
    return (
      <Field key={c.n} label={label(c.n)}>
        <Input
          value={v}
          onChange={e => set(e.target.value)}
          placeholder={c.n === 'CNT_CODE' ? me?.cnt_code : undefined}
        />
      </Field>
    )
  }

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
          <NoAnswer why={failed} again={start} />
          {!failed && <Empty>NO CUSTOMER HAS LINKED YOUR ORGANIZATION AS AN EXTERNAL ORGANIZATION YET</Empty>}
        </Panel>
      ) : (
        <Panel>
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
            <span style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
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
          <NoAnswer why={failed} again={load} />
          {failed ? null : loading ? (
            <Empty>LOADING…</Empty>
          ) : rows[tab].length === 0 ? (
            <Empty>NONE YET — ADD THE FIRST ONE</Empty>
          ) : (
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
                        <Td
                          key={c}
                          style={{ fontFamily: c === KEY[tab] ? mono : exo, fontSize: 13, whiteSpace: 'nowrap' }}
                        >
                          {String(r.data[c] ?? '')}
                        </Td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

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
        {tbl?.cols.map(field)}
      </Drawer>
      {node}
    </div>
  )
}
