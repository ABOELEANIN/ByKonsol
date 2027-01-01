# 0093. The customs profile of a company, and the customs options of a shipment

- Status: Accepted
- Date: 2027-01-01

## Context

Which customs regime a shipment can use depends on ten answers about the company: its legal structure, business, side of the customs border, operating regime, capacities, authorized procedures, trade programmes, registrations and financial
securities. Six of them stand in the company profile (ADR 0083). The others stood nowhere, and Logistics learned only from the customs broker, after the shipment was created, that a regime was not possible.

## Decision

- `cst.customs_authorization` holds what customs and the authorities allow the company: procedures (`cst.regime`), programmes (`cst.trade_programme`) and registrations (`cst.permit_authority`), with number, first and last day and paper. A
  line that ends stays with its reason. Everything that is answered elsewhere is only shown: company profile, licences, guarantees.
- The tab CUSTOMS PROFILE is on CUSTOMS FILES, because the customs team keeps it. The company profile stays in the settings.
- `cst.fn_customs_options` works the options out each time and stores nothing. A regime is OUT when it belongs to another kind of zone, when its module is off or when an approved customs rule prohibits it. It needs an APPROVAL when it is not
  in the profile, has expired, does not fit the capacity, misses the earlier declaration, or when a rule restricts it. Otherwise it FITS. Final release and permanent export always fit a mainland company.
- Logistics may ask for one on the page of the shipment, with a reason when it needs an approval. The wish stands on `cst.shipment_customs` and decides what the app proposes for the goods that are left, after the class of the goods and the
  route of the file. The choice of Customs counts.

## Consequences

An expired or missing registration is a warning and stops nothing. A company without Customs sees no options. An empty profile still works: every regime beyond the usual ones says that it is not in the profile yet. A change in the law changes
the options through the customs rules (ADR 0089), without new code.
