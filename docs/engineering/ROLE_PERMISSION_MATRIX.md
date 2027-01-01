<!-- Made by `npm run docs:reference` from tests/db/roles. Do not edit by hand. -->

# Who may do what

Measured, not only intended: `npm run test:roles` signs in as each of the seven kinds of people and tries every line below in a
database made from the migrations, with invented organizations. The check of a pull request fails when an answer changes.
The people of another organization are tried by `npm run test:tenant`: they reach nothing.

## Work

62 things people do, tried on the records of one organization. Department Manager and Internal User work in Purchasing there.

### Orders

|                                                                                                  | Portal Super Admin | Logistics Manager | Department Manager | Internal User | External organization | Switched off | Without a department |
| ------------------------------------------------------------------------------------------------ | ------------------ | ----------------- | ------------------ | ------------- | --------------------- | ------------ | -------------------- |
| see the purchase orders of the organization                                                      | yes                | yes               | yes                | yes           |                       |              | yes                  |
| save a purchase order                                                                            | yes                | yes               | yes                | yes           |                       |              |                      |
| save a sales order (work of Sales)                                                               | yes                | yes               |                    |               |                       |              |                      |
| cancel a purchase order                                                                          | yes                | yes               | yes                | yes           |                       |              |                      |
| write in the order table past the functions                                                      |                    |                   |                    |               |                       |              |                      |
| choose how orders come in, in their own organization                                             | yes                | yes               |                    |               | yes                   |              |                      |
| choose how orders come in, in another organization                                               | yes                |                   |                    |               | yes                   |              |                      |
| choose how goods, bills, external organizations and locations come in, in their own organization | yes                | yes               |                    |               | yes                   |              |                      |
| choose how goods, bills, external organizations and locations come in, in another organization   | yes                |                   |                    |               | yes                   |              |                      |

### Shipments

|                                              | Portal Super Admin | Logistics Manager | Department Manager | Internal User | External organization | Switched off | Without a department |
| -------------------------------------------- | ------------------ | ----------------- | ------------------ | ------------- | --------------------- | ------------ | -------------------- |
| see a shipment                               | yes                | yes               | yes                | yes           |                       |              | yes                  |
| make a shipment                              | yes                | yes               | yes                | yes           |                       |              |                      |
| start a shipment                             | yes                | yes               | yes                | yes           |                       |              |                      |
| change a shipment                            | yes                | yes               | yes                | yes           |                       |              |                      |
| save the journey of a shipment               | yes                | yes               | yes                | yes           |                       |              |                      |
| save the courier of a shipment               | yes                | yes               | yes                | yes           |                       |              |                      |
| save the free days and storage of a shipment | yes                | yes               | yes                | yes           |                       |              |                      |
| delete a shipment                            | yes                |                   |                    |               |                       |              |                      |
| fill in a step of their department           | yes                | yes               | yes                | yes           |                       |              |                      |
| complete a step of their department          | yes                | yes               | yes                | yes           |                       |              |                      |
| approve a step of another department         | yes                | yes               |                    |               |                       |              |                      |
| complete a step past the functions           |                    |                   |                    |               |                       |              |                      |
| pause a shipment                             | yes                | yes               |                    |               |                       |              |                      |
| cancel a shipment                            | yes                | yes               |                    |               |                       |              |                      |
| skip a step                                  | yes                | yes               |                    |               |                       |              |                      |

### Contracts

|                                                            | Portal Super Admin | Logistics Manager | Department Manager | Internal User | External organization | Switched off | Without a department |
| ---------------------------------------------------------- | ------------------ | ----------------- | ------------------ | ------------- | --------------------- | ------------ | -------------------- |
| keep a contract with its prices, in their own organization | yes                | yes               |                    |               | yes                   |              |                      |

### Documents

|                    | Portal Super Admin | Logistics Manager | Department Manager | Internal User | External organization | Switched off | Without a department |
| ------------------ | ------------------ | ----------------- | ------------------ | ------------- | --------------------- | ------------ | -------------------- |
| see a document     | yes                | yes               | yes                | yes           |                       |              | yes                  |
| add a document     | yes                | yes               | yes                | yes           |                       |              |                      |
| approve a document | yes                | yes               |                    |               |                       |              |                      |
| delete a document  | yes                |                   |                    |               |                       |              |                      |

### Processes

|                                    | Portal Super Admin | Logistics Manager | Department Manager | Internal User | External organization | Switched off | Without a department |
| ---------------------------------- | ------------------ | ----------------- | ------------------ | ------------- | --------------------- | ------------ | -------------------- |
| publish a process                  | yes                |                   |                    |               |                       |              |                      |
| rename a process                   | yes                |                   |                    |               |                       |              |                      |
| give a step to a department        | yes                |                   |                    |               |                       |              |                      |
| assign a step                      | yes                |                   |                    |               |                       |              |                      |
| take a step away from a department | yes                |                   |                    |               |                       |              |                      |
| change the order of the phases     | yes                |                   |                    |               |                       |              |                      |

### Partners

|                       | Portal Super Admin | Logistics Manager | Department Manager | Internal User | External organization | Switched off | Without a department |
| --------------------- | ------------------ | ----------------- | ------------------ | ------------- | --------------------- | ------------ | -------------------- |
| ask for a new partner | yes                | yes               | yes                | yes           |                       |              |                      |
| approve a partner     | yes                | yes               |                    |               |                       |              |                      |

### People

|                                         | Portal Super Admin | Logistics Manager | Department Manager | Internal User | External organization | Switched off | Without a department |
| --------------------------------------- | ------------------ | ----------------- | ------------------ | ------------- | --------------------- | ------------ | -------------------- |
| see colleagues                          | yes                | yes               | yes                | yes           |                       |              | yes                  |
| choose who reports to whom              | yes                | yes               |                    |               |                       |              |                      |
| put a colleague in a department         | yes                | yes               |                    |               |                       |              |                      |
| remove a colleague                      | yes                | yes               |                    |               |                       |              |                      |
| make a colleague Super Admin            | yes                |                   |                    |               |                       |              |                      |
| change their own role                   | yes                |                   |                    |               |                       |              |                      |
| make themselves administrator           |                    |                   |                    |               |                       |              |                      |
| move themselves to another organization | yes                |                   |                    |               |                       |              |                      |
| put themselves in a department          |                    |                   |                    |               |                       |              |                      |
| change their own name                   | yes                | yes               | yes                | yes           | yes                   |              | yes                  |
| add a department                        | yes                | yes               |                    |               |                       |              |                      |

### Customs

|                                                          | Portal Super Admin | Logistics Manager | Department Manager | Internal User | External organization | Switched off | Without a department |
| -------------------------------------------------------- | ------------------ | ----------------- | ------------------ | ------------- | --------------------- | ------------ | -------------------- |
| see a declaration                                        | yes                | yes               | yes                | yes           |                       |              | yes                  |
| save an invoice                                          | yes                | yes               | yes                | yes           |                       |              |                      |
| save a declaration                                       |                    | yes               | yes                | yes           |                       |              |                      |
| delete a declaration                                     | yes                | yes               |                    |               |                       |              |                      |
| delete an invoice                                        | yes                | yes               |                    |               |                       |              |                      |
| switch the customs module off, in their own organization | yes                | yes               |                    |               | yes                   |              |                      |
| switch the customs module on, in another organization    | yes                |                   |                    |               | yes                   |              |                      |

### Organization

|                                          | Portal Super Admin | Logistics Manager | Department Manager | Internal User | External organization | Switched off | Without a department |
| ---------------------------------------- | ------------------ | ----------------- | ------------------ | ------------- | --------------------- | ------------ | -------------------- |
| switch mail off, in another organization | yes                |                   |                    |               | yes                   |              |                      |
| change its tax and register numbers      | yes                | yes               |                    |               |                       |              |                      |
| change its telephone number              | yes                | yes               |                    |               |                       |              |                      |
| choose what kind of organization it is   | yes                | yes               |                    |               |                       |              |                      |

### Platform

|                                          | Portal Super Admin | Logistics Manager | Department Manager | Internal User | External organization | Switched off | Without a department |
| ---------------------------------------- | ------------------ | ----------------- | ------------------ | ------------- | --------------------- | ------------ | -------------------- |
| change the public website                | yes                |                   |                    |               |                       |              |                      |
| read the error log                       | yes                |                   |                    |               |                       |              |                      |
| work as the manager of a portal customer | yes                |                   |                    |               |                       |              |                      |

## Tables

Who reaches rows of the organization in each table, straight, without a function: **S** Portal Super Admin, **L** Logistics Manager, **D** Department Manager, **I** Internal User, **X** External organization, **O** Switched off, **U** Without a department.
Empty: nobody.

| Table                                        | read    | add  | change | delete |
| -------------------------------------------- | ------- | ---- | ------ | ------ |
| act_as_log                                   | SL      |      |        |        |
| act_as_sessions                              | SL      |      |        |        |
| agent_email_outbox                           | L       |      |        |        |
| agent_email_threads                          | LDIU    |      |        |        |
| app_doc_section_i18n                         | SLDIXU  |      |        |        |
| app_doc_sections                             | SLDIXU  |      |        |        |
| app_docs                                     | SLDIXU  |      |        |        |
| app_error_log                                | S       |      |        |        |
| app_icons                                    | SLDIXOU | S    | S      | S      |
| audit.change_log                             | S       |      |        |        |
| audit.retention_log                          | S       |      |        |        |
| audit_log                                    | S       |      |        |        |
| bl_checks                                    | SLDIU   | SLDI | SLDI   | SL     |
| cities                                       | SLDIXOU | S    | S      | S      |
| contact_points                               | S       | S    | S      | S      |
| core.org_identifiers                         | SLDIU   | SL   | SL     | SL     |
| core.org_locations                           | SLDIU   | SL   | SL     | SL     |
| core.org_role                                | SLDIU   | S    | S      | S      |
| core.org_role_type                           | SLDIXOU | S    | S      | S      |
| core.org_tenant_link                         | SLDIU   |      |        |        |
| core.org_type                                | SLDIXOU |      |        |        |
| core.organization_partner_roles              | S       | S    | S      | S      |
| core.organization_partners                   | S       | S    | S      | S      |
| core.organizations                           | SLDIU   |      |        |        |
| core.partner_code_link                       | SLDIU   |      |        |        |
| core.sync_issue                              | S       |      |        |        |
| core.tax_id_formats                          | SLDIXOU | S    | S      | S      |
| cst.accepted_value                           | SL      |      |        |        |
| cst.acid                                     | SLDIU   | S    | SLDI   | SL     |
| cst.acid_exemption                           | SLDI    |      |        |        |
| cst.approval                                 | SL      |      |        |        |
| cst.authority_case                           | SL      |      |        |        |
| cst.authority_case_line                      | SL      |      |        |        |
| cst.authority_day                            | SLDIXOU |      |        |        |
| cst.authority_exempt                         | SL      |      |        |        |
| cst.authority_flow                           | SLDIXOU |      |        |        |
| cst.authority_scope                          | SLDIXOU |      |        |        |
| cst.authority_status                         | SLDIXOU |      |        |        |
| cst.authority_step                           | SL      |      |        |        |
| cst.authority_unit                           | SL      |      |        |        |
| cst.bom_use                                  | SL      |      |        |        |
| cst.books_entry                              | SL      |      |        |        |
| cst.books_file                               | SL      |      |        |        |
| cst.broker_mandate                           | SL      |      |        |        |
| cst.charge_rule                              | SL      |      |        |        |
| cst.claim                                    | SL      |      |        |        |
| cst.claim_event                              | SL      |      |        |        |
| cst.claim_file                               | SL      |      |        |        |
| cst.claim_line                               | SL      |      |        |        |
| cst.compliance_setting                       | SL      |      |        |        |
| cst.component_certificate                    | SL      |      |        |        |
| cst.component_line                           | SL      |      |        |        |
| cst.component_tax                            | SL      |      |        |        |
| cst.container_early                          | SL      |      |        |        |
| cst.cost_adjustment                          | SL      |      |        |        |
| cst.cost_adjustment_event                    | SL      |      |        |        |
| cst.cost_adjustment_lot                      | SL      |      |        |        |
| cst.cost_adjustment_part                     | SL      |      |        |        |
| cst.cost_job                                 | SL      |      |        |        |
| cst.custody_count                            | SL      |      |        |        |
| cst.custody_period                           | SL      |      |        |        |
| cst.customs_authorization                    | SL      |      |        |        |
| cst.customs_file                             | SL      |      |        |        |
| cst.customs_file_event                       | SL      |      |        |        |
| cst.customs_file_item                        | SL      |      |        |        |
| cst.customs_procedure                        | SLDIXOU |      |        |        |
| cst.customs_rule                             | SL      |      |        |        |
| cst.customs_rule_answer                      | SL      |      |        |        |
| cst.customs_rule_approval                    | SL      |      |        |        |
| cst.customs_rule_version                     | SL      |      |        |        |
| cst.customs_treatment                        | SLDIXOU |      |        |        |
| cst.data_check                               | SL      |      |        |        |
| cst.declaration                              | SLDIU   |      | SLDI   | SL     |
| cst.declaration_container                    | SL      |      |        |        |
| cst.declaration_correction                   | SLDIU   |      |        |        |
| cst.declaration_line                         | SLDIU   |      | SLDI   | SLDI   |
| cst.declaration_line_before                  | SLDIU   |      |        |        |
| cst.declaration_line_invoice                 | SLDIU   | SLDI | SLDI   | SLDI   |
| cst.declaration_news                         | SLDI    |      |        |        |
| cst.declaration_original                     | SLDIU   |      |        |        |
| cst.declaration_place_change                 | SLDIU   |      |        |        |
| cst.declaration_request                      | SLDIU   |      |        |        |
| cst.declaration_source                       | SLDIU   |      |        |        |
| cst.declaration_source_event                 | SLDIU   |      |        |        |
| cst.declaration_taken                        | SLDI    |      |        |        |
| cst.declaration_tax                          | SLDIU   | SLDI | SLDI   | SLDI   |
| cst.declaration_version                      | SL      |      |        |        |
| cst.dispute                                  | SL      |      |        |        |
| cst.dispute_step                             | SL      |      |        |        |
| cst.drawback_entitlement                     | SL      |      |        |        |
| cst.evidence_gap                             | SLX     |      |        |        |
| cst.export_receipt                           | SL      |      |        |        |
| cst.export_scenario                          | SLDIXOU |      |        |        |
| cst.export_system_port                       | SLDIXOU |      |        |        |
| cst.exposure                                 | SL      |      |        |        |
| cst.exposure_answer                          | SL      |      |        |        |
| cst.exposure_event                           | SL      |      |        |        |
| cst.ez_approval                              | SL      |      |        |        |
| cst.ez_certificate                           | SL      |      |        |        |
| cst.ez_certificate_line                      | SL      |      |        |        |
| cst.ez_certificate_tax                       | SL      |      |        |        |
| cst.ez_count                                 | SL      |      |        |        |
| cst.ez_entry                                 | SL      |      |        |        |
| cst.ez_entry_goods                           | SL      |      |        |        |
| cst.ez_fee                                   | SLX     |      |        |        |
| cst.ez_licence                               | SL      |      |        |        |
| cst.ez_licence_goods                         | SL      |      |        |        |
| cst.ez_move                                  | SL      |      |        |        |
| cst.ez_order                                 | SL      |      |        |        |
| cst.ez_outside                               | SL      |      |        |        |
| cst.ez_outside_move                          | SL      |      |        |        |
| cst.ez_period                                | SL      |      |        |        |
| cst.ez_valuation_rule                        | SLX     |      |        |        |
| cst.file_account                             | SLDIXOU |      |        |        |
| cst.file_fit                                 | SLDIXOU |      |        |        |
| cst.file_lot                                 | SL      |      |        |        |
| cst.file_move                                | SL      |      |        |        |
| cst.file_route                               | SLDIXOU |      |        |        |
| cst.file_step                                | SLDIXOU |      |        |        |
| cst.finance_notice                           | SL      |      |        |        |
| cst.finding                                  | SL      |      |        |        |
| cst.fiscal_event                             | SL      |      |        |        |
| cst.fiscal_period                            | SL      |      |        |        |
| cst.fiscal_year                              | SL      |      |        |        |
| cst.fx_entry                                 | SL      |      |        |        |
| cst.fx_rate                                  | SL      |      |        |        |
| cst.fx_rule                                  | SL      |      |        |        |
| cst.guarantee                                | SL      |      |        |        |
| cst.guarantee_move                           | SL      |      |        |        |
| cst.guarantee_request                        | SL      |      |        |        |
| cst.guarantee_statement                      | SL      |      |        |        |
| cst.hs_accepted                              | SLDI    |      |        |        |
| cst.hs_decision                              | SL      |      |        |        |
| cst.ida_capacity                             | SL      |      |        |        |
| cst.ida_content                              | SL      |      |        |        |
| cst.ida_content_line                         | SL      |      |        |        |
| cst.ida_event                                | SL      |      |        |        |
| cst.ida_licence                              | SL      |      |        |        |
| cst.ida_line                                 | SL      |      |        |        |
| cst.ida_need                                 | SL      |      |        |        |
| cst.ida_need_line                            | SL      |      |        |        |
| cst.ida_product                              | SL      |      |        |        |
| cst.ida_product_code                         | SL      |      |        |        |
| cst.ida_take                                 | SL      |      |        |        |
| cst.ida_take_move                            | SL      |      |        |        |
| cst.import_purpose                           | SLDIXOU |      |        |        |
| cst.inspection                               | SL      |      |        |        |
| cst.item_profile                             | SLDI    |      |        |        |
| cst.last_day_notice                          | SL      |      |        |        |
| cst.line_value                               | SL      |      |        |        |
| cst.line_value_part                          | SL      |      |        |        |
| cst.loss_kind                                | SLX     |      |        |        |
| cst.loss_treatment                           | SL      |      |        |        |
| cst.machine_extension                        | SL      |      |        |        |
| cst.machine_move                             | SL      |      |        |        |
| cst.machine_payment                          | SL      |      |        |        |
| cst.machine_rule                             | SLX     |      |        |        |
| cst.machine_stay                             | SL      |      |        |        |
| cst.making_move                              | SL      |      |        |        |
| cst.making_order                             | SL      |      |        |        |
| cst.netting_rule                             | SLX     |      |        |        |
| cst.norm                                     | SL      |      |        |        |
| cst.norm_dispute                             | SL      |      |        |        |
| cst.norm_dispute_event                       | SL      |      |        |        |
| cst.norm_line                                | SL      |      |        |        |
| cst.obligation_move                          | SL      |      |        |        |
| cst.obligation_treatment                     | SL      |      |        |        |
| cst.order_share                              | SL      |      |        |        |
| cst.order_share_line                         | SL      |      |        |        |
| cst.origin_answer                            | SL      |      |        |        |
| cst.origin_proof                             | SL      |      |        |        |
| cst.origin_proof_line                        | SL      |      |        |        |
| cst.origin_verification                      | SL      |      |        |        |
| cst.paper                                    | SL      |      |        |        |
| cst.permit                                   | SL      |      |        |        |
| cst.permit_authority                         | SLDIXOU |      |        |        |
| cst.permit_use                               | SL      |      |        |        |
| cst.place_setting                            | SLDIU   |      |        |        |
| cst.qiz_address                              | SL      |      |        |        |
| cst.qiz_check                                | SL      |      |        |        |
| cst.qiz_entry                                | SL      |      |        |        |
| cst.qiz_facility                             | SL      |      |        |        |
| cst.qiz_invoice                              | SL      |      |        |        |
| cst.qiz_period                               | SL      |      |        |        |
| cst.qiz_product                              | SL      |      |        |        |
| cst.qiz_rule                                 | SLX     |      |        |        |
| cst.quality_rejection                        | SL      |      |        |        |
| cst.refused_goods_rule                       | SLDIXOU |      |        |        |
| cst.reg_check                                | SLX     |      |        |        |
| cst.reg_source                               | SLX     |      |        |        |
| cst.reg_source_version                       | SLX     |      |        |        |
| cst.regime                                   | SLDIXOU |      |        |        |
| cst.regime_move                              | SL      |      |        |        |
| cst.regime_pair                              | SLX     |      |        |        |
| cst.rejection_settlement                     | SL      |      |        |        |
| cst.return_departure                         | SL      |      |        |        |
| cst.return_export                            | SL      |      |        |        |
| cst.rule_exception                           | SL      |      |        |        |
| cst.rule_exception_event                     | SL      |      |        |        |
| cst.rule_exception_item                      | SL      |      |        |        |
| cst.same_goods                               | SLDI    |      |        |        |
| cst.settlement                               | SL      |      |        |        |
| cst.settlement_amount                        | SL      |      |        |        |
| cst.settlement_event                         | SL      |      |        |        |
| cst.settlement_exposure                      | SL      |      |        |        |
| cst.settlement_payment                       | SL      |      |        |        |
| cst.shipment_authorization                   | SLDI    |      |        |        |
| cst.shipment_customs                         | SL      |      |        |        |
| cst.subcontract_move                         | SLDI    |      |        |        |
| cst.support_programme                        | SLX     |      |        |        |
| cst.support_rate                             | SLX     |      |        |        |
| cst.tad_application                          | SLDI    |      |        |        |
| cst.tad_application_export                   | SLDI    |      |        |        |
| cst.tad_application_line                     | SLDI    |      |        |        |
| cst.tariff_version                           | SLDIXOU |      |        |        |
| cst.tax_figure                               | SL      |      |        |        |
| cst.tax_payment                              | SL      |      |        |        |
| cst.tax_payment_line                         | SL      |      |        |        |
| cst.trade_programme                          | SLDIXOU |      |        |        |
| cst.trade_remedy                             | SLDIXOU |      |        |        |
| cst.trademark                                | SL      |      |        |        |
| cst.trademark_rate                           | SLX     |      |        |        |
| cst.transit                                  | SLDI    |      |        |        |
| cst.transit_step                             | SLDI    |      |        |        |
| cst.valuation                                | SL      |      |        |        |
| cst.valuation_rule                           | SLX     |      |        |        |
| cst.warehouse                                | SLDI    |      |        |        |
| cst.warehouse_count                          | SLDI    |      |        |        |
| cst.warehouse_count_line                     | SLDI    |      |        |        |
| cst.warehouse_stay                           | SLDI    |      |        |        |
| cst.year_job                                 | SL      |      |        |        |
| cst.yearly_line                              | SL      |      |        |        |
| cst.yearly_order                             | SL      |      |        |        |
| cst.yearly_report                            | SL      |      |        |        |
| cst.yearly_step                              | SL      |      |        |        |
| cst.zone_approval                            | SL      |      |        |        |
| cst.zone_entry                               | SL      |      |        |        |
| cst.zone_entry_goods                         | SL      |      |        |        |
| cst.zone_fee                                 | SLX     |      |        |        |
| cst.zone_licence                             | SL      |      |        |        |
| cst.zone_licence_goods                       | SL      |      |        |        |
| cst.zone_move                                | SL      |      |        |        |
| cst.zone_order                               | SL      |      |        |        |
| cst.zone_outside                             | SL      |      |        |        |
| cst.zone_outside_move                        | SL      |      |        |        |
| cst.zone_permit                              | SL      |      |        |        |
| cst.zone_procedure                           | SLDIXOU |      |        |        |
| data_quality_score                           | S       |      |        |        |
| departments                                  | SLDIU   | SL   | SL     |        |
| director_organizations                       | S       |      |        |        |
| document_types                               | SLDIU   | SL   | SL     | SL     |
| documents                                    | SLDIU   | SLDI | SL     | S      |
| effective_access                             | SLDIU   |      |        |        |
| form_records                                 | SLDIU   | S    | S      | S      |
| functions                                    | SLDIU   |      |        |        |
| goods_services.charge_type                   | SLDIU   | SL   | SL     | SL     |
| goods_services.conversion_cost               | SLDIU   | SL   | SL     | SL     |
| goods_services.cost_run                      | SLDIU   | SL   | SL     |        |
| goods_services.custody_release               | SLDIU   | SL   |        |        |
| goods_services.duty_rate                     | SLDIXOU | S    | S      | S      |
| goods_services.entitlement_claim             | SL      | SL   | SL     |        |
| goods_services.entitlement_claim_line        | SL      | SL   | SL     |        |
| goods_services.entitlement_scheme            | SLDIXOU | S    | S      | S      |
| goods_services.export_consumption            | SLDIU   | SL   |        |        |
| goods_services.export_consumption_alloc      | SLDIU   | SL   |        |        |
| goods_services.export_consumption_line       | SLDIU   | SL   |        |        |
| goods_services.goods_services                | SLDIU   | SL   | SL     | SL     |
| goods_services.goods_services_category       | SLDIU   | SL   | SL     | SL     |
| goods_services.goods_services_customer       | SLDIU   | SL   | SL     | SL     |
| goods_services.goods_services_file           | SLDIU   | SL   | SL     | SL     |
| goods_services.goods_services_manufacture    | SLDIU   | SL   | SL     | SL     |
| goods_services.goods_services_pack           | SLDIU   | SL   | SL     | SL     |
| goods_services.goods_services_service        | SLDIU   | SL   | SL     | SL     |
| goods_services.goods_services_site           | SLDIU   | SL   | SL     | SL     |
| goods_services.goods_services_status_history | SLDIU   | SL   | SL     |        |
| goods_services.goods_services_substitute     | SLDIU   | SL   | SL     | SL     |
| goods_services.goods_services_supplier       | SLDIU   | SL   | SL     | SL     |
| goods_services.goods_services_trade          | SLDIU   | SL   | SL     | SL     |
| goods_services.goods_services_type           | SLDIU   | SL   | SL     | SL     |
| goods_services.goods_services_uom_conversion | SLDIU   | SL   | SL     | SL     |
| goods_services.landed_allocation             | SLDIU   | SL   | SL     |        |
| goods_services.landed_charge                 | SLDIU   | SL   | SL     |        |
| goods_services.landed_run                    | SLDIU   | SL   | SL     |        |
| goods_services.lot                           | SLDIU   | SL   | SL     |        |
| goods_services.lot_consumption               | SLDIU   | SL   | SL     |        |
| goods_services.lot_container                 | SL      |      |        |        |
| goods_services.lot_entry                     | SLDI    |      |        |        |
| goods_services.lot_origin_history            | SLDIU   | SL   | SL     |        |
| goods_services.lot_packing                   | SL      |      |        |        |
| goods_services.lot_period_extension          | SLDIU   |      |        |        |
| goods_services.organization_duty_override    | SLDIU   | SL   | SL     | SL     |
| goods_services.organization_settings         | SLDIU   | SL   | SL     | SL     |
| goods_services.origin_determination          | SL      | SL   | SL     |        |
| goods_services.origin_group_country          | SLDIXOU | S    | S      | S      |
| goods_services.origin_rule                   | SLDIXOU | S    | S      | S      |
| goods_services.origin_scheme                 | SLDIXOU | S    | S      | S      |
| goods_services.price_list                    | SLDIU   | SL   | SL     | SL     |
| goods_services.purchase_price                | SLDIU   | SL   | SL     | SL     |
| goods_services.recipe                        | SLDIU   | SL   | SL     | SL     |
| goods_services.recipe_approval               | SLDIU   | SL   | SL     |        |
| goods_services.recipe_line                   | SLDIU   | SL   | SL     | SL     |
| goods_services.recipe_line_formula           | SLDIU   | SL   | SL     | SL     |
| goods_services.recipe_line_loss              | SLDIU   | SL   | SL     | SL     |
| goods_services.recipe_line_matrix            | SLDIU   | SL   | SL     | SL     |
| goods_services.recipe_line_rule              | SLDIU   | SL   | SL     | SL     |
| goods_services.recipe_line_variant_qty       | SLDIU   | SL   | SL     | SL     |
| goods_services.routing                       | SLDIU   | SL   | SL     | SL     |
| goods_services.routing_step                  | SLDIU   | SL   | SL     | SL     |
| goods_services.sales_price                   | SLDIU   | SL   | SL     | SL     |
| goods_services.scheme_loss_treatment         | SLDIU   | SL   | SL     | SL     |
| goods_services.serial                        | SLDIU   | SL   | SL     | SL     |
| goods_services.site                          | SLDIU   | SL   | SL     | SL     |
| goods_services.size_pack                     | SLDIU   | SL   | SL     | SL     |
| goods_services.size_pack_line                | SLDIU   | SL   | SL     | SL     |
| goods_services.standard_cost                 | SLDIU   | SL   | SL     |        |
| goods_services.stock_move                    | SLDIU   | SL   |        |        |
| goods_services.variant_axis                  | SLDIU   | SL   | SL     | SL     |
| goods_services.variant_scale                 | SLDIU   | SL   | SL     | SL     |
| goods_services.variant_scale_value           | SLDIU   | SL   | SL     | SL     |
| goods_services_xref                          | SLDIU   |      |        |        |
| grant_scopes                                 | SLDIU   | S    | S      | S      |
| intel.airports                               | SLDIXOU |      |        |        |
| intel.api_credentials                        | S       | S    | S      | S      |
| intel.api_endpoints                          | SLDIXOU | S    | S      | S      |
| intel.api_providers                          | SLDIXOU | S    | S      | S      |
| intel.api_sync_jobs                          | S       | S    | S      | S      |
| intel.api_usage_daily                        | S       |      |        |        |
| intel.api_usage_logs                         | S       |      |        |        |
| intel.aviation_data                          | SLDIXOU |      |        |        |
| intel.aviation_weather                       | SLDIXOU |      |        |        |
| intel.maritime_data                          | SLDIXOU |      |        |        |
| intel.track_points                           | SLDIU   |      |        |        |
| intel.watchlist                              | SLDIU   | SLDI | SLDI   | SLDI   |
| languages                                    | SLDIXOU | S    | S      | S      |
| map_places                                   | SL      |      |        |        |
| map_shipments                                | SL      | S    | S      | S      |
| map_sim_carriers                             | SL      |      |        |        |
| mdx_tables                                   | S       | S    | S      | S      |
| memberships                                  | SLDIU   | S    | S      | S      |
| modules                                      | SLDIXOU |      |        |        |
| nav_menu_nodes                               | SLDIXOU |      |        |        |
| nav_start_pages                              | SLDIXOU |      |        |        |
| ops.approval_decision                        | SL      |      |        |        |
| ops.approval_handover                        | SL      |      |        |        |
| ops.approval_notice                          | SL      |      |        |        |
| ops.approval_setting                         | SL      |      |        |        |
| ops.booking                                  | SLDI    |      |        |        |
| ops.booking_bill                             | SLDI    |      |        |        |
| ops.booking_loading                          | SLDI    |      |        |        |
| ops.charge                                   | SLDIU   | SLDI | SLDI   | SL     |
| ops.commercial_invoice                       | SLDIU   | SLDI | SLDI   | SL     |
| ops.commercial_invoice_line                  | SLDIU   | SLDI | SLDI   | SLDI   |
| ops.consignment_unit                         | SLDIU   | SLDI | SLDI   | SL     |
| ops.contract                                 | SLDI    | SL   | SL     | SL     |
| ops.contract_level                           | SL      |      |        |        |
| ops.contract_price                           | SL      |      |        |        |
| ops.field_alias                              | SLDIXOU |      |        |        |
| ops.field_dictionary                         | SLDIXOU |      |        |        |
| ops.freight_type                             | SLDIXOU |      |        |        |
| ops.leg                                      | SLDIU   | SLDI | SLDI   | SL     |
| ops.line_departure                           | SLDIU   |      |        |        |
| ops.load_equipment                           | SLDI    |      |        |        |
| ops.load_request                             | SLDI    |      |        |        |
| ops.made_for                                 | SL      |      |        |        |
| ops.milestone                                | SLDIU   | SLDI | SLDI   | SL     |
| ops.movement_incident                        | SLDIU   |      |        |        |
| ops.order_check                              | SLDIU   |      |        |        |
| ops.order_class                              | SLDIU   |      |        |        |
| ops.order_confirmation                       | SL      |      |        |        |
| ops.order_control                            | SLDIU   |      |        |        |
| ops.order_line_use                           | SLDIU   |      |        |        |
| ops.order_message                            | SLDIU   |      |        |        |
| ops.order_revision                           | SLDIU   |      |        |        |
| ops.organization_category                    | SLDI    |      |        |        |
| ops.packing_row                              | SL      |      |        |        |
| ops.party_route                              | SLDI    |      |        |        |
| ops.provider_mode                            | SLDI    |      |        |        |
| ops.return_note                              | SL      |      |        |        |
| ops.service_bill                             | SL      |      |        |        |
| ops.service_bill_event                       | SL      |      |        |        |
| ops.shipment_cargo                           | SLDIU   | SLDI | SLDI   | SL     |
| ops.shipment_file_event                      | SL      |      |        |        |
| ops.shipment_handover                        | SLDI    |      |        |        |
| ops.shipment_line                            | SLDIU   |      |        |        |
| ops.shipment_line_event                      | SLDIU   |      |        |        |
| ops.shipment_order                           | SLDIU   |      |        |        |
| ops.shipment_plan                            | SLDI    |      |        |        |
| ops.shipment_reference                       | SLDIU   | SLDI | SLDI   | SL     |
| ops.shipment_return                          | SLDI    |      |        |        |
| ops.shipment_service                         | SLDI    |      |        |        |
| ops.shipment_ucrd                            | SLDIU   |      |        |        |
| ops.tariff_line                              | SLDI    | SL   | SL     | SL     |
| ops.tariff_step                              | SLDI    | SL   | SL     | SL     |
| ops.tender                                   | SLDI    |      |        |        |
| ops.tender_carrier                           | SLDI    |      |        |        |
| ops.tender_comparison                        | SLDI    |      |        |        |
| ops.tender_provider                          | SLDI    |      |        |        |
| ops.tender_service                           | SLDI    |      |        |        |
| ops.tender_type                              | SLDI    |      |        |        |
| ops.warehouse_line                           | SLDI    |      |        |        |
| ops.warehouse_work                           | SLDI    |      |        |        |
| ops.work_right                               | SL      |      |        |        |
| ops.work_role                                | SLX     |      |        |        |
| ops.work_role_grant                          | SL      |      |        |        |
| order_import_profiles                        | SLDIU   | SL   | SL     | SL     |
| order_links                                  | SLDIU   |      |        |        |
| org_units                                    | SLDIU   | S    | S      | S      |
| organization_columns                         | SLDIU   | SL   | SL     |        |
| organization_connections                     | SLDIU   |      |        |        |
| organization_doc_settings                    | LDIU    |      |        |        |
| organization_document_types                  | SLDIU   |      |        |        |
| organization_mailboxes                       | L       |      |        |        |
| organization_module_settings                 | SLDIU   |      |        |        |
| organization_order_settings                  | SLDIU   |      |        |        |
| organization_party_departments               | SLDIU   | SL   | SL     | SL     |
| organization_signups                         | S       |      |        |        |
| organization_upgrade_requests                | SLDIU   |      |        |        |
| partner_contacts                             | S       | S    | S      | S      |
| partner_review_queue                         | S       | S    | S      | S      |
| permissions                                  | SLDIXOU | S    | S      | S      |
| phases                                       | SLDIU   | S    | S      |        |
| portal_invites                               | SL      | S    | S      | S      |
| portal_roles                                 | SLDIXOU | S    | S      | S      |
| purchase_order_lines                         | SLDIU   |      |        |        |
| purchase_orders                              | SLDIU   |      |        |        |
| quotations                                   | SLDIU   | SLDI | SLDI   | SL     |
| role_grants                                  | SLDIU   | S    | S      | S      |
| role_permissions                             | SLDIXOU | S    | S      | S      |
| role_terms                                   | S       | S    | S      | S      |
| sales_order_lines                            | SLDIU   |      |        |        |
| sales_orders                                 | SLDIU   |      |        |        |
| session_limits                               | S       |      |        |        |
| shipment_flow                                | SLDIU   |      |        |        |
| shipment_parties                             | SLDIU   |      |        |        |
| shipment_steps                               | SLDIU   |      |        |        |
| shipments                                    | SLDIU   | SLDI | SLDI   | S      |
| site_assistant_log                           | S       |      | S      |        |
| site_content                                 | SLDIXOU | S    | S      | S      |
| site_content_history                         | S       |      |        |        |
| step_assignments                             | SLDIU   | S    | S      | S      |
| step_dependencies                            | SLDIU   | S    | S      | S      |
| step_form_fields                             | SLDIU   | S    | S      | S      |
| step_receivers                               | SLDIU   | S    | S      | S      |
| steps                                        | SLDIU   | S    | S      |        |
| system_tools                                 | SLDIXOU | S    | S      | S      |
| templates                                    | SLDIU   | S    | S      |        |
| tenant_connections                           | SLDIU   |      |        |        |
| tenant_entities                              | SLDIU   | S    | S      | S      |
| tenants                                      | SLDIU   | S    | S      | S      |
| tool_runs                                    | SLDIU   | SLDI | SLDI   | SL     |
| ui_table_layout_defaults                     | SLDIXOU | S    | S      | S      |
| unit_types                                   | SLDIXOU | S    | S      | S      |
| user_departments                             | SLDIU   |      |        |        |
| user_module_settings                         | S       |      |        |        |
| user_whatsapp                                | S       |      |        |        |
| users                                        | SLDIU   |      |        |        |
| wa_messages                                  | SLDIU   |      |        |        |
| wecom_accounts                               | SLDIU   |      |        |        |
| wecom_contacts                               | SLDIU   |      |        |        |
| workflow_ai_recipients                       | SLDIU   | S    |        | S      |
| workflow_annotations                         | SLDIU   |      |        |        |
| workflow_edges                               | SLDIU   |      |        | S      |
| workflow_events                              | SLDIU   |      |        |        |
| workflow_knowledge                           | SLDIU   | S    | S      | S      |
| workflow_nodes                               | SLDIU   | S    | S      | S      |
| workflow_notifications                       | S       |      |        |        |
| workflow_run_edges                           | SLDIU   |      |        |        |
| workflow_schedules                           | SLDIU   |      |        |        |
| workflow_settings                            | SLDIXOU |      |        |        |
| workflow_snapshots                           | S       |      |        |        |

## Database functions that change records

75 functions changed a record of the organization for these people.

| Function                                                               | For    |
| ---------------------------------------------------------------------- | ------ |
| cst.fn_estimate_taxes(uuid,numeric)                                    | SLDI   |
| fn_act_as_manager_start(uuid)                                          | S      |
| fn_agent_email_take_over(uuid)                                         | L      |
| fn_ai_limit_set(uuid,numeric)                                          | S      |
| fn_app_change_note(text,text)                                          | S      |
| fn_cache_items(text)                                                   | SLDIXU |
| fn_carrier_modes_save(uuid,text[])                                     | S      |
| fn_company_profile_save(uuid,jsonb)                                    | SL     |
| fn_compliance_defect_save(jsonb)                                       | S      |
| fn_compliance_stop(uuid)                                               | S      |
| fn_connection_decide(uuid,boolean,text)                                | L      |
| fn_doc_settings_save(uuid,jsonb)                                       | L      |
| fn_email_link_shipments(uuid,uuid[])                                   | S      |
| fn_email_unlink_shipment(uuid,uuid)                                    | S      |
| fn_ez_rule_end(uuid,date)                                              | S      |
| fn_flow_save_point(uuid,text)                                          | S      |
| fn_flow_test_answer(uuid,uuid,text,jsonb,text)                         | S      |
| fn_function_save(uuid,text,uuid)                                       | SL     |
| fn_intel_set_all(boolean)                                              | S      |
| fn_item_xref_set(uuid,text,text)                                       | LDI    |
| fn_itemx_category_save(uuid,jsonb,boolean)                             | SL     |
| fn_itemx_file_remove(uuid,bigint)                                      | SL     |
| fn_itemx_price_remove(uuid,bigint)                                     | SL     |
| fn_itemx_routing_save(uuid,jsonb,boolean)                              | SL     |
| fn_itemx_scale_save(uuid,jsonb,boolean)                                | SL     |
| fn_layout_set_default(text,jsonb)                                      | S      |
| fn_layouts_reset_all()                                                 | S      |
| fn_learn_legal_add(text,text,text,date,date,text,text[],uuid[],text[]) | S      |
| fn_learn_legal_review(uuid,uuid,boolean)                               | S      |
| fn_lex_question_add(text,text)                                         | S      |
| fn_map_sample_remove()                                                 | S      |
| fn_my_profile_save(text,text)                                          | SLDIXU |
| fn_nav_menu_reset()                                                    | S      |
| fn_order_link_reject(uuid,text)                                        | LDI    |
| fn_order_source_save(jsonb)                                            | L      |
| fn_order_unlink(uuid)                                                  | LDI    |
| fn_org_category_save(uuid,text[])                                      | S      |
| fn_org_function_save(uuid,uuid,text,uuid,text,boolean)                 | SL     |
| fn_org_reorder(uuid,text,uuid[])                                       | SL     |
| fn_org_restore_defaults(uuid)                                          | SL     |
| fn_partner_list(uuid)                                                  | SLDIU  |
| fn_partner_list_v2(uuid)                                               | SLDIU  |
| fn_party_foreign_save(uuid,boolean)                                    | S      |
| fn_party_route_delete(uuid,uuid)                                       | S      |
| fn_password_changed()                                                  | LDIU   |
| fn_provider_driver_save(jsonb)                                         | LDI    |
| fn_provider_invoice_drop(uuid)                                         | L      |
| fn_provider_invoice_send(uuid,date)                                    | L      |
| fn_provider_job_answer(uuid,boolean,text)                              | LDI    |
| fn_provider_job_save(uuid,jsonb)                                       | LDI    |
| fn_provider_modes_save(uuid,text[])                                    | S      |
| fn_publish_site(text,jsonb)                                            | S      |
| fn_pv2_decide(uuid,boolean)                                            | S      |
| fn_pv2_save_partner(jsonb)                                             | S      |
| fn_reorder_phases(uuid,uuid[])                                         | S      |
| fn_reorder_steps(uuid,uuid[])                                          | S      |
| fn_run_cancel(uuid,text)                                               | SL     |
| fn_run_pause(uuid)                                                     | SL     |
| fn_run_rewind(uuid,uuid)                                               | SL     |
| fn_run_skip(uuid,uuid)                                                 | SL     |
| fn_session_admin_end(uuid)                                             | S      |
| fn_shipment_port_days_save(uuid,jsonb)                                 | SLDI   |
| fn_shipment_start(uuid)                                                | SLDI   |
| fn_submit_record(uuid,jsonb)                                           | SL     |
| fn_table_column_remove(uuid)                                           | L      |
| fn_template_create(uuid,uuid,text,text,uuid)                           | S      |
| fn_tender_cancel(uuid,uuid)                                            | SL     |
| fn_tr_audit_save12(text,jsonb,boolean)                                 | S      |
| fn_unassign_step(uuid)                                                 | S      |
| fn_upgrade_decide(uuid,boolean,text)                                   | S      |
| fn_upgrade_request(text)                                               | X      |
| fn_wecom_contact_save(uuid,text,uuid)                                  | SL     |
| fn_work_role_end(uuid,text)                                            | L      |
| fn_zone_rule_end(uuid,date)                                            | S      |
| goods_services.ensure_item_types(text)                                 | SL     |
