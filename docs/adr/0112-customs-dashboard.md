# 0112. Key figures and reports of customs are read, never stored

- Status: Accepted
- Date: 2027-01-01
- Changes: [0110](0110-reconciliation.md)

## Context

The plan asks for 18 key figures, 22 reports and 7 levels of reminders. The control tower had ten of the figures as open amounts, seven reports stood on their own pages, and a last day was told 30, 7 and 1 days before and once when it had passed.

## Decision

- `cst.fn_key_figures` reads eighteen figures from the functions of the pages that do the work, for a period a person chooses. Figures about now do not follow the period. The control tower opens with them.
- A figure without its data has no row, and the page says "Not available yet". It never says zero for something nobody entered. Lines without an amount are counted beside the figure.
- Amounts are turned into EGP only with an approved rate of `cst.fx_rate` of the last seven days of the period. Any other amount stays in its own currency, on its own line.
- Performance of customs brokers has no score yet, because the rule for it is a decision of the owner. The report shows the clearance time of each broker.
- `public.fn_customs_report` gives one of fifteen new reports as rows in the order of the columns in `src/features/customsReports/lib/reports.ts`. The other seven reports of the plan stay on the page that does their work, and CUSTOMS REPORTS opens it. 2,000 rows and three years are the most.
- Reminders are sent 90, 60, 30, 15, 7 and 1 days before, and each period has a name. An organization that never chose other days gets the new ones. While a last day has passed it is told again in every later week (Sunday to Saturday), to the managers and the Logistics Director, until it is closed. A reminder never moves the last day.

## Consequences

A new report is one branch in `cst.fn_report_lists` or `cst.fn_report_sums` and one entry in the list of columns. The order of the columns has to be the same in both places; a process test checks that the rows of one report have one length.
