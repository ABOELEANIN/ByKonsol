import { createClient } from '@/infra/supabase/server'
import Link from 'next/link'
import { getMe } from '@/infra/session/me'
import { redirect } from 'next/navigation'
import { NewTemplate } from '@/features/flows/list'
import { MODULE_COLORS } from '@/shared/lib/modules'
import { companyRows } from '@/infra/session/companies'
import { needed } from '@/shared/lib/answers'
import { moduleList, templateList } from '@/features/flows/pages'

export default async function TemplatesPage() {
  const supabase = await createClient()
  const me = await getMe()
  if (!me?.canBuildProcesses) redirect('/home')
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
  const templates = needed(list)
  const companies = needed(organizations)
  const modules = needed(moduleRows)

  // Company name of each template (companies live in core.organizations)
  const coName = new Map((companies || []).map(c => [c.id, c.name]))
  for (const t of templates || [])
    t.tenants = t.tenant_id && coName.has(t.tenant_id) ? { name: coName.get(t.tenant_id) ?? '' } : null

  // Standard templates first, then by company and name
  const all = (templates || []).sort(
    (a, b) =>
      Number(b.is_default) - Number(a.is_default) ||
      (a.tenants?.name || '').localeCompare(b.tenants?.name || '') ||
      a.name.localeCompare(b.name),
  )
  const canCreate = me.canBuildProcesses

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
        {canCreate && me && (
          <NewTemplate
            myCompany={me.tenant_id}
            isPlatformAdmin={me.isPlatformAdmin}
            companies={(companies || []).map(c => ({
              id: c.id ?? '',
              name: c.name ?? '',
              company_type: c.company_type,
              is_platform: !!c.is_platform,
            }))}
            modules={modules || []}
            templates={all.map(t => ({
              id: t.id,
              name: t.name,
              tenant_id: t.tenant_id,
              is_default: t.is_default,
              module_code: t.modules?.code || '',
              company: t.tenants?.name || '',
            }))}
          />
        )}
      </div>

      {all.length === 0 ? (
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
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 14 }}>
          {all.map(t => {
            const moduleCode = t.modules?.code || 'N/A'
            const accent = MODULE_COLORS[moduleCode] || '#38BDF8'
            const phaseCount = Array.isArray(t.phases) ? t.phases.length : 0
            const stepCount = Array.isArray(t.phases)
              ? t.phases.reduce((sum: number, p) => sum + (Array.isArray(p.steps) ? p.steps.length : 0), 0)
              : 0
            return (
              <Link key={t.id} href={`/templates/${t.id}`} style={{ textDecoration: 'none' }}>
                <div
                  style={{
                    background: 'var(--byk-surface)',
                    border: '1px solid var(--byk-border)',
                    borderRadius: 10,
                    padding: '20px',
                    cursor: 'pointer',
                    borderLeft: `3px solid ${accent}`,
                  }}
                >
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
                      {moduleCode}
                    </span>
                    {t.is_default && (
                      <span
                        style={{
                          background: 'var(--byk-muted)',
                          color: '#6366F1',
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
                      color: !t.flow_version ? 'var(--byk-dim)' : t.flow_dirty ? '#F97316' : '#22C55E',
                    }}
                  >
                    {!t.flow_version
                      ? 'WORKFLOW NOT PUBLISHED'
                      : t.flow_dirty
                        ? `WORKFLOW v${t.flow_version} · UNPUBLISHED CHANGES`
                        : `WORKFLOW v${t.flow_version} · LIVE`}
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
          })}
        </div>
      )}
    </div>
  )
}
