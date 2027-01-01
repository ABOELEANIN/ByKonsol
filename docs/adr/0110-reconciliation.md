# 0110. One reconciliation page that counts nothing itself

- Status: Accepted
- Date: 2027-01-01
- Changes: [0109](0109-compliance-and-disputes.md)

## Context

Eleven reconciliations with customs, the industrial authority, the bank and the books stand on nine pages. Each works, each has its own words for how far it is, and nobody could see them beside each other. A guarantee had no place for what the bank says.

## Decision

- `cst.fn_reconciliation_rows` reads every open line from the page that does the work: temporary admission, drawback, temporary release, free zones, economic zones, bonded warehouses, transit, qualified zones, guarantees, the books and production orders. It stores nothing. A reconciliation is shown only while its module is on.
- Fifteen statuses are worked out from what is stored. The step of a person and the answer of customs stay two facts in their tables, and the status is only what the page shows.
- Nothing is counted twice. Suspended duty stands on the import line until customs accepts the settlement; only then the settlement has an open amount. A period and a stock count say how many lines differ and have no quantity of their own. A machine is a line of its own and its import line is left out.
- Temporary admission follows [0101](0101-temporary-admission-until-customs-releases-it.md): the open quantity goes down only when customs releases it. An export declaration is settled only as a whole, so a line that is partially allocated or partially approved stands for whole export declarations.
- Quantities of different units and amounts of different currencies are shown apart and never added.
- `cst.guarantee_statement` keeps what the bank or the insurer says is used on a day, with its paper. The page puts beside it what the app had on that day. Two papers that disagree open the guarantee again; a statement older than the newest movement asks for a new paper.

## Consequences

A new reconciliation becomes one more part of `cst.fn_reconciliation_rows`. The status "Additional information requested" comes only from claims today, because the other pages do not record such a question.
