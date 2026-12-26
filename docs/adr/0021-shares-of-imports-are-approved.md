# 0021. Which import may have which part of an order is approved, never worked out from its use

- Status: Accepted
- Date: 2026-12-26

## Context

The authority accepts one quantity of a material for a product. When the material of a production order came from several imports, the program shared
the accepted quantity out by what each import had given. That is a choice with money in it: the imports carry different duty, and nobody had approved
it. In the example of the owner (150 kg and 50 kg used, 180 kg accepted, duty 100 and 40 for each kg) the result is 2,000 or 1,700, depending on the
share.

## Decision

**A share is written down and approved.** `cst.order_share` and `cst.order_share_line` hold, for one finished order and one material, the accepted
quantity of each import line (or of a lot without an import), the way it was divided, the paper and what it is based on. There are two ways: LINES, a
quantity for each import that adds up to what is accepted, and PROPORTION, by weights that are written down. Rounding is to 6 places; what is left
over goes to the greatest weight and is kept in `residual`. A second person approves it on the document of the authority.

**Without it there is no result.** `cst.fn_year_orders` gives such an order the flag NO_SHARE and no accepted quantity, so neither too much nor too
little. The flag becomes a gap in the yearly report, an explanation does not answer it, and the report cannot be approved.

**It holds for what it was approved for.** When the accepted figures, the quantity made or the imports of the order change, the share does not count
any more and a new version is needed. Old versions stay to be read. A closed fiscal year takes no new shares.

## Consequences

- Orders with one import, and orders without any material under customs, are as before. Inside one import the lots are still divided by use.
- A report from before the share was approved is an old one, and a new version is asked for.
- Each import keeps the day it was registered on: the additional monthly charge of each part runs from its own day.
- An import that is named in the approval but gave nothing to the order cannot be written down; such an approval has to be settled with the
  authority first.
- The program does not know whether the authority allows a division in proportion. The document says so, and the second person answers for it.
