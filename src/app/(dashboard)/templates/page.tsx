import { createClient } from '@/infra/supabase/server'
import Link from '@/shared/lib/nav'
import { getMe } from '@/infra/session/me'
import { redirect } from '@/infra/http/open'
import type { Db } from '@/infra/supabase/types'
import { NewTemplate } from '@/features/flows/list'
import { MODULE_COLORS } from '@/shared/lib/modules'
import { companyRows } from '@/infra/session/companies'
import { needed } from '@/shared/lib/answers'
import { moduleList, templateList } from '@/features/flows/pages'

type Template = NonNullable<Awaited<ReturnType<typeof templateList>>['data']>[number]

const NoTemplates = () => (
  <div
    style={{
      background: 'var(--byk-surface)',
      border: '1px solid var(--byk-border)',
      borderRadius: 10,
      padding: '48px 24px',
      textAlign: 'center',
    }}
  >
    <div
      style={{
        fontFamily: "'Poppins',sans-serif",
        fontSize: 13,
        color: 'var(--byk-dim)',
        letterSpacing: '0.03em',
        marginBottom: 8,
      }}
    >
      NO TEMPLATES FOUND
    </div>
    <div style={{ fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-muted)' }}>
      USE + NEW TEMPLATE TO START A PROCESS MAP
    </div>
  </div>
)

/** Whether the drawing of the process runs: never published, changed since, or live */
function flowState({ flow_version: v, flow_dirty }: Template) {
  if (!v) return { color: 'var(--byk-dim)', text: 'WORKFLOW NOT PUBLISHED' }
  if (flow_dirty) return { color: '#F97316', text: `WORKFLOW v${v} · UNPUBLISHED CHANGES` }
  return { color: '#22C55E', text: `WORKFLOW v${v} · LIVE` }
}

function CardHead({ t, accent }: { t: Template; accent: string }) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: 10,
      }}
    >
      <span
        style={{
          background: accent,
          color: 'var(--byk-bg)',
          borderRadius: 3,
          padding: '2px 8px',
          fontFamily: "'Poppins',sans-serif",
          fontWeight: 900,
          fontSize: 12,
          letterSpacing: '0.03em',
        }}
      >
        {t.modules?.code || 'N/A'}
      </span>
      {t.is_default && (
        <span
          style={{
            background: 'var(--byk-muted)',
            color: '#4754E8',
            borderRadius: 3,
            padding: '2px 7px',
            fontFamily: "'Poppins',sans-serif",
            fontSize: 11,
            letterSpacing: '0.03em',
          }}
        >
          DEFAULT
        </span>
      )}
    </div>
  )
}

function TemplateCard({ t }: { t: Template }) {
  const accent = MODULE_COLORS[t.modules?.code || ''] || '#129AF1'
  const phases = Array.isArray(t.phases) ? t.phases : []
  const phaseCount = phases.length
  const stepCount = phases.reduce((sum, p) => sum + (Array.isArray(p.steps) ? p.steps.length : 0), 0)
  const flow = flowState(t)
  return (
    <Link href={`/templates/${t.id}`} style={{ textDecoration: 'none' }}>
      <div
        style={{
          background: 'var(--byk-surface)',
          border: '1px solid var(--byk-border)',
          borderRadius: 10,
          padding: '20px',
          cursor: 'pointer',
          borderInlineStart: `3px solid ${accent}`,
        }}
      >
        <CardHead t={t} accent={accent} />
        <div
          style={{
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 700,
            fontSize: 14,
            color: 'var(--byk-text)',
            marginBottom: 4,
          }}
        >
          {t.name}
        </div>
        {!t.is_default && t.tenants?.name && (
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontSize: 12,
              color: 'var(--byk-dim)',
              letterSpacing: '0.03em',
              marginBottom: 6,
            }}
          >
            {String(t.tenants.name).toUpperCase()}
          </div>
        )}
        <div
          style={{
            fontFamily: "'Poppins',sans-serif",
            fontSize: 11,
            letterSpacing: '0.03em',
            marginBottom: 6,
            color: flow.color,
          }}
        >
          {flow.text}
        </div>
        {t.description && (
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontSize: 13,
              color: 'var(--byk-sub)',
              marginBottom: 10,
            }}
          >
            {t.description}
          </div>
        )}
        <div
          style={{
            display: 'flex',
            gap: 16,
            fontFamily: "'Poppins',sans-serif",
            fontSize: 12,
            color: 'var(--byk-dim)',
            letterSpacing: '0.03em',
          }}
        >
          <span>{phaseCount} PHASES</span>
          <span>{stepCount} STEPS</span>
        </div>
      </div>
    </Link>
  )
}

/** The processes, the standard ones first, then by organization and name, with what a new one can belong to */
async function readTemplates(supabase: Db) {
  const [list, organizations, moduleRows] = await Promise.all([
    templateList(supabase),
    companyRows(supabase)
      .select('id, name, company_type, is_platform')
      .neq('account_type', 'none')
      .order('is_platform', { ascending: false })
      .order('name'),
    moduleList(supabase),
  ])
  // a new template needs its organization and module: a list that was not read must not look empty
  const templates = needed(list) || []
  const companies = needed(organizations) || []
  const modules = needed(moduleRows) || []

  // Company name of each template (companies live in core.organizations)
  const coName = new Map(companies.map(c => [c.id, c.name]))
  for (const t of templates) {
    const name = coName.get(t.tenant_id ?? '')
    t.tenants = name === undefined ? null : { name: name ?? '' }
  }

  const all = templates.sort(
    (a, b) =>
      Number(b.is_default) - Number(a.is_default) ||
      (a.tenants?.name || '').localeCompare(b.tenants?.name || '') ||
      a.name.localeCompare(b.name),
  )
  return { all, companies, modules }
}

export default async function TemplatesPage() {
  const supabase = await createClient()
  const me = await getMe()
  if (!me?.canBuildProcesses) redirect('/home')
  const { all, companies, modules } = await readTemplates(supabase)

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
        <div>
          <h1
            style={{
              margin: '0 0 4px',
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 700,
              fontSize: 20,
              color: 'var(--byk-text)',
              letterSpacing: '0.01em',
            }}
          >
            PROCESS TEMPLATES
          </h1>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontSize: 12,
              color: 'var(--byk-dim)',
              letterSpacing: '0.03em',
            }}
          >
            {all.length} TEMPLATES
          </div>
        </div>
        <NewTemplate
          myCompany={me.tenant_id}
          isPlatformAdmin={me.isPlatformAdmin}
          companies={companies.map(c => ({
            id: c.id ?? '',
            name: c.name ?? '',
            company_type: c.company_type,
            is_platform: !!c.is_platform,
          }))}
          modules={modules}
          templates={all.map(t => ({
            id: t.id,
            name: t.name,
            tenant_id: t.tenant_id,
            is_default: t.is_default,
            module_code: t.modules?.code || '',
            company: t.tenants?.name || '',
          }))}
        />
      </div>

      {all.length === 0 ? (
        <NoTemplates />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 14 }}>
          {all.map(t => (
            <TemplateCard key={t.id} t={t} />
          ))}
        </div>
      )}
    </div>
  )
}
