# Pages of the customs programme

| Menu group             | Page                    | Address                     | Shown when one of these is on |
| ---------------------- | ----------------------- | --------------------------- | ----------------------------- |
| Customs control        | Control tower           | `/customs/control-tower`    | CST                           |
|                        | Material trace          | `/customs/trace`            | CST                           |
| Customs management     | Customs                 | `/customs`                  | CST                           |
|                        | Customs obligations     | `/customs/obligations`      | CST                           |
|                        | Settlements             | `/customs/settlements`      | CST                           |
|                        | Guarantees & claims     | `/customs/claims`           | CST                           |
|                        | Custody & duty recovery | `/customs/custody`          | CST                           |
| Free & economic zones  | Free zones              | `/customs/zones`            | FZN                           |
|                        | Economic zones          | `/customs/economic-zones`   | EZN                           |
| Industrial compliance  | Industrial development  | `/customs/ida`              | IDA                           |
|                        | Industrial control      | `/customs/ica`              | ICA                           |
|                        | Yearly reconciliation   | `/customs/yearly`           | ICA, CST                      |
| Trade qualification    | Proof of origin         | `/customs/origin`           | COO                           |
|                        | Qualified zones         | `/customs/qiz`              | QIZ                           |
| Landed cost management | Landed cost             | `/customs/landed-cost`      | LCM                           |
|                        | Cost adjustments        | `/customs/cost-adjustments` | LCM                           |

One page of release 33 stands outside the customs programme and is there for every organization: `/approvals` (on top of the menu; for a director in the group DIRECTOR).

CST is the customs module itself: without it no page is shown. Parts of a page follow their own module.

- A page is hidden when its modules are off for the organization or for the person. The database refuses as well; hiding is no protection.
- A group has at most six pages for a role. Tabs keep the parts of one job together.
- Every page: 12 languages, right to left for Arabic, dark and light, keyboard, and a phone, where a table becomes cards.
- A window that waits for an answer cannot be sent twice. A list that cannot be read says so and can be asked again; it never looks empty.

## Lists

A table with the name of its list (`<Table list="claims" …>`, `src/shared/ui/table/ListTable.tsx`) gives people, from 6 records on: a search over all
words of a row, sorting by a column (amounts as numbers, empty cells last), pages of 50, and VIEWS: search and order kept under a name in
`public.ui_table_layouts` (key `view:<list>`, own rows only). DOWNLOAD LIST gives what was found, in the language of the screen. Columns are moved, sized
and hidden with COLUMNS, as in every table.

There are no bulk actions on claims, settlements, guarantees and adjustments: each needs its own paper and its own second person.

## Comparisons

| What is compared                                          | Where                                                                              |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Consumption: own standard, submitted, accepted and actual | Industrial control, COMPARISON                                                     |
| Local content: worked out and on the paper                | Industrial development, LOCAL CONTENT                                              |
| Duty assessed and paid                                    | Customs obligations, WHAT IS OWED (each import line opened)                        |
| Obligations and the guarantee that covers them            | Customs obligations, GUARANTEE COVER                                               |
| Duty that can come back and what was claimed              | Guarantees & claims, claim window (LEFT TO CLAIM) and REPORTS                      |
| Landed cost first, before and after                       | Cost adjustments, the window of an adjustment                                      |
| Price of the contract and the bill                        | Landed cost, bills of service providers                                            |
| Differences of a fiscal year and what was settled         | Settlements, FOUND BY THE YEARLY REPORT; Yearly reconciliation, what is still open |
