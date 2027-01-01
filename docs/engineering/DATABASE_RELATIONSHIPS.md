# How the tables hang together

Made from the foreign keys of the database after migration `20270103200000_compliance_and_finance_without_customs` by `npm run db:docs`. Do not edit by hand. Links to the organization and to people
are left out: every table has them.

## Approved orders and shipments

```mermaid
erDiagram
  md_cur ||--o{ ops_contract : "currency"
  ops_contract ||--o{ ops_contract_level : "contract_id"
  md_unl ||--o{ ops_contract_price : "port_code"
  ops_contract ||--o{ ops_contract_price : "contract_id"
  ops_contract_price ||--o{ ops_contract_price : "previous_id"
  ops_shipment_line ||--o{ ops_line_departure : "shipment_line_id"
  purchase_order_lines ||--o{ ops_made_for : "po_line_id"
  sales_order_lines ||--o{ ops_made_for : "so_line_id"
  ops_line_departure ||--o{ ops_movement_incident : "departure_id"
  ops_shipment_line ||--o{ ops_movement_incident : "shipment_line_id"
  ops_shipment_line_event ||--o{ ops_movement_incident : "event_id"
  ops_order_revision ||--o{ ops_order_check : "revision_id"
  users ||--o{ ops_order_class : "created_by"
  users ||--o{ ops_order_class : "decided_by"
  purchase_order_lines ||--o{ ops_order_confirmation : "po_line_id"
  purchase_order_lines ||--o{ ops_order_line_use : "po_line_id"
  users ||--o{ ops_order_line_use : "created_by"
  ops_order_source ||--o{ ops_order_message : "source_id"
  ops_order_source ||--o{ ops_order_revision : "source_id"
  purchase_orders ||--o{ ops_order_revision : "po_id"
  sales_orders ||--o{ ops_order_revision : "so_id"
  users ||--o{ ops_order_source : "closed_by"
  md_cur ||--o{ ops_return_note : "currency"
  ops_shipment_return ||--o{ ops_return_note : "shipment_id"
  ops_contract ||--o{ ops_service_bill : "contract_id"
  ops_contract_price ||--o{ ops_service_bill : "price_id"
  ops_service_bill ||--o{ ops_service_bill_event : "bill_id"
  md_uom ||--o{ ops_shipment_line : "uom"
  ops_consignment_unit ||--o{ ops_shipment_line : "unit_id"
  ops_shipment_line ||--o{ ops_shipment_line : "returned_line_id"
  purchase_order_lines ||--o{ ops_shipment_line : "po_line_id"
  sales_order_lines ||--o{ ops_shipment_line : "so_line_id"
  shipments ||--o{ ops_shipment_line : "request_id"
  shipments ||--o{ ops_shipment_line : "shipment_id"
  ops_shipment_line ||--o{ ops_shipment_line_event : "shipment_line_id"
  ops_shipment_line_event ||--o{ ops_shipment_line_event : "reverses"
  purchase_orders ||--o{ ops_shipment_order : "po_id"
  sales_orders ||--o{ ops_shipment_order : "so_id"
  shipments ||--o{ ops_shipment_order : "shipment_id"
  users ||--o{ ops_shipment_order : "created_by"
```

## Service providers

```mermaid
erDiagram
  md_cur ||--o{ ops_provider_cost : "currency"
  ops_contract ||--o{ ops_provider_cost : "contract_id"
  ops_provider_job ||--o{ ops_provider_cost : "job_id"
  users ||--o{ ops_provider_cost : "created_by"
  md_cur ||--o{ ops_provider_invoice : "currency"
  shipments ||--o{ ops_provider_invoice : "shipment_id"
  users ||--o{ ops_provider_invoice : "created_by"
  users ||--o{ ops_provider_invoice : "decided_by"
  users ||--o{ ops_provider_invoice : "sent_by"
  ops_provider_cost ||--o{ ops_provider_invoice_line : "cost_id"
  ops_provider_invoice ||--o{ ops_provider_invoice_line : "invoice_id"
  ops_provider_job ||--o{ ops_provider_invoice_line : "job_id"
  shipments ||--o{ ops_provider_job : "shipment_id"
  users ||--o{ ops_provider_job : "answered_by"
  users ||--o{ ops_provider_job : "given_by"
  users ||--o{ ops_provider_job : "responsible"
  ops_provider_job ||--o{ ops_provider_job_event : "job_id"
  users ||--o{ ops_provider_job_event : "created_by"
  users ||--o{ ops_provider_job_event : "undone_by"
  ops_provider_invoice ||--o{ ops_provider_payment : "invoice_id"
  users ||--o{ ops_provider_payment : "created_by"
  users ||--o{ ops_provider_payment : "undone_by"
  ops_provider_driver ||--o{ ops_provider_trip : "driver_id"
  ops_provider_job ||--o{ ops_provider_trip : "job_id"
  ops_provider_vehicle ||--o{ ops_provider_trip : "vehicle_id"
  users ||--o{ ops_provider_trip : "created_by"
```

## Work roles and approvals

```mermaid
erDiagram
  ops_approval_handover ||--o{ ops_approval_decision : "handover_id"
  users ||--o{ ops_approval_handover : "created_by"
  users ||--o{ ops_approval_handover : "ended_by"
  users ||--o{ ops_approval_handover : "from_user"
  users ||--o{ ops_approval_handover : "to_user"
  ops_work_role ||--o{ ops_work_right : "role_code"
  ops_work_role ||--o{ ops_work_role_grant : "role_code"
  users ||--o{ ops_work_role_grant : "user_id"
```

## Compliance tests

```mermaid
erDiagram
  ops_compliance_run ||--o{ ops_compliance_defect : "found_run"
  ops_compliance_run ||--o{ ops_compliance_defect : "retest_run"
  users ||--o{ ops_compliance_defect : "closed_by"
  ops_compliance_run ||--o{ ops_compliance_event : "run_id"
  users ||--o{ ops_compliance_event : "person"
  ops_compliance_run ||--o{ ops_compliance_result : "run_id"
  users ||--o{ ops_compliance_right : "given_by"
  users ||--o{ ops_compliance_right : "person"
  users ||--o{ ops_compliance_run : "asked_by"
  users ||--o{ ops_compliance_run : "reviewed_by"
  ops_compliance_rule ||--o{ ops_compliance_test : "rule_id"
```

## Customs files

```mermaid
erDiagram
  cst_declaration_line ||--o{ cst_accepted_value : "line_id"
  shipments ||--o{ cst_accepted_value : "shipment_id"
  cst_file_route ||--o{ cst_customs_file : "route"
  shipments ||--o{ cst_customs_file : "shipment_id"
  users ||--o{ cst_customs_file : "owner_id"
  cst_customs_file ||--o{ cst_customs_file_event : "file_id"
  cst_customs_file_event ||--o{ cst_customs_file_event : "takes_back"
  cst_customs_file ||--o{ cst_customs_file_item : "file_id"
  cst_file_step ||--o{ cst_customs_file_item : "step"
  cst_file_route ||--o{ cst_file_account : "route"
  cst_file_route ||--o{ cst_file_fit : "route"
  cst_customs_file ||--o{ cst_file_lot : "file_id"
  cst_file_account ||--o{ cst_file_lot : "account"
  cst_file_move ||--o{ cst_file_lot : "from_move"
  md_uom ||--o{ cst_file_lot : "uom"
  ops_shipment_line ||--o{ cst_file_lot : "shipment_line_id"
  cst_customs_file ||--o{ cst_file_move : "taker"
  cst_file_lot ||--o{ cst_file_move : "lot_id"
  cst_file_move ||--o{ cst_file_move : "takes_back"
  cst_customs_procedure ||--o{ cst_file_route : "procedure"
  cst_regime ||--o{ cst_file_route : "regime"
  cst_declaration_line ||--o{ cst_hs_accepted : "line_id"
  cst_dispute ||--o{ cst_hs_accepted : "dispute_id"
  cst_declaration_line ||--o{ cst_item_profile : "line_id"
  cst_import_purpose ||--o{ cst_item_profile : "purpose"
  cst_customs_file ||--o{ cst_same_goods : "file_id"
  shipments ||--o{ cst_shipment_authorization : "shipment_id"
  cst_regime ||--o{ cst_shipment_customs : "asked_regime"
  shipments ||--o{ cst_shipment_customs : "shipment_id"
  cst_declaration ||--o{ cst_valuation : "declaration_id"
  shipments ||--o{ cst_valuation : "shipment_id"
```

## Inspections by authorities

```mermaid
erDiagram
  cst_permit_authority ||--o{ cst_approval : "authority"
  shipments ||--o{ cst_approval : "shipment_id"
  cst_authority_flow ||--o{ cst_authority_case : "authority"
  shipments ||--o{ cst_authority_case : "shipment_id"
  cst_authority_case ||--o{ cst_authority_case_line : "case_id"
  ops_shipment_line ||--o{ cst_authority_case_line : "shipment_line_id"
  cst_authority_flow ||--o{ cst_authority_day : "authority"
  cst_authority_flow ||--o{ cst_authority_exempt : "authority"
  cst_permit_authority ||--o{ cst_authority_flow : "authority"
  cst_authority_flow ||--o{ cst_authority_scope : "authority"
  cst_authority_flow ||--o{ cst_authority_status : "authority"
  ops_status_value ||--o{ cst_authority_status : "code"
  cst_authority_case ||--o{ cst_authority_step : "case_id"
  cst_authority_status ||--o{ cst_authority_step : "status"
  cst_authority_case ||--o{ cst_authority_unit : "case_id"
  ops_shipment_line ||--o{ cst_authority_unit : "shipment_line_id"
  cst_permit_authority ||--o{ cst_inspection : "authority"
  shipments ||--o{ cst_inspection : "shipment_id"
  cst_permit_authority ||--o{ cst_permit : "authority"
  cst_permit ||--o{ cst_permit_use : "permit_id"
  ops_shipment_line ||--o{ cst_permit_use : "shipment_line_id"
```

## Declarations and places

```mermaid
erDiagram
  md_cnt ||--o{ cst_acid : "origin_country"
  shipments ||--o{ cst_acid : "shipment_id"
  shipments ||--o{ cst_container_early : "shipment_id"
  cst_acid ||--o{ cst_declaration : "acid_id"
  cst_acid_exemption ||--o{ cst_declaration : "acid_exemption_id"
  cst_customs_file ||--o{ cst_declaration : "file_id"
  cst_regime ||--o{ cst_declaration : "regime"
  md_cnt ||--o{ cst_declaration : "country_code"
  md_cur ||--o{ cst_declaration : "currency"
  md_cur ||--o{ cst_declaration : "tax_currency"
  md_unl ||--o{ cst_declaration : "customs_office"
  md_unl ||--o{ cst_declaration : "discharge_place"
  md_unl ||--o{ cst_declaration : "loading_place"
  shipments ||--o{ cst_declaration : "shipment_id"
  cst_declaration ||--o{ cst_declaration_container : "declaration_id"
  cst_declaration ||--o{ cst_declaration_correction : "declaration_id"
  cst_customs_treatment ||--o{ cst_declaration_line : "treatment"
  cst_declaration ||--o{ cst_declaration_line : "declaration_id"
  cst_import_purpose ||--o{ cst_declaration_line : "import_purpose"
  goods_services_goods_services ||--o{ cst_declaration_line : "item_code, organization_uid"
  md_cnt ||--o{ cst_declaration_line : "origin_country"
  md_hsc ||--o{ cst_declaration_line : "hs_code"
  ops_shipment_line ||--o{ cst_declaration_line : "shipment_line_id"
  cst_declaration_line ||--o{ cst_declaration_line_before : "declaration_line_id"
  cst_declaration_line ||--o{ cst_declaration_line_invoice : "declaration_line_id"
  ops_commercial_invoice_line ||--o{ cst_declaration_line_invoice : "invoice_line_id"
  cst_declaration ||--o{ cst_declaration_news : "declaration_id"
  cst_declaration ||--o{ cst_declaration_original : "export_id"
  cst_declaration ||--o{ cst_declaration_original : "import_id"
  cst_declaration ||--o{ cst_declaration_place_change : "declaration_id"
  cst_declaration ||--o{ cst_declaration_request : "declaration_id"
  cst_declaration_line ||--o{ cst_declaration_source : "declaration_line_id"
  cst_declaration_line ||--o{ cst_declaration_source : "import_line_id"
  cst_quality_rejection ||--o{ cst_declaration_source : "rejection_id"
  md_uom ||--o{ cst_declaration_source : "uom"
  ops_order_revision ||--o{ cst_declaration_source : "revision_id"
  ops_shipment_line ||--o{ cst_declaration_source : "shipment_line_id"
  cst_declaration ||--o{ cst_declaration_taken : "declaration_id"
  cst_declaration_line ||--o{ cst_declaration_taken : "line_id"
  cst_declaration_line ||--o{ cst_declaration_tax : "line_id"
  core_trade_capacity ||--o{ cst_export_scenario : "capacity"
  md_unl ||--o{ cst_place_setting : "place_code"
```

## Paid duty, guarantees and claims

```mermaid
erDiagram
  cst_reg_source ||--o{ cst_claim : "source_id"
  cst_support_programme ||--o{ cst_claim : "programme_id"
  md_cur ||--o{ cst_claim : "currency"
  cst_claim ||--o{ cst_claim_event : "claim_id"
  cst_claim_event ||--o{ cst_claim_event : "reverses_id"
  cst_claim ||--o{ cst_claim_file : "claim_id"
  cst_claim ||--o{ cst_claim_line : "claim_id"
  cst_declaration_line ||--o{ cst_claim_line : "declaration_line_id"
  cst_trademark ||--o{ cst_claim_line : "trademark_id"
  cst_declaration_line ||--o{ cst_drawback_entitlement : "line_id"
  cst_declaration ||--o{ cst_export_receipt : "declaration_id"
  cst_export_receipt ||--o{ cst_export_receipt : "reverses_id"
  cst_guarantee ||--o{ cst_guarantee : "replaced_by"
  md_cur ||--o{ cst_guarantee : "currency"
  cst_declaration ||--o{ cst_guarantee_move : "declaration_id"
  cst_guarantee ||--o{ cst_guarantee_move : "guarantee_id"
  cst_guarantee ||--o{ cst_guarantee_move : "other_id"
  cst_guarantee_move ||--o{ cst_guarantee_move : "reverses_id"
  cst_guarantee ||--o{ cst_guarantee_request : "guarantee_id"
  cst_guarantee ||--o{ cst_guarantee_statement : "guarantee_id"
  cst_reg_source ||--o{ cst_refused_goods_rule : "source_id"
  cst_reg_source ||--o{ cst_regime_pair : "source_id"
  cst_quality_rejection ||--o{ cst_rejection_settlement : "rejection_id"
  cst_rejection_settlement ||--o{ cst_rejection_settlement : "reverses_id"
  cst_return_export ||--o{ cst_return_departure : "release_id"
  cst_declaration_line ||--o{ cst_return_export : "declaration_line_id"
  cst_quality_rejection ||--o{ cst_return_export : "rejection_id"
  goods_services_custody_release ||--o{ cst_return_export : "release_id"
  goods_services_lot ||--o{ cst_subcontract_move : "item_code, lot_no, organization_uid"
  cst_reg_source ||--o{ cst_support_programme : "source_id"
  md_cur ||--o{ cst_support_programme : "currency"
  cst_support_programme ||--o{ cst_support_rate : "programme_id"
  cst_declaration ||--o{ cst_tad_application_export : "declaration_id"
  cst_tad_application ||--o{ cst_tad_application_export : "application_id"
  cst_declaration ||--o{ cst_tad_application_line : "declaration_id"
  cst_declaration_line ||--o{ cst_tad_application_line : "line_id"
  cst_tad_application ||--o{ cst_tad_application_line : "application_id"
  cst_reg_source ||--o{ cst_trademark_rate : "source_id"
```

## Customs finance

```mermaid
erDiagram
  cst_declaration ||--o{ cst_declaration_version : "declaration_id"
  cst_declaration_correction ||--o{ cst_declaration_version : "correction_id"
  md_hsc ||--o{ cst_hs_decision : "hs_code"
  cst_declaration_line ||--o{ cst_line_value : "line_id"
  cst_line_value ||--o{ cst_line_value_part : "value_id"
  cst_declaration_line ||--o{ cst_tax_figure : "line_id"
  cst_declaration ||--o{ cst_tax_payment : "declaration_id"
  md_cur ||--o{ cst_tax_payment : "currency"
  cst_declaration_line ||--o{ cst_tax_payment_line : "line_id"
  cst_tax_payment ||--o{ cst_tax_payment_line : "payment_id"
```

## Compliance and disputes

```mermaid
erDiagram
  cst_declaration ||--o{ cst_dispute : "declaration_id"
  cst_declaration_line ||--o{ cst_dispute : "line_id"
  md_cur ||--o{ cst_dispute : "currency"
  shipments ||--o{ cst_dispute : "shipment_id"
  users ||--o{ cst_dispute : "responsible"
  cst_dispute ||--o{ cst_dispute_step : "dispute_id"
  cst_declaration ||--o{ cst_finding : "declaration_id"
  cst_finding ||--o{ cst_finding : "parent_id"
  md_cur ||--o{ cst_finding : "currency"
  users ||--o{ cst_finding : "responsible"
```

## Custody and zones

```mermaid
erDiagram
  cst_valuation_rule ||--o{ cst_component_certificate : "rule_id"
  goods_services_recipe ||--o{ cst_component_certificate : "recipe_id"
  cst_component_certificate ||--o{ cst_component_line : "certificate_id"
  goods_services_custody_release ||--o{ cst_component_line : "release_id"
  cst_component_certificate ||--o{ cst_component_tax : "certificate_id"
  cst_custody_period ||--o{ cst_custody_count : "period_id"
  cst_reg_source ||--o{ cst_valuation_rule : "source_id"
  md_cnt ||--o{ cst_valuation_rule : "jurisdiction"
  cst_customs_file ||--o{ cst_zone_approval : "file_id"
  cst_zone_entry ||--o{ cst_zone_entry_goods : "entry_id"
  cst_reg_source ||--o{ cst_zone_fee : "source_id"
  md_cnt ||--o{ cst_zone_fee : "jurisdiction"
  cst_zone_licence ||--o{ cst_zone_licence_goods : "licence_id"
  cst_zone_move ||--o{ cst_zone_move : "reverses_id"
  cst_zone_order ||--o{ cst_zone_move : "order_id"
  cst_zone_order ||--o{ cst_zone_order : "part_of"
  goods_services_recipe ||--o{ cst_zone_order : "recipe_id"
  cst_zone_outside ||--o{ cst_zone_outside_move : "outside_id"
  cst_customs_file ||--o{ cst_zone_permit : "file_id"
  cst_zone_procedure ||--o{ cst_zone_permit : "procedure_no"
```

## Economic zones

```mermaid
erDiagram
  cst_customs_file ||--o{ cst_ez_approval : "file_id"
  cst_ez_valuation_rule ||--o{ cst_ez_certificate : "rule_id"
  goods_services_recipe ||--o{ cst_ez_certificate : "recipe_id"
  cst_ez_certificate ||--o{ cst_ez_certificate_line : "certificate_id"
  goods_services_custody_release ||--o{ cst_ez_certificate_line : "release_id"
  cst_ez_certificate ||--o{ cst_ez_certificate_tax : "certificate_id"
  cst_ez_period ||--o{ cst_ez_count : "period_id"
  cst_ez_entry ||--o{ cst_ez_entry_goods : "entry_id"
  cst_reg_source ||--o{ cst_ez_fee : "source_id"
  md_cnt ||--o{ cst_ez_fee : "jurisdiction"
  cst_ez_licence ||--o{ cst_ez_licence_goods : "licence_id"
  cst_ez_move ||--o{ cst_ez_move : "reverses_id"
  cst_ez_order ||--o{ cst_ez_move : "order_id"
  cst_ez_order ||--o{ cst_ez_order : "part_of"
  goods_services_recipe ||--o{ cst_ez_order : "recipe_id"
  cst_ez_outside ||--o{ cst_ez_outside_move : "outside_id"
  cst_reg_source ||--o{ cst_ez_valuation_rule : "source_id"
  md_cnt ||--o{ cst_ez_valuation_rule : "jurisdiction"
```

## Industrial control

```mermaid
erDiagram
  goods_services_recipe ||--o{ cst_bom_use : "recipe_id"
  cst_loss_kind ||--o{ cst_loss_treatment : "loss_code"
  cst_loss_kind ||--o{ cst_making_move : "loss_code"
  cst_making_move ||--o{ cst_making_move : "reverses_id"
  cst_making_order ||--o{ cst_making_move : "order_id"
  cst_norm ||--o{ cst_norm : "previous_id"
  cst_norm ||--o{ cst_norm : "source_id"
  goods_services_recipe ||--o{ cst_norm : "recipe_id"
  cst_norm ||--o{ cst_norm_dispute : "accepted_id"
  cst_norm ||--o{ cst_norm_dispute : "submission_id"
  cst_norm_dispute ||--o{ cst_norm_dispute_event : "dispute_id"
  cst_norm ||--o{ cst_norm_line : "norm_id"
  cst_paper ||--o{ cst_paper : "replaces_id"
```

## Industrial development

```mermaid
erDiagram
  cst_ida_line ||--o{ cst_ida_capacity : "line_id"
  cst_ida_product ||--o{ cst_ida_capacity : "product_id"
  cst_ida_content ||--o{ cst_ida_content : "previous_id"
  cst_ida_content ||--o{ cst_ida_content : "source_id"
  cst_ida_product ||--o{ cst_ida_content : "product_id"
  cst_norm ||--o{ cst_ida_content : "norm_id"
  goods_services_recipe ||--o{ cst_ida_content : "recipe_id"
  cst_ida_content ||--o{ cst_ida_content_line : "content_id"
  cst_ida_licence ||--o{ cst_ida_event : "licence_id"
  cst_ida_licence ||--o{ cst_ida_licence : "previous_id"
  cst_ida_need ||--o{ cst_ida_need : "previous_id"
  cst_ida_need ||--o{ cst_ida_need : "source_id"
  cst_ida_need ||--o{ cst_ida_need_line : "need_id"
  cst_ida_licence ||--o{ cst_ida_product : "licence_id"
  cst_ida_product ||--o{ cst_ida_product_code : "product_id"
  cst_declaration_line ||--o{ cst_ida_take : "declaration_line_id"
  cst_ida_need_line ||--o{ cst_ida_take : "line_id"
  cst_ida_take ||--o{ cst_ida_take_move : "take_id"
```

## Regimes, rules and the customs profile of an organization

```mermaid
erDiagram
  cst_customs_treatment ||--o{ cst_customs_procedure : "treatment"
  cst_regime ||--o{ cst_customs_procedure : "regime"
  cst_customs_file ||--o{ cst_customs_rule_answer : "file_id"
  cst_customs_rule_version ||--o{ cst_customs_rule_approval : "version_id"
  cst_customs_rule ||--o{ cst_customs_rule_version : "rule_id"
  cst_permit_authority ||--o{ cst_customs_rule_version : "authority"
```

## Bonded warehouses and transit

```mermaid
erDiagram
  cst_customs_file ||--o{ cst_transit : "file_id"
  md_unl ||--o{ cst_transit : "destination_office"
  md_unl ||--o{ cst_transit : "origin_office"
  cst_customs_file ||--o{ cst_transit_step : "file_id"
  cst_guarantee ||--o{ cst_warehouse : "guarantee_id"
  md_unl ||--o{ cst_warehouse : "customs_office"
  cst_warehouse ||--o{ cst_warehouse_count : "warehouse_id"
  cst_file_lot ||--o{ cst_warehouse_count_line : "lot_id"
  cst_file_move ||--o{ cst_warehouse_count_line : "move_id"
  cst_warehouse_count ||--o{ cst_warehouse_count_line : "count_id"
  md_uom ||--o{ cst_warehouse_count_line : "uom"
  cst_file_lot ||--o{ cst_warehouse_stay : "lot_id"
  cst_warehouse ||--o{ cst_warehouse_stay : "warehouse_id"
```

## Obligations and changes of regime

```mermaid
erDiagram
  cst_machine_stay ||--o{ cst_machine_extension : "machine_id"
  cst_machine_stay ||--o{ cst_machine_move : "machine_id"
  users ||--o{ cst_machine_move : "created_by"
  cst_machine_stay ||--o{ cst_machine_payment : "machine_id"
  cst_reg_source ||--o{ cst_machine_rule : "source_id"
  md_cnt ||--o{ cst_machine_rule : "jurisdiction"
  cst_declaration_line ||--o{ cst_machine_stay : "declaration_line_id"
  cst_declaration_line ||--o{ cst_machine_stay : "export_line_id"
  cst_declaration_line ||--o{ cst_obligation_move : "line_id"
  cst_obligation_move ||--o{ cst_obligation_move : "reverses_id"
  cst_declaration_line ||--o{ cst_regime_move : "new_line_id"
  cst_declaration_line ||--o{ cst_regime_move : "source_line_id"
  cst_machine_stay ||--o{ cst_regime_move : "machine_id"
  goods_services_custody_release ||--o{ cst_regime_move : "release_id"
```

## Years, differences and settlements

```mermaid
erDiagram
  cst_reg_source ||--o{ cst_charge_rule : "source_id"
  cst_declaration_line ||--o{ cst_exposure : "line_id"
  cst_fiscal_year ||--o{ cst_exposure : "year_id"
  cst_yearly_line ||--o{ cst_exposure : "yearly_line_id"
  cst_yearly_report ||--o{ cst_exposure : "report_id"
  cst_exposure ||--o{ cst_exposure_answer : "exposure_id"
  cst_exposure ||--o{ cst_exposure_event : "exposure_id"
  cst_yearly_report ||--o{ cst_exposure_event : "report_id"
  cst_fiscal_year ||--o{ cst_fiscal_event : "year_id"
  cst_fiscal_year ||--o{ cst_fiscal_period : "year_id"
  users ||--o{ cst_fiscal_year : "responsible"
  cst_reg_source ||--o{ cst_netting_rule : "source_id"
  cst_norm ||--o{ cst_order_share : "norm_id"
  cst_declaration_line ||--o{ cst_order_share_line : "line_id"
  cst_order_share ||--o{ cst_order_share_line : "share_id"
  cst_charge_rule ||--o{ cst_settlement : "rule_id"
  cst_declaration_line ||--o{ cst_settlement : "line_id"
  cst_fiscal_year ||--o{ cst_settlement : "year_id"
  cst_yearly_report ||--o{ cst_settlement : "report_id"
  cst_settlement ||--o{ cst_settlement_amount : "settlement_id"
  cst_settlement ||--o{ cst_settlement_event : "settlement_id"
  cst_exposure ||--o{ cst_settlement_exposure : "exposure_id"
  cst_settlement ||--o{ cst_settlement_exposure : "settlement_id"
  cst_settlement ||--o{ cst_settlement_payment : "settlement_id"
  cst_fiscal_year ||--o{ cst_year_job : "year_id"
  cst_yearly_report ||--o{ cst_year_job : "report_id"
  cst_declaration_line ||--o{ cst_yearly_line : "line_id"
  cst_yearly_report ||--o{ cst_yearly_line : "report_id"
  cst_norm ||--o{ cst_yearly_order : "norm_id"
  cst_yearly_line ||--o{ cst_yearly_order : "yearly_line_id"
  cst_fiscal_year ||--o{ cst_yearly_report : "year_id"
  cst_yearly_report ||--o{ cst_yearly_step : "report_id"
```

## Landed cost and the books

```mermaid
erDiagram
  cst_books_file ||--o{ cst_books_entry : "file_id"
  cst_cost_adjustment ||--o{ cst_cost_adjustment : "reverses_id"
  cst_declaration_line ||--o{ cst_cost_adjustment : "line_id"
  cst_fx_rate ||--o{ cst_cost_adjustment : "fx_rate_id"
  cst_settlement ||--o{ cst_cost_adjustment : "settlement_id"
  cst_cost_adjustment ||--o{ cst_cost_adjustment_event : "adjustment_id"
  cst_cost_adjustment ||--o{ cst_cost_adjustment_lot : "adjustment_id"
  cst_cost_adjustment ||--o{ cst_cost_adjustment_part : "adjustment_id"
  cst_cost_adjustment ||--o{ cst_cost_job : "adjustment_id"
  cst_settlement ||--o{ cst_cost_job : "settlement_id"
  cst_cost_adjustment ||--o{ cst_finance_notice : "adjustment_id"
  cst_fx_entry ||--o{ cst_fx_entry : "reverses_id"
  cst_fx_rule ||--o{ cst_fx_entry : "rule_id"
  cst_settlement ||--o{ cst_fx_entry : "settlement_id"
```

## Origin and qualified zones

```mermaid
erDiagram
  cst_origin_proof ||--o{ cst_origin_answer : "proof_id"
  cst_origin_proof ||--o{ cst_origin_proof : "replaces_id"
  goods_services_origin_scheme ||--o{ cst_origin_proof : "scheme_code"
  md_cnt ||--o{ cst_origin_proof : "origin_country"
  cst_origin_proof ||--o{ cst_origin_proof_line : "proof_id"
  cst_origin_proof ||--o{ cst_origin_verification : "proof_id"
  cst_qiz_facility ||--o{ cst_qiz_address : "facility_id"
  cst_qiz_entry ||--o{ cst_qiz_check : "entry_id"
  cst_declaration_line ||--o{ cst_qiz_entry : "declaration_line_id"
  cst_qiz_address ||--o{ cst_qiz_entry : "address_id"
  cst_qiz_period ||--o{ cst_qiz_entry : "period_id"
  md_cur ||--o{ cst_qiz_entry : "currency"
  cst_qiz_entry ||--o{ cst_qiz_invoice : "entry_id"
  cst_qiz_facility ||--o{ cst_qiz_period : "facility_id"
  md_cur ||--o{ cst_qiz_period : "currency"
  cst_reg_source ||--o{ cst_qiz_rule : "source_id"
```

## Sources of law and exceptions

```mermaid
erDiagram
  cst_reg_source ||--o{ cst_evidence_gap : "source_id"
  cst_reg_source ||--o{ cst_reg_check : "source_id"
  md_cnt ||--o{ cst_reg_source : "jurisdiction"
  cst_reg_source ||--o{ cst_reg_source_version : "source_id"
  cst_rule_exception ||--o{ cst_rule_exception_event : "exception_id"
  cst_rule_exception ||--o{ cst_rule_exception_item : "exception_id"
```

## Links that are not foreign keys

- `goods_services.lot.declaration_line_id` leads from a lot to its import line.
- Goods are named by organization and item code, as in the whole app.
- A paper names its record by kind and id (`cst.claim_file`, `cst.paper`); the function that lists it checks that the record is there.
- An exception names its records the same way (`cst.rule_exception_item`).

Tables without a link to another one here, because they are settings, lists or messages: `ops.order_control`, `ops.approval_setting`, `ops.approval_notice`, `ops.approval_pass`, `cst.data_check`, `cst.declaration_source_event`, `cst.export_system_port`, `cst.compliance_setting`, `cst.tad_release_start`, `cst.trade_remedy`, `cst.tariff_version`, `cst.broker_mandate`, `cst.trade_programme`, `cst.customs_authorization`, `cst.last_day_notice`, `cst.obligation_treatment`, `cst.year_job_row`, `cst.qiz_product`.
