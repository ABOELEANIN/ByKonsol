# Audit of the compliance modules

What was there on 23 December 2026 at commit `eeaeb7b`, measured against the owner's programme V5.0, and what was done about it.
Security findings are kept in the private records.

## What existed and is used again

| Need                             | Existing tables and functions                                                               | Decision                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Declarations and tax estimates   | `cst.declaration`, `cst.declaration_line`, `cst.declaration_tax`, `cst.acid`                | Kept, three columns added                                                      |
| Goods in custody                 | `goods_services.lot`, `custody_release`, `lot_period_extension`, view `custody_balance`     | Kept                                                                           |
| What an export used              | `goods_services.export_consumption`, `_line`, `_alloc`                                      | Kept, export line now checked                                                  |
| Recipes, losses, schemes         | `goods_services.recipe`, `recipe_line_loss`, `entitlement_scheme`, `scheme_loss_treatment`  | Kept                                                                           |
| Quantity entitled under a scheme | `goods_services.entitlement_claim`, `entitlement_claim_line`                                | Kept; no money, no state, no screen, so it cannot be the claim on an authority |
| Origin                           | `goods_services.origin_scheme`, `origin_rule`, `origin_determination`, `lot_origin_history` | Kept; the comparison and the proofs use them                                   |
| Landed cost                      | `goods_services.landed_charge`, `landed_run`, `landed_allocation`, `charge_type`            | Kept; page LANDED COST uses them                                               |
| Approval by a second person      | Nothing for customs                                                                         | Built with the claims                                                          |

## Defects found and corrected

| Defect                                                                                                                | Correction                                                                | Proven by                     |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------- |
| A declaration with a line in custody could not be saved again                                                         | Lines keep their id; goods in custody keep code, quantity, unit           | `29_claims.sql` "declaration" |
| IMPORT DECLARATIONS on the custody page was always empty and taking goods into custody always failed                  | `fn_cmp_icd_home` and `fn_cmp_icd_receive` use the own organization       | `29_claims.sql` "custody"     |
| Duty that was really paid could not be recorded, only the estimate                                                    | `cst.declaration_tax.paid_amount`, page PAID DUTY                         | `29_claims.sql` "duty paid"   |
| An import in another unit came into custody without conversion                                                        | Converted, or refused with the reason                                     | `29_claims.sql` "custody"     |
| An export consumption could not name its export declaration, and any declaration line was accepted                    | Choice of own export lines, checked in the database                       | `29_claims.sql`, browser test |
| Goods received with an import declaration could not be checked under any agreement: they were taken for produced ones | `goods_services.lot_material_value_per_unit` stops at produced lots only  | `31_origin.sql` "8"           |
| Goods from an import declaration never belonged to a consignment, so no cost could be divided over them               | `fn_cmp_icd_receive` uses the number of the declaration                   | `32_landed.sql`               |
| One return day ended the days of all containers of a shipment                                                         | `ops.fn_unit_days` counts each container by its own dates; MY MAP uses it | `32_landed.sql` "7"           |
| An actual cost that was taken back left a cost of 0 instead of the estimate                                           | `goods_services.lot_landed` leaves both lines out                         | `32_landed.sql`               |

## Tables that were missing

| Table                                              | For                                     | State                                                                       |
| -------------------------------------------------- | --------------------------------------- | --------------------------------------------------------------------------- |
| `cst.guarantee`, `cst.guarantee_move`              | Guarantees and their use                | Built                                                                       |
| `cst.claim`, `cst.claim_line`, `cst.claim_event`   | Claims for duty back and export support | Built                                                                       |
| `cst.reg_source`                                   | Where a rule comes from                 | Built                                                                       |
| `cst.compliance_setting`                           | Two people for every claim              | Built                                                                       |
| Support programmes with rates, ceilings, last days | EDF                                     | Missing                                                                     |
| Period closings with counts and differences        | FZN, EZN                                | Added in release 2                                                          |
| Certificate of foreign parts                       | EZN                                     | Added in release 2                                                          |
| `cst.origin_proof`, `cst.origin_proof_line`        | COO                                     | Added in release 3                                                          |
| Factories, periods and shares                      | QIZ                                     | Built in release 5: `cst.qiz_*`, tab QUALIFIED ZONES                        |
| Which regimes exclude each other                   | All                                     | Built in release 6: `cst.regime_pair`; most answers wait for a legal source |

The scores are in [MODULE_SCORECARD.md](MODULE_SCORECARD.md), what comes next in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

## After this audit

Releases 19 to 27 added both industrial authorities, final importation, temporary import, the ledger of obligations, the yearly reconciliation, the
settlements and the landed cost adjustments. What they closed and what is open: [DATABASE_GAP_ANALYSIS.md](DATABASE_GAP_ANALYSIS.md).
