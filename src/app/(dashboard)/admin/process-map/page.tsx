import { plural } from '@/shared/lib/format'
import { Crumbs, PageName } from '@/shared/ui/PageParts'
import { createClient } from '@/infra/supabase/server'
import Link from '@/shared/lib/nav'
import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { MODULE_COLORS } from '@/shared/lib/modules'
import { processMapTemplates } from '@/features/flows/pages'
import { needed } from '@/shared/lib/answers'

type Template = NonNullable<Awaited<ReturnType<typeof processMapTemplates>>['data']>[number]
function TemplateRow({ t }: { t: Template }) {
  const moduleCode = t.modules?.code || 'N/A'
  const accent = MODULE_COLORS[moduleCode] || '#129AF1'
  const phaseCount = Array.isArray(t.phases) ? t.phases.length : 0
  const stepCount = Array.isArray(t.phases)
    ? t.phases.reduce((s: number, p) => s + (Array.isArray(p.steps) ? p.steps.length : 0), 0)
    : 0
  return (
    <div
      style={{
        background: 'var(--byk-surface)',
        border: '1px solid var(--byk-border)',
        borderRadius: 10,
        padding: '16px 20px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <span
          style={{
            background: accent,
            color: 'var(--byk-bg)',
            borderRadius: 3,
            padding: '2px 8px',
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 900,
            fontSize: 12,
          }}
        >
          {moduleCode}
        </span>
        <div>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 700,
              fontSize: 14,
              color: 'var(--byk-text)',
            }}
          >
            {t.name}
          </div>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontSize: 12,
              color: 'var(--byk-dim)',
              letterSpacing: '0.03em',
              marginTop: 3,
            }}
          >
            {phaseCount} PHASES · {stepCount} STEPS
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {t.is_default && (
          <span
            style={{
              background: 'var(--byk-muted)',
              color: '#4754E8',
              borderRadius: 3,
              padding: '2px 7px',
              fontFamily: "'Poppins',sans-serif",
              fontSize: 11,
            }}
          >
            DEFAULT
          </span>
        )}
        <Link
          href={`/templates/${t.id}`}
          style={{
            color: accent,
            fontFamily: "'Poppins',sans-serif",
            fontSize: 12,
            letterSpacing: '0.03em',
            textDecoration: 'none',
          }}
        >
          VIEW →
        </Link>
      </div>
    </div>
  )
}

function ModuleCount({ mod, count }: { mod: string; count: number }) {
  const accent = MODULE_COLORS[mod]
  return (
    <div
      style={{
        background: 'var(--byk-surface)',
        border: `1px solid ${accent}`,
        borderRadius: 10,
        padding: '16px',
        textAlign: 'center',
      }}
    >
      <div
        style={{
          fontFamily: "'Poppins',sans-serif",
          fontWeight: 900,
          fontSize: 18,
          color: accent,
          marginBottom: 4,
        }}
      >
        {mod}
      </div>
      <div
        style={{
          fontFamily: "'Poppins',sans-serif",
          fontSize: 12,
          color: 'var(--byk-dim)',
          letterSpacing: '0.03em',
        }}
      >
        {plural(count, 'TEMPLATE')}
      </div>
    </div>
  )
}

export default async function ProcessMapPage() {
  const me = await getMe()
  if (!me?.canBuildProcesses) redirect('/home')
  const supabase = await createClient()
  const templates = needed(await processMapTemplates(supabase))

  const all = templates || []

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <Crumbs above={[['/admin', 'ADMIN']]} here="PROCESS MAP" color="#4754E8" />

      <div style={{ marginBottom: 24 }}>
        <PageName sub="WORKFLOW CONFIGURATION BY MODULE">PROCESS MAP</PageName>
      </div>

      {/* Module tabs */}
      <div
        className="byk-kpi"
        style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 10, marginBottom: 24 }}
      >
        {['FOU', 'FIN', 'LOU', 'LIN'].map(mod => (
          <ModuleCount key={mod} mod={mod} count={all.filter(t => t.modules?.code === mod).length} />
        ))}
      </div>

      {/* Template list */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {all.map(t => (
          <TemplateRow key={t.id} t={t} />
        ))}
      </div>
    </div>
  )
}
