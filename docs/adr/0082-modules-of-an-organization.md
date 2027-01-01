# 0082. Every logistics module works alone, and Customs needs all four

- Status: Accepted
- Date: 2026-12-31

## Context

The owner asked on 30 December 2026 that every logistics module works separately, and that Customs cannot work without the four of them. Until then every organization had FIN, FOU, LIN and LOU, whatever it did, and only the compliance
modules had a switch. An organization that only imports still saw exports everywhere, and one without Customs waited in STEP 5 for a customs team that it does not have.

## Decision

- `public.organization_module_settings` holds the switch of all modules, also of FIN, FOU, LIN and LOU. `public.module_needs` says what a module needs: Customs needs the four, every other compliance module needs Customs and the four.
  `public.fn_org_module_on` is the only answer to "is it on": the module and everything it needs is on.
- The Logistics Manager of the organization, a Logistics Director of it or the Portal Super Admin switches. A module is switched on together with what it needs, after a question. A module that others need, or with open work, stays on:
  `ops.fn_module_open_work` lists that work, at most ten references of each kind. At least one logistics module stays on.
- A new shipping request of a module that is off is refused in the database (`ops.trg_shipment_module_on`), whichever way it comes. The switch and a new request take the same lock, so they never pass each other. What is there stays
  readable: an organization switch does not hide shipments, only the choice of a new one.
- Without Customs, Logistics finishes STEP 5: the day and the reference of the customs broker, with its paper when there is one (`ops.release_record`). The app opens no customs file and sends no notice to customs. When Customs is switched
  on later, the shipments that still wait get their customs file.
- A company in Egypt has an operating regime (`core.operating_regime`): mainland, free zone or economic zone, and in a zone also which one. `public.module_fit` says for each regime and activity which modules are core, conditional or
  outside. That is advice on the screen and forbids nothing.

## Consequences

A new module needs its lines in `public.module_needs` and, when it can have open work, in `ops.fn_module_open_work`. Organizations from before keep all four logistics modules. Their regime follows from the zone licence, and stays empty where
nothing says it. The switches of one user (`public.user_module_settings`) stay as they were, inside what the organization has.
