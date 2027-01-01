# 0108. Customs finance: estimate, broker, customs and payment stay side by side

- Status: Accepted
- Date: 2027-01-01
- Changes: [0107](0107-goeic-and-ntra.md)

## Context

One row for each tax of a declaration line held one amount. When customs assessed the tax, the amount of customs took the place of the estimate, so nobody could say how far the estimate was off. The paid amount was one sum with one receipt. A declaration had one customs valuation for all its lines, a correction left no picture of the declaration before it, and anti-dumping and safeguard duty had no place.

## Decision

- `cst.declaration_tax` stays the amount that counts for every other part of the app. Beside it, `cst.tax_figure` keeps the figure of each stage: estimate, broker, customs. A figure that is entered again closes the earlier one. `cst.fn_figures` is the one place that puts the stages and the payments side by side, for the page, the shipment and the sums.
- The assessment of customs is kept to the cent in the currency customs is paid in (`declaration_tax.local_amount`), because a change back from another currency loses cents.
- Each payment has its receipt in `cst.tax_payment`. The paid amount of a tax is the sum of the payments that count. A payment is taken back with a reason, never deleted. An amount from before becomes a receipt of its own when the next payment is entered.
- The variance is what was paid, or assessed while nothing is paid, less the estimate of the same taxes. Suspended duty is never paid, and a guarantee is never money.
- The customs value is built for each line: one of the six methods, the reason the methods before it do not apply, and every addition and deduction with its paper. A declaration has either the one valuation for all lines or values for its lines.
- Anti-dumping and safeguard duty are taxes of their own, in `cst.trade_remedy`, kept by the Portal Super Admin for every kind of goods. A rule for one country counts before a rule for all, and a longer HS code before a shorter one. A rule that means only some goods or producers is shown and not counted. A trade agreement frees from customs duty, not from these. VAT counts on them.
- `cst.tariff_version` names the edition of the tariff that counted on the day of a declaration.
- `cst.hs_decision` keeps why an item has its HS code: the general rule, who decided, the reason and the evidence. One approved decision counts for an item at a time. It changes no item and no declaration by itself: the page names the other codes, and a person changes them.
- `cst.declaration_version` keeps the whole declaration when it is submitted and after every correction that customs accepted. A trigger at the end of the transaction writes it, whichever way the change came.
- A cost can belong to one declaration or one commercial invoice. It is divided over the goods that came with it, by the rule of its kind.

## Consequences

Every new reader of taxes uses `cst.fn_figures` when it shows more than the amount that counts. The estimate on LANDED COST before there is a declaration does not count anti-dumping or safeguard duty. Duty per tonne and minimum duty are entered by hand from the paper of customs. The list of extra duties is empty at first: the Portal Super Admin enters it from the decisions of the ministry.
