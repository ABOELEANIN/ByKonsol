# 0130. MY ACCOUNT SETTINGS holds the cards of the person

- Status: Accepted
- Date: 2027-01-01
- Changes: [0128](0128-one-card-for-each-kind-of-setting.md), [0123](0123-page-addresses-follow-the-side-menu.md)

## Context

The owner wants ACCOUNT SETTINGS to read MY ACCOUNT SETTINGS, with TIME ZONE, APPEARANCE, USER MODULE and DOCUMENT SETTINGS nested in it, each shown only when it is ticked there. The page DOCUMENT SETTINGS must not be in the side menu: the link in its card opens it.

## Decision

- The ticks belong to the person, not to the organization, and start on. A tick hides the card and changes none of its settings. They are kept in the person's own row of `public.ui_table_layouts` (`_settings`), like the look of the app, so no table was added.
- A tick shows only to who may see its card. E-mail, user ID, last sign-in, MY PROFILE and TWO-STEP SIGN-IN always show.
- The switch of the organization for its documents stays inside DOCUMENT SETTINGS.
- DOCUMENT SETTINGS has no line in the menu. `UNDER` in `visibleMenu.ts` lists such pages with the page they open from. A saved menu layout cannot bring the line back. The address stands under that page, `/settings/all-settings/document-settings`, and follows it when it moves; the line of that page is lit.
- Every Logistics Manager sees the card with OPEN DOCUMENT SETTINGS while the page is on, also one who may not use the switch. The page has a link back to its card.

## Consequences

Somebody who takes away the tick of DOCUMENT SETTINGS has to tick it again to reach the page from there; a line beside the tick says so. A new card about the person goes into MY ACCOUNT SETTINGS and gets a tick.
