# 0035. An import is settled in parts, an export only as a whole

- Status: Accepted
- Date: 2026-12-27

## Context

Since [0033](0033-a-letter-decides-what-temporary-admission-discharges.md) each material of an export counted by itself. An export declaration with two
products, one of them without a letter, was settled for the other one. Customs does not settle an export declaration in parts.

## Decision

- **All or nothing by export declaration.** `cst.fn_tad_use` accepts nothing of a declaration while a material under temporary admission in any of its goods
  has no accepted figures, or while the export consumption is not saved for everything made that it declares.
- **What was used above the figures does not hold the rest.** It stays suspended by itself and becomes payable; the declaration is settled.
- **An import is settled in parts**, by what the settled exports used of each line. One import serves many exports, and each is settled on its own day.

## Other ways looked at

- **Holding the declaration also for the excess.** No letter would ever cover it, so the declaration could never be settled.

## Consequences

- One product without a letter keeps the duty and VAT of the whole declaration suspended. The page names the declaration and what it waits for.
- Bought goods that are exported unchanged need no consumption and hold nothing.
- A consumption that names no export declaration line counts by itself, as before.
