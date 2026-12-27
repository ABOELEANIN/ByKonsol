# 0033. A letter of the Industrial Control Authority decides what temporary admission discharges

- Status: Accepted
- Date: 2026-12-27

## Context

Under temporary admission the guarantee stands for duty and VAT, and customs accepts use and waste only with a letter of the Industrial Control Authority.
The app discharged both by the recipe as soon as an export consumption was saved, and released a guarantee on the reference of customs alone. The accepted
figures (`cst.norm`, layer `ACCEPTED`) counted only in the yearly report.

## Decision

- **Only what the letter covers is discharged.** `cst.fn_tad_use` compares every export with the accepted figures in force for its product on the day of the
  export. No letter, or a material that is not in it, discharges nothing; above the figures the excess stays suspended. When an export used several
  imports, each bears its share of the excess.
- **The stock is not touched.** The goods are gone from custody all the same; only the money waits.
- **A release of a guarantee leaves what is still suspended** (`cst.fn_guarantee_stays`), in proportion where the guarantee covers a part or has another
  currency. A use without its import declaration cannot be compared and is not released.

## Other ways looked at

- **A warning only.** The owner chose the block.
- **The accepted figures instead of the recipe for the stock.** Then the stock in the books would differ from the stock in the store.

## Consequences

- An organization without letters sees more suspended duty than before, and needs guarantees for it, until the letters are entered.
- Other regimes and machinery are not compared with a letter.
- An export counts here from the day its consumption is saved, also before customs released it.
