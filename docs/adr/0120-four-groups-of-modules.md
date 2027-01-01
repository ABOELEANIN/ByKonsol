# 0120. The modules stand in four groups

- Status: Accepted
- Date: 2027-01-01
- Changes: [0082](0082-modules-of-an-organization.md)

## Context

The app showed two groups: LOGISTICS MODULES and COMPLIANCE MODULES, the second with Customs and eighteen others. The owner split the second one into customs, compliance and finance.

## Decision

- LOG, logistics: FOU, FIN, LOU, LIN.
- CST, customs: FNL, TAD, DRW, FZN, EZN, TMP, BWH, TRN, EXF, EXT, REX, RIM.
- CMP, compliance: IDA, ICA, QIZ, COO.
- FNC, finance: LCM, EDF.
- `src/shared/lib/moduleGroups.ts` is the only place that says which module stands in which group, and in which order. The side menu, the settings of the organization and of each user, the registration form, the customs file and ICON LIBRARY read it.
- ALL SETTINGS has a card for each group, with the switches of its own modules. They take the place of COMPLIANCE SETTINGS.
- CMP and FNC are groups and no modules: they have no switch and no row in `public.modules`. Their badges open COMPLIANCE & DISPUTES and CUSTOMS FINANCE.
- What a module needs does not change (`public.module_needs`): all of them need Customs, and Customs needs the four logistics modules.

## Consequences

A new module gets its group in `moduleGroups.ts`; without one it stands last under CUSTOMS MODULES. The column `family` of `public.modules` still says COMPLIANCE for all nineteen, because it tells the modules with a switch under Customs from the kinds of shipment.
