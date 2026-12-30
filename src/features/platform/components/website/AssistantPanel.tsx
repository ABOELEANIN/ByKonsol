'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { unread, whyNot } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { CONTACT } from '@/infra/http/site'
import { momentText } from '@/shared/lib/when'
import { assistantLog, assistantSettings, markAssistantReviewed, saveAssistantSettings } from '../../data/site'

/** Website editor → Assistant: the Portal Super Admin's settings for the website assistant and what visitors asked */
type Cfg = { enabled: boolean; title: string; greeting: string; alert_email: string; knowledge: string }
type Log = {
  id: string
  created_at: string
  question: string
  reply: string | null
  verdict: string
  reason: string | null
  alert_status: string | null
  alert_error: string | null
  reviewed: boolean
  visitor_hash: string
}
const DEF: Cfg = {
  enabled: true,
  title: 'Ask about MyLogistics',
  greeting: 'Hi! I can explain how MyLogistics works and how it helps logistics teams. What would you like to know?',
  alert_email: CONTACT,
  knowledge: '',
}
const VERDICT: Record<string, string> = {
  answer: 'Answered',
  off_topic: 'Declined: not about MyLogistics',
  suspicious: 'Flagged as suspicious',
  error: 'Error',
}

/** Whether the e-mail about a flagged question went out. */
function mailState(l: Pick<Log, 'alert_status' | 'alert_error'>) {
  if (l.alert_status === 'sent') return 'Emailed'
  return l.alert_error ? `Email not sent: ${l.alert_error}` : 'Email waiting for a connected mailbox'
}

export default function AssistantPanel({ flash }: { flash: (t: string, ok?: boolean) => void }) {
  const supabase = useMemo(() => createClient(), [])
  const [cfg, setCfg] = useState<Cfg>(DEF)
  const [saved, setSaved] = useState<Cfg>(DEF)
  const [logs, setLogs] = useState<Log[]>([])
  const [view, setView] = useState<'suspicious' | 'all'>('suspicious')
  const [busy, setBusy] = useState(false)
  /** The settings are on the screen: before that, saving would replace the kept ones with the standard ones */
  const [loaded, setLoaded] = useState(false)
  const [why, setWhy] = useState('')

  const load = useCallback(async () => {
    const [settings, log] = await Promise.all([assistantSettings(supabase), assistantLog(supabase)])
    setWhy(unread(settings, log))
    if (settings.error || log.error) return
    const c = { ...DEF, ...((settings.data?.content as Partial<Cfg> | null) || {}) }
    setCfg(c)
    setSaved(c)
    setLogs((log.data || []) as Log[])
    setLoaded(true)
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])

  const dirty = JSON.stringify(cfg) !== JSON.stringify(saved)
  async function save() {
    if (cfg.alert_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cfg.alert_email))
      return flash('Check the alert email address', false)
    setBusy(true)
    const { error } = await saveAssistantSettings(supabase, cfg)
    setBusy(false)
    if (error) return flash(error.message, false)
    setSaved(cfg)
    flash('Assistant settings saved. They apply to the website straight away.')
  }
  async function markReviewed(id: string) {
    const refused = whyNot(await markAssistantReviewed(supabase, id))
    if (refused) return flash(refused, false)
    setLogs(ls => ls.map(l => (l.id === id ? { ...l, reviewed: true } : l)))
  }

  const shown = logs.filter(l => view === 'all' || l.verdict === 'suspicious')
  const open = logs.filter(l => l.verdict === 'suspicious' && !l.reviewed).length
  const set = <K extends keyof Cfg>(k: K, v: Cfg[K]) => setCfg(c => ({ ...c, [k]: v }))

  return (
    <div className="we-panel we-assist" role="dialog" aria-label="Website assistant">
      <h3>Website assistant</h3>
      <NoAnswer why={why} again={load} />
      <p className="we-hint">
        A chat on the home page that answers only questions about using MyLogistics and its benefits. Anything else is
        declined. Questions that look like probing or abuse are declined and emailed to the address below.
      </p>
      <label className="we-check">
        <input type="checkbox" checked={cfg.enabled} onChange={e => set('enabled', e.target.checked)} /> Show the
        assistant on the website
      </label>
      <label className="we-field">
        Button and window title
        <input type="text" maxLength={40} value={cfg.title} onChange={e => set('title', e.target.value)} />
      </label>
      <label className="we-field">
        First message
        <input type="text" maxLength={240} value={cfg.greeting} onChange={e => set('greeting', e.target.value)} />
      </label>
      <label className="we-field">
        Email that receives flagged questions
        <input type="email" value={cfg.alert_email} onChange={e => set('alert_email', e.target.value)} />
      </label>
      <label className="we-field">
        Extra facts the assistant may use
        <textarea
          rows={6}
          value={cfg.knowledge}
          maxLength={20000}
          placeholder="Add product facts, answers to common questions or wording to use. The website text is already included."
          onChange={e => set('knowledge', e.target.value)}
        />
      </label>
      <div className="we-iconrow">
        <button type="button" className="we-primary" onClick={save} disabled={!loaded || !dirty || busy}>
          {busy ? 'Saving…' : 'Save assistant settings'}
        </button>
        {dirty && (
          <button type="button" className="we-quiet" onClick={() => setCfg(saved)}>
            Undo changes
          </button>
        )}
      </div>

      <h3>What visitors asked</h3>
      <div className="we-seg" role="group" aria-label="Which questions">
        <button type="button" aria-pressed={view === 'suspicious'} onClick={() => setView('suspicious')}>
          Flagged{open ? ` (${open} new)` : ''}
        </button>
        <button type="button" aria-pressed={view === 'all'} onClick={() => setView('all')}>
          All ({logs.length})
        </button>
      </div>
      <div className="we-logs">
        {loaded && shown.length === 0 && (
          <p className="we-hint">{view === 'suspicious' ? 'No flagged questions.' : 'No questions yet.'}</p>
        )}
        {shown.map(l => (
          <div key={l.id} className={`we-log ${l.verdict}${l.reviewed ? ' done' : ''}`}>
            <div className="we-log-meta">
              <span>{momentText(l.created_at, undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span>
              <span>{VERDICT[l.verdict] || l.verdict}</span>
              {l.verdict === 'suspicious' && <span>{mailState(l)}</span>}
            </div>
            <p className="we-log-q">{l.question}</p>
            {l.reason && <p className="we-log-r">Why: {l.reason}</p>}
            {view === 'all' && l.reply && <p className="we-log-a">{l.reply}</p>}
            {l.verdict === 'suspicious' && !l.reviewed && (
              <button type="button" className="we-quiet" onClick={() => markReviewed(l.id)}>
                Mark as reviewed
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
