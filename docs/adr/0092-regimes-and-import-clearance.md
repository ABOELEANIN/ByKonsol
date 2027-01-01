# 0092. Twelve customs regimes, and three questions on each import line

- Status: Accepted
- Date: 2027-01-01

## Context

The regimes stood in several lists with different names, QIZ stood among them although it is an agreement, and goods for a bonded warehouse or coming back after a repair had none. A declaration also mixed three things: what the goods are,
which way they go through customs, and what happens to the duty. Nobody could say which duty was suspended, exempted or refundable without opening the papers.

## Decision

- `cst.regime` holds the 12 regimes with their codes: FNL, TAD, DRW, TMP, FZN, EZN, BWH, TRN, EXF, EXT, REX, RIM. A declaration keeps the word it always had (`HOME_USE`, `TEMP_ADMISSION` ...). An ICD takes the regimes of an import, an ECD
  those of an export, transit fits both. QIZ stays a module and an agreement, never a regime.
- Each line of an ICD answers two questions: the import purpose (`cst.import_purpose`) and the customs treatment (`cst.customs_treatment`) with its proof, share, condition and last day. The third, the procedure
  (`cst.customs_procedure`), follows from the route of the customs file, otherwise from the regime.
- The app proposes the purpose from the kind of the item and the treatment from the procedure, the certificate of origin and the relief. A person confirms; who and when stand beside it. Only a confirmed exemption changes the estimate of
  the duty.
- `cst.drawback_entitlement` says that a person opened the right to drawback of a paid import line. The amounts are worked out each time from payments, exports and claims. Permanent import gives no entitlement.

## Consequences

Old declarations have no treatment and no purpose; the app says "Treatment not confirmed" and stops nothing. Goods in a bonded warehouse count as goods with unpaid duty. The stock of lots treats them as free until the warehouse of its own
comes. Other lists that name only some regimes take their words from `src/shared/lib/regimes.ts`.
