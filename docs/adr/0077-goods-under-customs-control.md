# 0077. A customs file keeps the goods that no module counts

- Status: Accepted
- Date: 2026-12-30

## Context

For 18 of the 34 customs routes (warehouse, temporary storage, duty-free shop, temporary export, transit and others) the customs file (ADR 0074) was all there was. Customs still counts on these goods after the
release, but the app did not know how much was left, who took it over or which last day customs gave.

## Decision

- `cst.file_lot` keeps the goods a file puts under customs control. The quantity is fixed when customs releases the file.
- `cst.file_move` keeps what took goods out again: another customs file, arrival, sale, duty paid, or an end by customs, each with its proof. It is never changed; a wrong line is taken back by a new one.
- What is open is always the quantity less the movements that count. It is worked out, never stored.
- `cst.file_account` says for each route whether it opens goods, which routes take them and what else ends the control. Goods passed on into a warehouse, store or shop follow the rules of that place.
- A route that needs earlier goods cannot be released before it names them, and a file with open goods cannot be closed.
- Goods that leave a warehouse, store or shop later get a next file on the same shipment, so a file still never exists without one.
- Goods of a declaration from outside the app are written down once with its number and line.
- Nothing is worked out that no official text settles: no period, no duty, no conversion of units. The last day is typed from the paper of customs, and money shows "Pending verification".

## Other ways looked at

- **One ledger for all modules.** TAD, TMP, DRW and the zones have theirs, with money and rules of their own; moving them gains nothing now and could count goods twice.
- **The stock of the warehouse module.** It says where goods stand, not what is owed to customs for them.

## Consequences

- The routes with a module (LEDGER) stay as they are; the tab GOODS of their files points to it.
- The rules in `cst.file_account` come from the same public texts as the routes. No lawyer or broker has approved them; a correction is a migration.
- Guarantees and duty amounts of these routes are still open, until a reviewer confirms how they are worked out.
