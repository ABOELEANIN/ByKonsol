# How the tables hang together

Made from the foreign keys of the database after release 27. Links to the organization and to people are left out: every table has them.

## Declarations and places

```mermaid
erDiagram
  md_cnt ||--o{ acid : "origin_country"
  public_shipments ||--o{ acid : "shipment_id"
  acid ||--o{ declaration : "acid_id"
  md_cnt ||--o{ declaration : "country_code"
  md_cur ||--o{ declaration : "currency"
  md_cur ||--o{ declaration : "tax_currency"
  md_unl ||--o{ declaration : "customs_office"
  md_unl ||--o{ declaration : "discharge_place"
  md_unl ||--o{ declaration : "loading_place"
  public_shipments ||--o{ declaration : "shipment_id"
  declaration ||--o{ declaration_line : "declaration_id"
  goods_services_goods_services ||--o{ declaration_line : "item_code, organization_uid"
  md_cnt ||--o{ declaration_line : "origin_country"
  md_hsc ||--o{ declaration_line : "hs_code"
  ops_shipment_line ||--o{ declaration_line : "shipment_line_id"
  declaration_line ||--o{ declaration_line_invoice : "declaration_line_id"
  ops_commercial_invoice_line ||--o{ declaration_line_invoice : "invoice_line_id"
  declaration ||--o{ declaration_original : "export_id"
  declaration ||--o{ declaration_original : "import_id"
  declaration ||--o{ declaration_place_change : "declaration_id"
  declaration_line ||--o{ declaration_tax : "line_id"
  md_unl ||--o{ place_setting : "place_code"
```

## Paid duty, guarantees and claims

```mermaid
erDiagram
  reg_source ||--o{ claim : "source_id"
  support_programme ||--o{ claim : "programme_id"
  md_cur ||--o{ claim : "currency"
  claim ||--o{ claim_event : "claim_id"
  claim_event ||--o{ claim_event : "reverses_id"
  claim ||--o{ claim_file : "claim_id"
  claim ||--o{ claim_line : "claim_id"
  declaration_line ||--o{ claim_line : "declaration_line_id"
  md_cur ||--o{ guarantee : "currency"
  declaration ||--o{ guarantee_move : "declaration_id"
  guarantee ||--o{ guarantee_move : "guarantee_id"
  guarantee_move ||--o{ guarantee_move : "reverses_id"
  reg_source ||--o{ regime_pair : "source_id"
  return_export ||--o{ return_departure : "release_id"
  declaration_line ||--o{ return_export : "declaration_line_id"
  quality_rejection ||--o{ return_export : "rejection_id"
  goods_services_custody_release ||--o{ return_export : "release_id"
  reg_source ||--o{ support_programme : "source_id"
  md_cur ||--o{ support_programme : "currency"
  support_programme ||--o{ support_rate : "programme_id"
```

## Custody and zones

```mermaid
erDiagram
  valuation_rule ||--o{ component_certificate : "rule_id"
  goods_services_recipe ||--o{ component_certificate : "recipe_id"
  component_certificate ||--o{ component_line : "certificate_id"
  goods_services_custody_release ||--o{ component_line : "release_id"
  component_certificate ||--o{ component_tax : "certificate_id"
  custody_period ||--o{ custody_count : "period_id"
  reg_source ||--o{ valuation_rule : "source_id"
  md_cnt ||--o{ valuation_rule : "jurisdiction"
  zone_licence ||--o{ zone_licence_goods : "licence_id"
  zone_move ||--o{ zone_move : "reverses_id"
  zone_order ||--o{ zone_move : "order_id"
  goods_services_recipe ||--o{ zone_order : "recipe_id"
```

## Industrial control

```mermaid
erDiagram
  goods_services_recipe ||--o{ bom_use : "recipe_id"
  loss_kind ||--o{ loss_treatment : "loss_code"
  loss_kind ||--o{ making_move : "loss_code"
  making_move ||--o{ making_move : "reverses_id"
  making_order ||--o{ making_move : "order_id"
  norm ||--o{ norm : "previous_id"
  norm ||--o{ norm : "source_id"
  goods_services_recipe ||--o{ norm : "recipe_id"
  norm ||--o{ norm_dispute : "accepted_id"
  norm ||--o{ norm_dispute : "submission_id"
  norm_dispute ||--o{ norm_dispute_event : "dispute_id"
  norm ||--o{ norm_line : "norm_id"
```

## Industrial development

```mermaid
erDiagram
  ida_line ||--o{ ida_capacity : "line_id"
  ida_product ||--o{ ida_capacity : "product_id"
  ida_content ||--o{ ida_content : "previous_id"
  ida_content ||--o{ ida_content : "source_id"
  ida_product ||--o{ ida_content : "product_id"
  norm ||--o{ ida_content : "norm_id"
  goods_services_recipe ||--o{ ida_content : "recipe_id"
  ida_content ||--o{ ida_content_line : "content_id"
  ida_licence ||--o{ ida_event : "licence_id"
  ida_licence ||--o{ ida_licence : "previous_id"
  ida_need ||--o{ ida_need : "previous_id"
  ida_need ||--o{ ida_need : "source_id"
  ida_need ||--o{ ida_need_line : "need_id"
  ida_licence ||--o{ ida_product : "licence_id"
  ida_product ||--o{ ida_product_code : "product_id"
  declaration_line ||--o{ ida_take : "declaration_line_id"
  ida_need_line ||--o{ ida_take : "line_id"
  ida_take ||--o{ ida_take_move : "take_id"
```

## Obligations and changes of regime

```mermaid
erDiagram
  machine_stay ||--o{ machine_extension : "machine_id"
  machine_stay ||--o{ machine_payment : "machine_id"
  reg_source ||--o{ machine_rule : "source_id"
  md_cnt ||--o{ machine_rule : "jurisdiction"
  declaration_line ||--o{ machine_stay : "declaration_line_id"
  declaration_line ||--o{ obligation_move : "line_id"
  obligation_move ||--o{ obligation_move : "reverses_id"
  declaration_line ||--o{ regime_move : "new_line_id"
  declaration_line ||--o{ regime_move : "source_line_id"
  machine_stay ||--o{ regime_move : "machine_id"
  goods_services_custody_release ||--o{ regime_move : "release_id"
```

## Years and settlements

```mermaid
erDiagram
  reg_source ||--o{ charge_rule : "source_id"
  fiscal_year ||--o{ fiscal_event : "year_id"
  fiscal_year ||--o{ fiscal_period : "year_id"
  public_users ||--o{ fiscal_year : "responsible"
  charge_rule ||--o{ settlement : "rule_id"
  declaration_line ||--o{ settlement : "line_id"
  fiscal_year ||--o{ settlement : "year_id"
  yearly_report ||--o{ settlement : "report_id"
  settlement ||--o{ settlement_amount : "settlement_id"
  settlement ||--o{ settlement_event : "settlement_id"
  settlement ||--o{ settlement_payment : "settlement_id"
  declaration_line ||--o{ yearly_line : "line_id"
  yearly_report ||--o{ yearly_line : "report_id"
  fiscal_year ||--o{ yearly_report : "year_id"
  yearly_report ||--o{ yearly_step : "report_id"
```

## Landed cost

```mermaid
erDiagram
  cost_adjustment ||--o{ cost_adjustment : "reverses_id"
  declaration_line ||--o{ cost_adjustment : "line_id"
  settlement ||--o{ cost_adjustment : "settlement_id"
  cost_adjustment ||--o{ cost_adjustment_event : "adjustment_id"
  cost_adjustment ||--o{ cost_adjustment_lot : "adjustment_id"
  cost_adjustment ||--o{ cost_adjustment_part : "adjustment_id"
```

## Origin and qualified zones

```mermaid
erDiagram
  origin_proof ||--o{ origin_proof : "replaces_id"
  goods_services_origin_scheme ||--o{ origin_proof : "scheme_code"
  md_cnt ||--o{ origin_proof : "origin_country"
  origin_proof ||--o{ origin_proof_line : "proof_id"
  qiz_entry ||--o{ qiz_check : "entry_id"
  declaration_line ||--o{ qiz_entry : "declaration_line_id"
  qiz_period ||--o{ qiz_entry : "period_id"
  md_cur ||--o{ qiz_entry : "currency"
  qiz_facility ||--o{ qiz_period : "facility_id"
  md_cur ||--o{ qiz_period : "currency"
  reg_source ||--o{ qiz_rule : "source_id"
```

## Sources of law

```mermaid
erDiagram
  md_cnt ||--o{ reg_source : "jurisdiction"
```

## Other

```mermaid
erDiagram
  quality_rejection ||--o{ rejection_settlement : "rejection_id"
  rejection_settlement ||--o{ rejection_settlement : "reverses_id"
```

## Links that are not foreign keys

- `goods_services.lot.declaration_line_id` leads from a lot to its import line.
- Goods are named by organization and item code, as in the whole app.
- A paper names its record by kind and id (`cst.claim_file`, `cst.paper`); the function that lists it checks that the record is there.

Tables without a link to another customs table, because they are settings or lists: `bom_use`, `compliance_setting`, `last_day_notice`, `obligation_treatment`, `paper`, `place_setting`.
