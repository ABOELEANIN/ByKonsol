# Business rules

The rules that the database enforces, so that no screen, import or other app can go around them. Every operation below is tested by
`npm run test:process` in eight cases: it works, wrong input, no right, two people at once, the same again, a failure halfway,
working again afterwards, and the history. Which test proves which case is in
[`matrix.txt`](../../tests/db/process/matrix.txt); the test run fails when a case has no proof.

| Operation                           | Who may do it                                                                | The same again                                    | Two at once                                |
| ----------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------ |
| Save an order                       | Purchasing (PO), Sales (SO), the Logistics Manager                           | Refused: number exists for this partner           | One is saved                               |
| Cancel an order                     | As above                                                                     | Stays cancelled                                   | A cancelled order is not changed           |
| Link two orders                     | The other organization, for an order that is shared with it                  | One link                                          | One link                                   |
| Approve an external organization    | The Logistics Manager                                                        | Stays approved                                    | The last answer stays, both in the history |
| Start a shipment                    | The organization that owns it                                                | Nothing changes                                   | Runs once                                  |
| Complete or approve a step          | The people of the step, the Logistics Manager                                | An answer is final; next step opens once          | The first answer counts                    |
| Send in a form                      | The people of the step                                                       | Kept as a second form with the next number        | Every form has its own number              |
| Cancel a shipment                   | The Logistics Manager                                                        | Refused: already finished                         | Nothing stays open                         |
| Start by a signal from another app  | Whoever has the link                                                         | Called a repeat, same run                         | One run                                    |
| Save an invoice                     | The organization that owns it; a purchase names its seller, a sale its buyer | Refused: this number exists for this organization | One is saved                               |
| Save a customs declaration          | The organization that owns it, with customs switched on                      | Refused: number exists                            | One is saved                               |
| Send an e-mail about a shipment     | The workflow, from the mailbox of the function                               | Recorded once                                     | One sender takes it                        |
| Decide on a registration            | The Portal Super Admin                                                       | Refused: already handled                          | Decided once                               |
| Save a good                         | Who may change the goods & services of the organization                      | Refused: code exists                              | One is saved                               |
| Approve a recipe                    | As above                                                                     | Refused: only a draft can be approved             | Approved once; the version before it ends  |
| Take an import into customs custody | People of the organization with access to origin data                        | Refused: already in custody                       | Comes in once                              |
| Approve a document                  | Managers of the organization                                                 | Stays approved                                    | The last answer stays, both in the history |
| Share a shipment                    | The Logistics Manager of its owner                                           | Shared once                                       | Shared once                                |

Stock never goes below zero: an issue, transfer, scrap or correction that takes more than there is in that site, bin and lot is
refused, also when two people do it at the same moment (`goods_services.guard_stock_move()`, tests in
[`27_goods.sql`](../../tests/db/process/27_goods.sql) and [`concurrent.sh`](../../tests/db/process/concurrent.sh)).
