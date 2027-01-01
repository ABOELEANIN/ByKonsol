# 0105. Trade agreements, questions about origin and a page for qualified zones

- Status: Accepted
- Date: 2027-01-02
- Changes: [0092](0092-regimes-and-import-clearance.md)

## Context

The rules of the agreements counted foreign content by value or weight. They did not see the tariff heading, the work that was done, the way the goods took or what is unusual about a certificate. Every agreement counted as free of duty in an estimate. The qualified zones were a tab of the page PROOF OF ORIGIN and worked out only the share of the export value.

## Decision

- The list of preferences on a declaration line is `goods_services.origin_scheme`, not a list in the code. The agreement between Egypt and the United Kingdom and bilateral agreements without a name of their own are new in it. An agreement without a confirmed source gives a condition, and one without rules never says that goods qualify.
- `origin_rule.hs_digits` names which foreign material counts: all of it, or only material of the same chapter, heading or subheading as the goods. It holds for every HS code, so no industry has a rule of its own in the code.
- Duty is taken as zero in an estimate only where `origin_scheme.duty_free` says so.
- A person answers four questions about a proof in `cst.origin_answer`: wholly obtained, the work of the rule, more than simple steps, direct transport. A yes names its paper. An answer is never changed; the newest one counts. A no stops the proof, and one that is open gives a condition.
- A certificate carries three marks: an invoice of another company, a sale through a third country, an issue after the export. The agreement says whether it accepts each; empty means that nobody has confirmed it, and that gives a condition.
- An authority can ask about a proof after its use: `cst.origin_verification`. The last day of its letter stands among the last days of customs. A proof that the authority does not confirm is suspended.
- Qualified zones have a page of their own, `/customs/qiz`. New are eligible products, approved production addresses, the declaration of the manufacturer, and the invoices between the factory and the importer, where whoever buys on one invoice sells on the next. An export lacks what is missing of these in the list of what it still needs, and the tab EXCEPTIONS collects all of it for the open periods.
- A period is worked out by the value of the exports or by the cost of production. A rule says for which of the two it holds. Without the cost there is no result.

## Consequences

Nothing in the rules of an agreement is true because the app says it: a portal admin enters it with the place where it was read. The questions that only a person can answer stay visible as a condition until somebody answers them.
