'use client'
import dynamic from 'next/dynamic'
import type { TplEditor } from '../hooks/useTemplateEditor'
import Link from 'next/link'

// opened by a click: loaded at that moment, so the page itself stays light
const FormBuilder = dynamic(() => import('./FormBuilder'))

function Flash({ msg }: { msg: TplEditor['msg'] }) {
  return (
    <>
      {msg && (
        <div
          role={msg.ok ? 'status' : 'alert'}
          style={{
            position: 'fixed',
            top: 20,
            right: 20,
            zIndex: 999,
            background: msg.ok ? '#16a34a' : '#dc2626',
            color: '#fff',
            borderRadius: 6,
            padding: '10px 18px',
            fontFamily: "'Poppins',sans-serif",
            fontSize: 13,
            letterSpacing: '0.03em',
          }}
        >
          {msg.text}
        </div>
      )}
    </>
  )
}

function EditHead({ m }: { m: TplEditor }) {
  const {
    template,
    saving,
    setEditingTemplate,
    tName,
    setTName,
    tDesc,
    setTDesc,
    saveTemplate,
    deleteTemplate,
    inputStyle,
    btnPrimary,
    btnGhost,
    btnDanger,
  } = m
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <input style={inputStyle} value={tName} onChange={e => setTName(e.target.value)} placeholder="Template name" />
      <input
        style={inputStyle}
        value={tDesc}
        onChange={e => setTDesc(e.target.value)}
        placeholder="Description (optional)"
      />
      <div style={{ display: 'flex', gap: 8 }}>
        <button style={btnPrimary} onClick={saveTemplate} disabled={saving || !tName.trim()}>
          SAVE
        </button>
        <button
          style={btnGhost}
          onClick={() => {
            setEditingTemplate(false)
            setTName(template.name)
            setTDesc(template.description || '')
          }}
        >
          CANCEL
        </button>
        {!template.is_default && (
          <button style={{ ...btnDanger, marginLeft: 'auto' }} onClick={deleteTemplate} disabled={saving}>
            DELETE TEMPLATE
          </button>
        )}
      </div>
    </div>
  )
}

function Head({ m }: { m: TplEditor }) {
  const { template, phases, accent, moduleCode, setEditingTemplate, btnGhost } = m
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <span
            style={{
              background: accent,
              color: 'var(--byk-bg)',
              borderRadius: 4,
              padding: '2px 8px',
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 900,
              fontSize: 12,
            }}
          >
            {moduleCode}
          </span>
          {template.is_default && (
            <span
              style={{
                background: 'var(--byk-muted)',
                color: '#6366F1',
                borderRadius: 3,
                padding: '2px 7px',
                fontFamily: "'Poppins',sans-serif",
                fontSize: 12,
                letterSpacing: '0.03em',
              }}
            >
              DEFAULT
            </span>
          )}
        </div>
        <h1
          style={{
            margin: '0 0 6px',
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 700,
            fontSize: 20,
            color: 'var(--byk-text)',
            letterSpacing: '0.01em',
          }}
        >
          {template.name}
        </h1>
        {template.description && (
          <p
            style={{
              margin: '0 0 8px',
              fontFamily: "'Poppins',sans-serif",
              fontSize: 14,
              color: 'var(--byk-sub)',
            }}
          >
            {template.description}
          </p>
        )}
        <div
          style={{
            fontFamily: "'Poppins',sans-serif",
            fontSize: 12,
            color: 'var(--byk-dim)',
            letterSpacing: '0.03em',
          }}
        >
          {phases.length} PHASES · {phases.reduce((s, p) => s + p.steps.length, 0)} STEPS
        </div>
      </div>
      <button style={btnGhost} onClick={() => setEditingTemplate(true)}>
        ✏ EDIT
      </button>
    </div>
  )
}

function Tabs({ m }: { m: TplEditor }) {
  const { accent, tab, setTab, btnGhost } = m
  return (
    <div role="tablist" style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
      {(
        [
          ['FLOW', 'WORKFLOW'],
          ['STEPS', 'PHASES & STEPS'],
        ] as const
      ).map(([k, l]) => (
        <button
          key={k}
          role="tab"
          aria-selected={tab === k}
          onClick={() => setTab(k)}
          style={{
            ...btnGhost,
            padding: '8px 16px',
            color: tab === k ? 'var(--byk-text)' : 'var(--byk-dim)',
            borderColor: tab === k ? accent : 'var(--byk-border)',
            background: tab === k ? `${accent}14` : 'transparent',
          }}
        >
          {l}
        </button>
      ))}
    </div>
  )
}

export default function TplTop({ m }: { m: TplEditor }) {
  const { template, accent, msg, editingTemplate, flash, loadCounts, formFor, setFormFor } = m
  return (
    <>
      <Flash {...{ msg }} />
      {/* Breadcrumb */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 20,
          fontFamily: "'Poppins',sans-serif",
          fontSize: 12,
          color: 'var(--byk-dim)',
          letterSpacing: '0.03em',
        }}
      >
        <Link href="/templates" style={{ color: 'var(--byk-dim)', textDecoration: 'none' }}>
          PROCESSES
        </Link>
        <span>/</span>
        <span style={{ color: accent }}>{template.name}</span>
      </div>

      {/* Template Header */}
      <div
        style={{
          background: 'var(--byk-surface)',
          border: '1px solid var(--byk-border)',
          borderRadius: 10,
          padding: '20px 24px',
          marginBottom: 20,
        }}
      >
        {editingTemplate ? <EditHead m={m} /> : <Head m={m} />}
      </div>

      {formFor && (
        <FormBuilder
          stepId={formFor.id}
          stepName={formFor.name}
          accent={accent}
          onClose={() => setFormFor(null)}
          onSaved={n => {
            flash(`Form saved · ${n} field${n !== 1 ? 's' : ''}`)
            setFormFor(null)
            loadCounts()
          }}
        />
      )}

      <Tabs m={m} />
    </>
  )
}
