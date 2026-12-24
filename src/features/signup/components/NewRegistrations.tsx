'use client'
// Platform > Organizations, Portal Super Admin only: people who registered a company, and what to do with them.
import { Fragment, useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Badge, Btn, C, Input, Panel, errMsg, exo } from '@/shared/ui/kit'
import { rowsOf } from '@/shared/lib/answers'
import { signupList, type Registration } from '../data/signup'
import { FUNCTIONS, MODULE_GROUPS } from '../lib/rules'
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

const line = { fontFamily: exo, fontSize: 13, lineHeight: 1.6, color: C.sec }

const TaxWarning = () => (
  <span style={{ color: C.amber, marginInlineStart: 8 }}>Does not look like a tax ID of this country</span>
)

/** What else a Logistics Director wants to manage. New ones are created when the role is given. */
function ExtraOrganizations({ orgs }: { orgs: Registration['extra_orgs'] }) {
  if (!orgs.length) return null
  return (
    <div style={{ ...line, margin: '4px 0' }}>
      <span>More organizations, created when you assign the Logistics Director</span>
      <ul style={{ margin: 0, paddingInlineStart: 18 }}>
        {orgs.map((o, i) => (
          <li key={i}>
            <span translate="no">
              {[o.organization_name, o.country_code, o.city, o.tax_id].filter(Boolean).join(' · ')}
            </span>
            {!o.tax_fits && <TaxWarning />}
            {o.exists && (
              <span style={{ color: C.amber, marginInlineStart: 8 }}>
                <span>Already in ByKonsol, will not be linked</span>
                <span translate="no">: {o.exists}</span>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function NewRegistrations({ onChanged }: { onChanged?: () => void }) {
  const [supabase] = useState(() => createClient())
  const [rows, setRows] = useState<Registration[]>([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<[string, boolean] | null>(null)
  const [unsent, setUnsent] = useState('')
  const [skipped, setSkipped] = useState<string[]>([])
  const [ask, setAsk] = useState<{ id: string; action: 'INFO' | 'REJECT'; reason: string } | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await signupList(supabase)
    if (error) setMsg([errMsg(error), false])
    else setRows(rowsOf<Registration>(data))
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])

  async function decide(r: Registration, action: Action, reason = '') {
    setBusy(true)
    setMsg(null)
    setUnsent('')
    setSkipped([])
    const a = await post('/api/admin/signups', { id: r.id, action, reason })
    setBusy(false)
    if (!a.ok) {
      setMsg([a.error || 'Something went wrong. Please try again', false])
      return
    }
    setMsg(a.warning ? [String(a.warning), false] : [DONE[action], true])
    if (a.mailed === false) setUnsent(r.email)
    setSkipped((a.skipped as string[]) || [])
    setAsk(now => (now?.id === r.id ? null : now)) // words typed for someone else stay
    load()
    onChanged?.()
  }

  if (!rows.length && !msg) return null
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
        {skipped.length > 0 && (
          <div style={{ ...line, color: C.amber }}>
            <span>
              These organizations are already in ByKonsol, so they were not given to the new Logistics Director
            </span>
            <span translate="no">: {skipped.join(', ')}</span>
          </div>
        )}
        {rows.map(r => {
          return (
            <div key={r.id} style={{ padding: '14px 0', borderTop: `1px solid ${C.border}` }}>
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                <div style={{ flex: '1 1 320px', minWidth: 0 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 4 }}>
                    <span translate="no" style={{ fontFamily: exo, fontSize: 15, fontWeight: 600, color: C.text }}>
                      {r.organization_name}
                      {r.organization_name_local ? ` (${r.organization_name_local})` : ''}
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
                    {!r.tax_fits && <TaxWarning />}
                  </div>
                  {r.requested_role && (
                    <div style={line}>
                      <span>Function asked for</span>
                      <span translate="no">: </span>
                      <span style={{ color: C.text }}>{FUNCTIONS.find(([c]) => c === r.requested_role)?.[1]}</span>
                    </div>
                  )}
                  <ExtraOrganizations orgs={r.extra_orgs} />
                  <div style={line} translate="no">
                    {[r.full_name, r.job_title, r.email, r.phone].filter(Boolean).join(' · ')}
                  </div>
                  {r.modules.length > 0 && (
                    <div style={line}>
                      {MODULE_GROUPS.flatMap(g => g.modules)
                        .filter(([c]) => r.modules.includes(c))
                        .map(([, n], i) => (
                          <Fragment key={n}>
                            {i > 0 && ' · '}
                            <span>{n}</span>
                          </Fragment>
                        ))}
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
                        <Btn color={C.green} disabled={busy} onClick={() => decide(r, 'LM')}>
                          ASSIGN AS LOGISTICS MANAGER
                        </Btn>
                      )}
                      <Btn color={C.blue} disabled={busy} onClick={() => decide(r, 'LD')}>
                        ASSIGN AS LOGISTICS DIRECTOR
                      </Btn>
                      <Btn variant="ghost" color={C.blue} disabled={busy} onClick={() => decide(r, 'USER')}>
                        KEEP AS INTERNAL USER
                      </Btn>
                    </>
                  ) : (
                    <>
                      {r.match && r.match.account !== 'platform' && (
                        <Btn color={C.green} disabled={busy} onClick={() => decide(r, 'MATCH')}>
                          JOIN THE EXISTING ORGANIZATION
                        </Btn>
                      )}
                      {r.hold_reason !== 'TAX' && (
                        <Btn color={C.blue} disabled={busy} onClick={() => decide(r, 'NEW')}>
                          CREATE A NEW ORGANIZATION
                        </Btn>
                      )}
                      <Btn
                        variant="ghost"
                        color={C.blue}
                        disabled={busy}
                        onClick={() => setAsk({ id: r.id, action: 'INFO', reason: '' })}
                      >
                        ASK FOR INFORMATION
                      </Btn>
                    </>
                  )}
                  <Btn
                    variant="ghost"
                    color={C.red}
                    disabled={busy}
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
                    disabled={busy || !ask.reason.trim()}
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
