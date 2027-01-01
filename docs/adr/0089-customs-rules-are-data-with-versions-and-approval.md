# 0089. Customs rules are data: with a source, versions and an approval, and they never guess

- Status: Accepted
- Date: 2027-01-01

## Context

Which goods, purposes, regimes and routes customs law allows changes with every decree, and differs by HS code, origin and kind of organization. The owner asked not to embed these requirements in the application code. Nobody has confirmed the
texts of the local laws in the app yet, so an answer that sounds certain would mislead.

## Decision

- `cst.customs_rule` is a rule for one organization, or for all when it has no organization. Its content stands in `cst.customs_rule_version`: whom it is for, goods, origins, purposes, routes, regimes, the first and last day, the answer, papers,
  authority, guarantee, period and its legal source in `cst.reg_source`.
- One of eight answers: eligible, eligible with conditions, additional documents, approval required, restricted, prohibited, manual legal review, insufficient information. The strictest one that applies wins. A missing fact gives insufficient
  information, and no counting rule gives manual legal review. A draft or a rule on an unconfirmed source is shown with the reason why it does not count.
- The Customs Manager, the Logistics Director or the Logistics Manager approves, and never the person who wrote the rule. The Super Admin may approve an own rule. A rule for all counts for one organization when that organization approves it, and
  for all when the Super Admin does.
- An approved version is never changed. A change is a new version, and the old one counts until the new one is approved.
- When the legal source changes, its rules are marked for another reading. The app changes no rule by itself.
- The answer for a customs file is kept in `cst.customs_rule_answer` with its day, facts and rule versions: when a person asks for it, and when the file is made ready for customs. A prohibited file is not made ready.

## Consequences

The fixed checks of today, such as the ACID, stay until an approved rule replaces them. The eight first rules are drafts, so most files answer manual legal review at the start. The module matrix, the taxes and the HS profile of the goods will
ask the same engine instead of having rules of their own.
