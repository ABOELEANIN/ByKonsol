# 0078. The Portal Super Admin approves everything that waits for a second person

- Status: Accepted
- Date: 2026-12-30

## Context

Many steps ask for two people: the one who prepared something cannot approve it ([ADR 0020](0020-approvals-that-can-be-trusted.md),
[ADR 0021](0021-shares-of-imports-are-approved.md), [ADR 0023](0023-work-roles.md), [ADR 0049](0049-who-approves.md)). The Portal Super Admin, who
prepares things for an organization during ACT AS, was stopped by the same rule. The owner decided: the Super Admin can approve anything.

## Decision

`ops.fn_super_decides()` says whether the person who is signed in is the Portal Super Admin, with the second step of the sign-in. It looks at the
person, not at the role of ACT AS, so it also holds while the Super Admin works as a Portal Admin, a Logistics Manager or an internal user. Every rule
of a second person asks it: `cst.fn_two_people`, `ops.fn_decide_right`, `ops.fn_may` for the level APPROVE, and the steps that have the rule written
in themselves. An organization with a Logistics Director does not need the director for it either.

For everybody else, Portal Admins included, nothing changes. Exceptions for unconfirmed rules, which always need another person, follow the same
decision. Three tables refused the same person with a check; a trigger (`ops.trg_second_person`) does it now, because a check cannot ask who is
signed in.

## Consequences

- The record stays true: who prepared and who approved are both written down, and they can be the same person.
- Only the second person is left out. A missing paper, a wrong state or an amount that does not fit still stops the step.
- An auditor who looks for two different people finds approvals of the Super Admin alone. They are found by comparing the two names.
- A new step with two people uses `cst.fn_two_people` or `ops.fn_decide_right`, or asks `ops.fn_super_decides()` itself.
