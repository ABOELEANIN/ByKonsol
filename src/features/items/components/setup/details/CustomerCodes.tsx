'use client'
import { Btn, C, exo, Input, Td, Th } from '@/shared/ui/kit'
import { lab, Search, Section, type Any } from '../shared'
import type { DetailsM } from '../useDetailsTab'

/** What customers call this good or service. */
export function CustomerCodes({ m }: { m: DetailsM }) {
  const { supabase, tenant, cust, setCust, w } = m
  const change = (k: number, to: Partial<Any>) =>
    setCust(rows => rows.map((row, j) => (j === k ? { ...row, ...to } : row)))
  return (
    <Section
      title="CUSTOMER GOODS/SERVICE CODES"
      sub="GOODS_SERVICES.GOODS_SERVICES_CUSTOMER"
      right={
        w && (
          <Btn
            small
            onClick={() => setCust(c => [...c, { partner_uid: '', name: '', code: '', description: '' } as Any])}
          >
            + ADD
          </Btn>
        )
      }
    >
      {cust.length === 0 ? (
        <div style={lab}>NONE</div>
      ) : (
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <Th>CUSTOMER</Th>
              <Th>THEIR GOODS/SERVICE CODE</Th>
              <Th>THEIR DESCRIPTION</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {cust.map((c, k) => (
              <tr key={k}>
                <Td style={{ width: 320 }}>
                  <Search
                    rpc="fn_itemx_partner_search"
                    supabase={supabase}
                    tenant={tenant}
                    value={c.name || c.partner_uid}
                    disabled={!w}
                    onPick={h => change(k, { partner_uid: h.uid, name: h.name })}
                    placeholder="Search customer…"
                    keyOf={h => h.uid}
                    render={h => (
                      <>
                        <span style={{ fontFamily: exo, color: C.text, fontSize: 12, flex: 1 }}>{h.name}</span>
                        <span style={lab}>{h.uid}</span>
                      </>
                    )}
                  />
                </Td>
                <Td>
                  <Input value={c.code} disabled={!w} onChange={e => change(k, { code: e.target.value })} />
                </Td>
                <Td>
                  <Input
                    value={c.description}
                    disabled={!w}
                    onChange={e => change(k, { description: e.target.value })}
                  />
                </Td>
                <Td>
                  {w && (
                    <Btn
                      small
                      variant="ghost"
                      color="#FB7185"
                      onClick={() => setCust(xs => xs.filter((_, j) => j !== k))}
                    >
                      REMOVE
                    </Btn>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  )
}
