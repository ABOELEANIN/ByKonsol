# 0058. Every table sorts, and its columns are dragged to their width

- Status: Accepted
- Date: 2026-12-28

## Context

Some lists could be sorted, most tables could not. The width of a column could be changed, but the place to take it was a few pixels wide and nothing showed it. The owner asked that all tables
sort on each column, that the width is dragged on the table itself, and that the column settings have a font size.

## Decision

- `TableKit`, which already gives every table its column settings, sorts too. A click on the name of a column sorts up, a second one down, a third brings the order of the page back. The keys Enter and Space
  do the same. It sorts by what a person reads in the cell: dates as dates, amounts as amounts, empty cells last in both directions.
- The rows are put in order by style (`order`), because React owns them. A row that unfolds stays below its own row. Rows stay where they are while somebody types in one of them.
- A line stands between two column names. It is taken from nine pixels on each side and dragged; a drag is no click, so it never sorts.
- The column settings have the font size of the table, 9 to 22. A column of buttons is called ACTIONS there, a column of ticks SELECTION.
- Order, width and font size are kept for each person and table, with what was kept before.
- A list that comes in pages of 100 is sorted by the database, over all its pages: `public.fn_items_page_by` and `public.mdx_page_by`.

## Other ways looked at

- **Rewriting every table as one component.** More than a hundred tables would change at once, and the next one written by hand would not sort.
- **Moving the rows in the page.** React would no longer find them where it left them.

## Consequences

- On a phone a table is a stack of cards. The names to sort by stand above it when there are more than five rows.
- A table with joined column names, a printed paper and the body of an e-mail do not sort.
- On the screen of a screen reader the rows keep the order of the page; the header says how the table is sorted.
