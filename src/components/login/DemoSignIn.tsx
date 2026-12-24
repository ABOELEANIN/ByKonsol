'use client'
// TRY A DEMO: the visitor chooses a demo organization and comes in as its Logistics Manager.
import { useState } from 'react'
import { rowsOf } from '@/shared/lib/answers'
import { FONT, wideButton } from './loginStyles'

type Demo = { id: string; name: string }
type Answer = { ok?: boolean; error?: string; demos?: unknown }
const AGAIN = 'The demo could not be opened. Please try again.'

async function ask(organization?: string): Promise<Answer> {
  try {
    const res = await fetch(
      '/api/demo',
      organization
        ? {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ organization }),
          }
        : undefined,
    )
    return (await res.json()) as Answer
  } catch {
    return {}
  }
}

function useDemo(open: (page: string) => void = page => window.location.assign(page)) {
  const [demos, setDemos] = useState<Demo[] | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  async function show() {
    setBusy('list')
    setError('')
    const answer = await ask()
    setBusy('')
    if (answer.ok) setDemos(rowsOf<Demo>(answer.demos))
    else setError(answer.error || AGAIN)
  }
  async function enter(id: string) {
    setBusy(id)
    setError('')
    const answer = await ask(id)
    // a full load: the sign-in came from the server, and nothing of an earlier person stays on the screen
    if (answer.ok) return open('/start')
    setBusy('')
    setError(answer.error || AGAIN)
  }
  return { demos, busy, error, show, enter, close: () => setDemos(null) }
}

const quiet = { fontSize: 13, color: 'var(--byk-dim)' }

export function DemoSignIn() {
  const { demos, busy, error, show, enter, close } = useDemo()
  return (
    <section style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <button
        type="button"
        aria-expanded={!!demos}
        disabled={!!busy}
        onClick={demos ? close : show}
        style={{
          ...wideButton,
          background: 'transparent',
          color: 'var(--byk-text)',
          border: '1px solid #38BDF8',
          cursor: busy ? 'wait' : 'pointer',
        }}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#38BDF8"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M10 8.5v7l5.5-3.5z" />
        </svg>
        {busy === 'list' ? 'Opening the demo…' : 'Try a demo'}
      </button>
      {demos && (
        <div style={{ ...quiet, fontFamily: FONT }}>
          {demos.length
            ? 'Choose a demo organization. You come in as its Logistics Manager and can look at everything and edit.'
            : 'No demo is open now.'}
        </div>
      )}
      {demos?.map(d => (
        <button
          key={d.id}
          type="button"
          disabled={!!busy}
          onClick={() => enter(d.id)}
          style={{
            ...wideButton,
            justifyContent: 'flex-start',
            textAlign: 'start',
            padding: '8px 14px',
            fontSize: 13,
            background: 'var(--byk-bg)',
            color: 'var(--byk-text)',
            border: '1px solid var(--byk-border)',
            cursor: busy ? 'wait' : 'pointer',
            opacity: busy && busy !== d.id ? 0.5 : 1,
          }}
        >
          {d.name}
        </button>
      ))}
      {error && (
        <div role="alert" style={{ ...quiet, color: '#F87171' }}>
          {error}
        </div>
      )}
    </section>
  )
}
