# 0053. An external organization becomes a Portal Customer in four steps

- Status: Accepted
- Date: 2026-12-28

## Context

The upgrade was one button. Afterwards the Portal Admin had to find out alone that the organization still needed a Logistics Manager and its modules, and that the Portal Customers
that list it had asked it for a connection. No page showed those requests, so nobody could answer them, and the organization no longer saw the orders it saw before.

## Decision

- One window with four steps: the upgrade, the Logistics Manager, the modules, the connections. Only the first step changes the kind of organization. The others can wait:
  CONTINUE SETUP opens the window again while there is no Logistics Manager.
- APPROVE of an upgrade request opens the same window, and `public.fn_make_portal_company` answers the open request.
- The page `/connections` belongs to the Logistics Manager. A Portal Admin answers by acting as that manager, so the log keeps who did it.
- The manager gets a message when requests wait, also when the manager is chosen after the upgrade. The other organization gets one when it is answered.
- An organization has a temporary Tax ID when `core.org_tax` knows none. The status UNREGISTERED says nothing about it.

## Consequences

- A Portal Admin only sees the modules in step 3: the switches still belong to the Logistics Manager and the Portal Super Admin.
- Until a connection is accepted the two organizations do not see each other's orders. The window says so before the upgrade.
