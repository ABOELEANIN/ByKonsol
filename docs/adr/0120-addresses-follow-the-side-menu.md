# 0120. The address of a page is its place in the side menu

- Status: Accepted
- Date: 2027-01-01
- Changes: [0066](0066-every-card-starts-closed.md)

## Context

The owner asked that the address of a page matches the groups of the side menu, and moves with it when the Portal Super Admin moves the page on MENU LAYOUT. Old addresses are not kept.

## Decision

- An address is the groups of the menu and the name of the line: `/mycustoms/import-clearance/import-files`. The words are always the English names of the app or of the groups the Portal Super Admin made, so an address is the same in every language.
- The folders under `src/app` and the code keep their own short paths ("the page"). `src/features/navigation/lib/address.ts` turns a page into its address and back. The last name that the menu knows says which page an address means, so the middleware needs no database to open it.
- The layout of the signed-in pages compares the address of each page load with the menu as it is now. An address from before a page was moved, and every path of a folder, shows "This page could not be found" with 404.
- Links, buttons and redirects use `@/shared/lib/nav` and `@/infra/http/open`. The ESLint rule `local/own-address` refuses `next/link` and `next/navigation` for them. A whole page load that the app starts itself goes through `/open?to=<page>`, which leads to the address of that moment.
- A page without a line in the menu keeps its path. A Logistics Director has some pages in a group of his own, and both places hold.

## Consequences

Saved bookmarks and links in e-mails that were sent stop working after this change and after each move in the menu. The owner knows and agreed. A new page needs a line in the menu, or it keeps the path of its folder.
