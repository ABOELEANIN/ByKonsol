# 0023. Work roles open customs, quality and finance to the people who do the work

- Status: Accepted
- Date: 2026-12-26

## Context

Only the Logistics Manager of an organization could open the customs pages. An organization has one of them, so one person prepared and approved, or
the second person had to be switched off. A customs specialist, an accountant or an auditor could not work in the program at all.

## Decision

**A work role is something an internal user has, beside the role of the login.** `ops.work_role` holds twelve: customs specialist and manager, shipping
coordinator, purchasing officer, warehouse manager, manufacturing engineer, quality manager, industrial officer, finance accountant and manager,
internal auditor and external reviewer. The other two roles that the programme names exist already: the administrator of an organization is the
Logistics Manager, the administrator of the system is the portal admin.

**A role opens areas, to see, to prepare or to approve.** `ops.work_right` has the standard for everybody and what one organization chose instead. An
auditor or a reviewer never gets more than seeing, whatever is chosen. An external reviewer has a last day, one year at most.

**The database asks, not the page.** Every function of the customs modules asks for its area (`cst.fn_work_tenant`, `ops.fn_need_work`). The menu and the
pages only leave out what would be refused. A paper follows the area of its record.

**Who prepared does not approve.** Once somebody else in the organization can approve, the second person can not be switched off any more. A guarantee is
given back in two steps as well (`cst.guarantee_request`): one asks, another approves, and until then the money stays bound.

**The tables `public.role_grants` and `public.role_permissions` stay as they are.** They describe the login, not the work, and nothing reads them for customs.

## Consequences

- Without a work role an internal user sees nothing new. Managers and portal admins keep their rights.
- A role that begins later or has ended opens nothing. Giving, taking and choosing are in the history, and the person is told.
- Reminders and the page of approvals show each person only what they may decide.
- The rights are measured at every pull request (`tests/db/roles/rights.txt`, `70_work_roles.sql`).
