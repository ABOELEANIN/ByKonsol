# 0109. Compliance register, disputes with customs, findings and corrective actions

- Status: Accepted
- Date: 2027-01-01
- Changes: [0111](0111-customs-finance.md)

## Context

Licences, guarantees, obligations, claims, HS codes, proofs of origin and stock counts each had their page and their reminder. Nobody could see in one place what is open with customs. A dispute was one line on a shipment without its positions, its steps or its last day to appeal. Findings, violations and corrective actions had no place at all.

## Decision

- `cst.fn_register` reads sixteen kinds of points from where they are kept. It stores nothing and counts nothing a second time: each point opens the page that settles it, and it leaves the register when it is settled there. Licences, permits, guarantees, obligations and last days come in 90 days before their last day.
- `cst.dispute` stays the one table of disputes with customs. It gets a number for each organization, the declaration and its line, both positions, the legal basis, the last day to appeal, a responsible person and the final amount. How far an open case is (`stage`) and how it ended (`status`) are two facts. `cst.dispute_step` keeps every step and is only added to.
- A case that is opened from another HS code of customs begins with both codes and the difference in duty. Another HS code opens no case by itself: a person decides.
- Disputes with the Industrial Control Authority stay in `cst.norm_dispute` and appear in the same list.
- `cst.finding` keeps findings, violations with their penalty, and corrective actions. Each has a responsible person and a last day, and a finding closes only after its actions are done. A line is removed with a reason and stays in the history.
- The last day of a dispute, a finding and an action goes into `cst.fn_last_days`, so the reminders, the open steps and the control tower know them without a change.

## Consequences

A new kind of duty towards customs is added to `cst.fn_last_days` or to `cst.fn_register`, not to a list of its own. An import without an approved decision about its HS code stands in the register for one year after its declaration. The register names goods in the warehouse before their release only when they are not under custody.
