'use client'
import type { CustodyM } from '../../../hooks/useCustody'
import { Badge, C, Empty, Td, Th, exo } from '@/shared/ui/kit'
import {
  type Row,
  REGIMES,
  SUBJECTS,
  SUBJECT_LABEL,
  TREATMENTS,
  TR_COLOR,
  TR_LABEL,
  ruleTr,
} from '../../../lib/custody'
import { note } from '../custody-tables'

/** LOSS RULES: how each scheme treats each kind of loss. */
export function LossRulesTab({ m }: { m: CustodyM }) {
  const { schemes, canEdit, busy, call, rule } = m
  return (
    <div style={{ padding: 12 }}>
      {note(
        'How each scheme treats each kind of loss and each scrap, by-product or co-product line when an export is written off. Check them against your customs approval.',
      )}
      {schemes.length === 0 ? (
        <Empty>NO SCHEMES FOR THIS COUNTRY</Empty>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <Th>LOSS OR LINE</Th>
                {schemes.map((s: Row) => (
                  <Th key={s.scheme_code}>
                    {s.scheme_code} · {(REGIMES.find(r => r.value === s.kind) || { label: s.kind }).label}
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SUBJECTS.map(subj => (
                <tr key={subj}>
                  <Td>{SUBJECT_LABEL[subj]}</Td>
                  {schemes.map((s: Row) => {
                    const r = rule(s.scheme_code ?? '', subj)
                    return (
                      <Td key={s.scheme_code}>
                        {canEdit ? (
                          <select
                            value={ruleTr(r)}
                            disabled={busy}
                            onChange={e =>
                              call(
                                'fn_cmp_loss_rule_save',
                                {
                                  p_scheme: s.scheme_code,
                                  p_subject: subj,
                                  p_treatment: e.target.value,
                                  p_confirmed_ref: r?.confirmed_ref || null,
                                  p_note: r?.note || null,
                                },
                                'Saved',
                              )
                            }
                            style={{
                              background: C.bg,
                              color: TR_COLOR[ruleTr(r) || 'UNSET'],
                              border: `1px solid ${C.border}`,
                              borderRadius: 6,
                              padding: '5px 6px',
                              fontFamily: exo,
                              fontSize: 12,
                            }}
                          >
                            {!r && <option value="">NOT SET</option>}
                            {TREATMENTS.map(t => (
                              <option key={t.value} value={t.value}>
                                {t.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <Badge color={TR_COLOR[ruleTr(r) || 'UNSET']}>{TR_LABEL[ruleTr(r) || 'UNSET']}</Badge>
                        )}
                      </Td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {note(
        'WRITE OFF: counted as used for the export. DUTY PAYABLE: duty is due on it. DEDUCT: reduces the write-off or the refund. IGNORE: not counted.',
      )}
    </div>
  )
}
