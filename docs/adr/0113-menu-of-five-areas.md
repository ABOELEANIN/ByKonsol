# 0113. The menu has five areas, and a line can open one part of a page

- Status: Accepted
- Date: 2027-01-01
- Changes: [0107](0107-goeic-and-ntra.md), [0111](0111-customs-finance.md)

## Context

The owner gave the menu five areas with groups inside: SHARED DATA, MYLOGISTICS, MYCUSTOMS, MYCOMPLIANCE and MYFINANCES. Some of his lines are a part of a page and no page of their own, such as the imports of CUSTOMS FILES or the tab TEMPORARY ADMISSION. Three of his sixteen triggers had no reminder yet.

## Decision

- An area is a group of `sidebarNav.tsx`, and its groups name it as `parent`. Keys of older groups stay where the group stays, so a saved menu layout still finds them.
- A line for one part of a page is its address with the part behind the "?", in `menuViews.ts`. The page reads it, and writes it back when a person changes the flow or the tab. The menu marks the longest address that fits.
- A line follows the module it belongs to (`PAGE_MODULES`), and not only its page. A group without a line and an area without a group do not show.
- SPECIAL PROCEDURES holds seven lines, one for each procedure. No other group has more than six.
- The group of organizations, goods and places is called SHARED DATA for everybody.
- `public.fn_open_steps` also names an assessment to be paid, an invoice that no draft declaration uses, and a released import of the last 90 days without a cost. A person does each step.

## Consequences

A new module needs one line in the group it belongs to and one in `PAGE_MODULES`. A page that gets a line for one of its parts has to read that part from its address.
