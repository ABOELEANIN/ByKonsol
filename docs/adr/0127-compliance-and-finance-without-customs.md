# 0127. Compliance and finance modules work without Customs

- Status: Accepted
- Date: 2027-01-01
- Changes: [0082](0082-modules-of-an-organization.md), [0120](0120-four-groups-of-modules.md)

## Context

IDA, ICA, QIZ and COO (compliance) and LCM and EDF (finance) needed the module Customs (CST), because they read its declarations. An organization whose broker makes the declarations still has to claim export support, prove an origin or know its landed cost. The owner decided that these modules also work without Customs.

## Decision

- The six modules need only the four logistics modules (`public.module_needs`). The modules of the group CST still need Customs.
- **Exports.** Without Customs, Logistics records the release of an FOU already. Under it stands EXPORT DECLARATION: the number, currency and exchange rate, and the HS code and value of each line, as the released declaration says (`public.fn_export_record_save`). It needs the release and the UCRD number. It is kept as a row of `cst.declaration` with `typed = true`, so EDF, COO and QIZ read it like any other declaration. Nobody can write such a row past the function, the shipment does not take its customs status from it, and it is not changed here once Customs is on.
- **Imports.** IDA and LCM take the lots that came in with a GRN from a shipment (`cst.fn_ida_lots`, `goods_services.fn_lot_ship`). A part of an IDA approval is used by a lot instead of a line of a declaration (`cst.ida_take.lot_no`).
- **Duty.** LCM reads no duty without a declaration. It is a cost that the organization enters by hand, and the page says so.
- ICA works on production orders and lots and needs no replacement.
- Pages open by their own modules. Without Customs, GUARANTEES & CLAIMS shows what export support needs, CUSTODY shows export consumption and origin, and CUSTOMS SETTLEMENTS shows the exceptions that let a claim go out. Two lines of MYCUSTOMS stand in MYCOMPLIANCE.
- Nothing is switched on by itself, and EDF claims in work no longer keep Customs on.

## Consequences

An organization without Customs does not get: declarations and customs files with their steps, duty and VAT from the declaration, regimes, guarantees, drawback and refunds, settlements, the last days of customs, COMPLIANCE & DISPUTES and CUSTOMS FINANCE. It types the export figures itself, so they are as right as what is typed.

A new function of these six modules asks for its own module with `public.fn_need_module`, and names its modules when it calls `cst.fn_work_tenant`; without a name that function asks for Customs.
