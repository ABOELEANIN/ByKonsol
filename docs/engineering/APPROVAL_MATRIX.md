# Approvals and segregation of duties

State of release 40. Who may open which page and call which function is in [ROLE_PERMISSION_MATRIX.md](ROLE_PERMISSION_MATRIX.md); this page says who
prepares and who approves. The decision behind it is [ADR 0023](../adr/0023-work-roles.md).

## The rules

- **Who prepared a record never approves it.** The database refuses it, not only the page. It holds for managers and for every work role.
- The Logistics Manager and the Logistics Director of an organization approve in every area. People with a work role approve in their areas only.
- During an absence a stand-in approves on the page `/approvals`, never what they prepared themselves.
- A small organization can switch the second person off only while nobody else could approve. The switch is kept in the history.
- Also then a person whose work role only prepares never decides alone: what they prepare waits for somebody who may approve.
- An organization can give a work role less or more than the standard below. The change is kept with its name and time.
- Every decision keeps who, when and why. Nothing of it can be changed afterwards.

## What needs a second person

| What                                                              | Table                                                | Area        | Standard work roles that approve    | Page                                        | Proven by                        |
| ----------------------------------------------------------------- | ---------------------------------------------------- | ----------- | ----------------------------------- | ------------------------------------------- | -------------------------------- |
| Claim: refund, drawback, support                                  | `cst.claim`                                          | Duty        | Customs manager                     | `/customs/claims`                           | `29_claims.sql`                  |
| Release, claim or replacement of a guarantee                      | `cst.guarantee_request`                              | Duty        | Customs manager                     | `/customs/claims`                           | `70_work_roles.sql`              |
| Entry in the ledger of obligations                                | `cst.obligation_move`                                | Duty        | Customs manager                     | `/customs/obligations`                      | `50_obligations.sql`             |
| Change of a customs regime                                        | `cst.regime_move`                                    | Duty        | Customs manager                     | `/customs/obligations`                      | `50_obligations.sql`             |
| Settlement: approve, accept the assessment, authorise the payment | `cst.settlement`                                     | Settlements | Customs manager, Finance manager    | `/customs/settlements`                      | `51_yearly_settlements.sql`      |
| Monthly charge of an organization                                 | `cst.charge_rule`                                    | Settlements | Customs manager, Finance manager    | `/customs/settlements`                      | `55_exposures.sql`               |
| Exception for an unconfirmed rule                                 | `cst.rule_exception`                                 | Settlements | Customs manager, Finance manager    | `/customs/settlements`                      | `69_currency_and_exceptions.sql` |
| Answer to a difference without a settlement                       | `cst.exposure_answer`                                | Settlements | Customs manager, Finance manager    | `/customs/settlements`                      | `55_exposures.sql`               |
| Share of an import in a factory order                             | `cst.order_share`                                    | Year        | Customs manager                     | `/customs/yearly`                           | `68_shared_orders.sql`           |
| Yearly report                                                     | `cst.yearly_report`                                  | Year        | Customs manager                     | `/customs/yearly`                           | `51_yearly_settlements.sql`      |
| Figures of material use                                           | `cst.norm`                                           | Industry    | Customs manager, Industrial officer | `/customs/ica`                              | `48_industrial_control.sql`      |
| Licence, need of material, local content                          | `cst.ida_licence`, `cst.ida_need`, `cst.ida_content` | Industry    | Customs manager, Industrial officer | `/customs/ida`                              | `49_industrial_development.sql`  |
| Certificate of the parts in a product of a zone                   | `cst.component_certificate`, `cst.ez_certificate`    | Zones       | Customs manager                     | `/customs/zones`, `/customs/economic-zones` | `30_zones.sql`                   |
| Proof of origin                                                   | `cst.origin_proof`                                   | Origin      | Customs manager                     | `/customs/origin`                           | `31_origin.sql`                  |
| Adjustment of a landed cost                                       | `cst.cost_adjustment`                                | Cost        | Finance manager                     | `/customs/cost-adjustments`                 | `52_landed_adjustments.sql`      |
| Exchange rate                                                     | `cst.fx_rate`                                        | Cost        | Finance manager                     | `/customs/cost-adjustments`                 | `69_currency_and_exceptions.sql` |
| Bill of a service that differs from its contract                  | `ops.service_bill`                                   | Cost        | Finance manager                     | `/customs/landed-cost`                      | `56_orders_and_files.sql`        |

## What each work role may do

The standard of the app (`ops.work_right`). An empty field: the pages of this area stay closed.

| Work role              | Orders       | Shipments | Duty         | Settlements  | Quality      | Zones        | Industry     | Year         | Origin       | Cost         | Overview |
| ---------------------- | ------------ | --------- | ------------ | ------------ | ------------ | ------------ | ------------ | ------------ | ------------ | ------------ | -------- |
| Customs manager        |              | reads     | **approves** | **approves** | reads        | **approves** | **approves** | **approves** | **approves** | reads        | reads    |
| Customs specialist     |              | reads     | prepares     | prepares     | reads        | prepares     | prepares     | prepares     | prepares     |              | reads    |
| Shipping coordinator   |              | prepares  | reads        |              |              | reads        |              |              | reads        |              |          |
| Purchasing officer     | reads        | reads     | reads        |              |              |              |              |              | reads        | reads        |          |
| Warehouse manager      |              | reads     | reads        |              | prepares     | prepares     |              |              |              |              |          |
| Manufacturing engineer |              |           | reads        |              | reads        | reads        | prepares     | prepares     | reads        |              |          |
| Quality manager        |              |           | reads        |              | **approves** | reads        | reads        |              |              |              | reads    |
| Industrial officer     |              |           | reads        |              | reads        | reads        | **approves** | prepares     | reads        |              | reads    |
| Finance accountant     |              |           | reads        | prepares     |              |              |              | reads        |              | prepares     |          |
| Finance manager        | **approves** | reads     | reads        | **approves** |              |              |              | reads        |              | **approves** | reads    |
| Internal auditor       | reads        | reads     | reads        | reads        | reads        | reads        | reads        | reads        | reads        | reads        | reads    |
| External reviewer      |              |           | reads        | reads        | reads        | reads        | reads        | reads        | reads        | reads        | reads    |

The tests `70_work_roles.sql`, `concurrent.sh` and the list of rights in `tests/db/roles/rights.txt` hold these rules in every pull request.
