# 0048. Approvals go to the Logistics Director where there is one, else to the Logistics Manager

- Status: Accepted
- Date: 2026-12-27

## Context

Every manager of an organization could approve what waits on the page APPROVALS. The owner decided: approvals go directly to the Logistics Manager; in an organization with a
Logistics Director they go to the Director, and the Director can delegate them to the Logistics Manager in LD/LM Management. The rule counts for all approvals of that page.

## Decision

- **One place decides.** `ops.fn_may(area, 'APPROVE')`, which every approval already asks, now follows the rule, so the page APPROVALS and the page of each record agree.
- **With a Director** the Logistics Manager prepares and sees what waits, with the words "The Logistics Director approves this", until the Director delegates.
- **The delegation** is `director_organizations.lm_approves_since`, for one organization. It ends with the appointment of the Director. The Director keeps the right to approve too.
- **Without a Director** nothing changes, except that the Logistics Manager is told first; other managers are told only when there is no one else.
- **Work roles stay.** A person whose work role approves in an area was chosen for it and keeps that right.
- **Standing in.** Who stands in for a manager has the right this manager has now. Only the Director hands over the Director's approvals.

## Other ways looked at

- **Only the approvals of a shipment.** The owner chose all of them.

## Consequences

- With two people required, a Director who prepared something needs a second person: a delegation, a stand-in, a work role that approves, or a portal admin.
- Approving an external organization, a recipe or a step of a process is not on the page APPROVALS and keeps its own rules.
