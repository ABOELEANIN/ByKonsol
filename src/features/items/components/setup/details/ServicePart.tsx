'use client'
import { Field, Input, Select } from '@/shared/ui/kit'
import {
  asRow,
  BILLING,
  BILLING_LABEL,
  Check,
  DUR_UNITS,
  grid,
  lab,
  opt,
  PERIODS,
  s,
  Section,
  type Any,
} from '../shared'
import type { DetailsM } from '../useDetailsTab'

/** How a service is billed, and its accounts. */
export function ServicePart({ m }: { m: DetailsM }) {
  const { sv, setSv, w, svcOpts } = m
  const up = (change: Partial<Any>) => setSv(x => asRow({ ...x, ...change }))
  return (
    <Section
      title="SERVICE"
      sub="GOODS_SERVICES.GOODS_SERVICES_SERVICE"
      right={
        <Check
          label="USE"
          checked={!!sv}
          disabled={!w}
          onChange={v => setSv(v ? ({ billing_basis: 'FIXED', is_subscription: false } as Any) : null)}
        />
      }
    >
      {!sv ? (
        <div style={lab}>NOT USED FOR THIS GOODS/SERVICE</div>
      ) : (
        <div style={grid(4)}>
          <Field label="SERVICE CODE (MASTER DATA)">
            <Select
              value={sv.svc_row_key ? `${s(sv.svc_tenant_id)}|${s(sv.svc_row_key)}` : ''}
              disabled={!w}
              onChange={(v: string) => {
                const [t, r] = v ? v.split('|') : ['', '']
                up({ svc_tenant_id: t, svc_row_key: r })
              }}
              options={svcOpts}
            />
          </Field>
          <Field label="BILLING BASIS">
            <Select
              value={s(sv.billing_basis) || 'FIXED'}
              disabled={!w}
              onChange={(v: string) => up({ billing_basis: v })}
              options={opt(BILLING, BILLING_LABEL)}
            />
          </Field>
          <Field label="DEFAULT DURATION">
            <Input
              type="number"
              value={s(sv.default_duration)}
              disabled={!w}
              onChange={e =>
                setSv(
                  x =>
                    ({
                      ...x,
                      default_duration: e.target.value,
                      duration_unit: e.target.value ? x?.duration_unit || 'HOUR' : '',
                    }) as Any,
                )
              }
            />
          </Field>
          <Field label="DURATION UNIT">
            <Select
              value={s(sv.duration_unit)}
              disabled={!w || !sv.default_duration}
              onChange={(v: string) => up({ duration_unit: v })}
              options={[{ value: '', label: '—' }, ...opt(DUR_UNITS)]}
            />
          </Field>
          <Field label="BILLING PERIOD">
            <Select
              value={s(sv.billing_period)}
              disabled={!w || !sv.is_subscription}
              onChange={(v: string) => up({ billing_period: v })}
              options={[{ value: '', label: '—' }, ...opt(PERIODS)]}
            />
          </Field>
          <Field label="REVENUE ACCOUNT">
            <Input
              value={s(sv.revenue_account)}
              disabled={!w}
              onChange={e => up({ revenue_account: e.target.value })}
            />
          </Field>
          <Field label="EXPENSE ACCOUNT">
            <Input
              value={s(sv.expense_account)}
              disabled={!w}
              onChange={e => up({ expense_account: e.target.value })}
            />
          </Field>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <Check
              label="SUBSCRIPTION (BILLED EVERY PERIOD)"
              checked={!!sv.is_subscription}
              disabled={!w}
              onChange={v =>
                setSv(x => ({ ...x, is_subscription: v, billing_period: v ? x?.billing_period || 'MONTH' : '' }) as Any)
              }
            />
          </div>
        </div>
      )}
    </Section>
  )
}
