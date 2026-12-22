'use client'
// Platform > Organizations, Portal Super Admin only: people who registered a company, and what to do with them.
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Badge, Btn, C, Input, Panel, errMsg, exo } from '@/shared/ui/kit'
import { signupList, type Registration } from '../data/signup'
import { WORK } from '../lib/rules'
import { post } from '../lib/post'

type Action = 'NEW' | 'MATCH' | 'INFO' | 'REJECT' | 'LM' | 'LD' | 'USER'
const HOLD = {
  TAX: 'An organization with this Tax ID is already in ByKonsol',
  NAME: 'An organization with this name is already in ByKonsol',
  LIMIT: 'More than 30 organizations registered in one day',
}
const DONE: Record<Action, string> = {
  NEW: 'The organization is created. You can now assign the role',
  MATCH: 'The person joined the existing organization. You can now assign the role',
  INFO: 'The person was asked for more information',
  REJECT: 'Registration rejected',
  LM: 'Logistics Manager assigned',
  LD: 'Logistics Director assigned',
  USER: 'The person stays an Internal User',
}

export default function NewRegistrations({ onChanged }: { onChanged?: () => void }) {
  const [supabase] = useState(() => createClient())
  const [rows, setRows] = useState<Registration[]>([])
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<[string, boolean] | null>(null)
  const [unsent, setUnsent] = useState('')
  const [ask, setAsk] = useState<{ id: string; action: 'INFO' | 'REJECT'; reason: string } | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await signupList(supabase)
    if (error) setMsg([errMsg(error), false])
    else setRows((data as unknown as Registration[]) || [])
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])

  async function decide(r: Registration, action: Action, reason = '') {
    setBusy(r.id)
    setMsg(null)
    setUnsent('')
    const a = await post('/api/admin/signups', { id: r.id, action, reason })
    setBusy('')
    if (!a.ok) {
      setMsg([a.error || 'Something went wrong. Please try again', false])
      return
    }
    setMsg(a.warning ? [String(a.warning), false] : [DONE[action], true])
    if (a.mailed === false) setUnsent(r.email)
    setAsk(null)
    load()
    onChanged?.()
  }

  if (!rows.length && !msg) return null
  const line = { fontFamily: exo, fontSize: 13, lineHeight: 1.6, color: C.sec }
  return (
    <Panel title={`NEW REGISTRATIONS · ${rows.length}`} style={{ marginBottom: 16 }}>
      <div style={{ padding: '4px 16px 12px' }}>
        {msg && (
          <div role="status" style={{ ...line, color: msg[1] ? C.green : C.red, paddingTop: 10 }}>
            {msg[0]}
          </div>
        )}
        {unsent && (
          <div style={{ ...line, color: C.amber }}>
            <span>No email was sent. Please tell the person yourself:</span>{' '}
            <a href={`mailto:${unsent}`} translate="no" style={{ color: C.blue }}>
              {unsent}
            </a>
          </div>
        )}
        {rows.map(r => {
          const off = busy === r.id
          return (
            <div key={r.id} style={{ padding: '14px 0', borderTop: `1px solid ${C.border}` }}>
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                <div style={{ flex: '1 1 320px', minWidth: 0 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 4 }}>
                    <span translate="no" style={{ fontFamily: exo, fontSize: 15, fontWeight: 600, color: C.text }}>
                      {r.company_name}
                      {r.company_name_local ? ` (${r.company_name_local})` : ''}
                    </span>
                    <Badge color={r.status === 'HELD' ? C.amber : C.blue}>
                      {r.status === 'HELD' ? 'ON HOLD' : 'WAITING FOR A ROLE'}
                    </Badge>
                  </div>
                  <div style={line} translate="no">
                    {[r.country_code, r.city, r.address, r.website].filter(Boolean).join(' · ')}
                  </div>
                  <div style={line}>
                    <span>Tax ID</span> <span translate="no">{r.tax_id}</span>
                  </div>
                  <div style={line} translate="no">
                    {[r.full_name, r.job_title, r.email, r.phone].filter(Boolean).join(' · ')}
                  </div>
                  {r.modules.length > 0 && (
                    <div style={line}>
                      {WORK.filter(([c]) => r.modules.includes(c))
                        .map(([, n]) => n)
                        .join(' · ')}
                    </div>
                  )}
                  <div style={line} translate="no">
                    {new Date(r.submitted_at).toLocaleString()}
                  </div>
                  {r.status === 'HELD' && r.hold_reason && (
                    <div style={{ ...line, color: C.amber }}>
                      <span>{HOLD[r.hold_reason]}</span>
                      {r.match && <span translate="no">: {r.match.name}</span>}
                    </div>
                  )}
                  {r.status === 'ACTIVE' && r.manager && (
                    <div style={{ ...line, color: C.amber }}>
                      <span>This organization already has a Logistics Manager</span>
                      <span translate="no">: {r.manager}</span>
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {r.status === 'ACTIVE' ? (
                    <>
                      {!r.manager && (
                        <Btn color={C.green} disabled={off} onClick={() => decide(r, 'LM')}>
                          ASSIGN AS LOGISTICS MANAGER
                        </Btn>
                      )}
                      <Btn color={C.blue} disabled={off} onClick={() => decide(r, 'LD')}>
                        ASSIGN AS LOGISTICS DIRECTOR
                      </Btn>
                      <Btn variant="ghost" color={C.blue} disabled={off} onClick={() => decide(r, 'USER')}>
                        KEEP AS INTERNAL USER
                      </Btn>
                    </>
                  ) : (
                    <>
                      {r.match && r.match.account !== 'platform' && (
                        <Btn color={C.green} disabled={off} onClick={() => decide(r, 'MATCH')}>
                          JOIN THE EXISTING ORGANIZATION
                        </Btn>
                      )}
                      {r.hold_reason !== 'TAX' && (
                        <Btn color={C.blue} disabled={off} onClick={() => decide(r, 'NEW')}>
                          CREATE A NEW ORGANIZATION
                        </Btn>
                      )}
                      <Btn
                        variant="ghost"
                        color={C.blue}
                        disabled={off}
                        onClick={() => setAsk({ id: r.id, action: 'INFO', reason: '' })}
                      >
                        ASK FOR INFORMATION
                      </Btn>
                    </>
                  )}
                  <Btn
                    variant="ghost"
                    color={C.red}
                    disabled={off}
                    onClick={() => setAsk({ id: r.id, action: 'REJECT', reason: '' })}
                  >
                    REJECT
                  </Btn>
                </div>
              </div>
              {ask?.id === r.id && (
                <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                  <Input
                    autoFocus
                    maxLength={1000}
                    value={ask.reason}
                    onChange={e => setAsk({ ...ask, reason: e.target.value })}
                    placeholder={
                      ask.action === 'INFO'
                        ? 'What do you need to know? The person will see it'
                        : 'Why? The person will see it'
                    }
                    style={{ flex: '1 1 260px', width: 'auto' }}
                  />
                  <Btn
                    color={ask.action === 'INFO' ? C.blue : C.red}
                    disabled={off || !ask.reason.trim()}
                    onClick={() => decide(r, ask.action, ask.reason)}
                  >
                    {ask.action === 'INFO' ? 'SEND' : 'REJECT'}
                  </Btn>
                  <Btn variant="ghost" color={C.sec} onClick={() => setAsk(null)}>
                    CANCEL
                  </Btn>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </Panel>
  )
}
