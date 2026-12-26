# 0022. An unconfirmed rule needs an approved exception, and money keeps both currencies

- Status: Accepted
- Date: 2026-12-26

## Context

Two gaps let a wrong amount leave the program with a good conscience. A settlement on a rule that no official source confirms could be sent to
customs when somebody typed a note. And a settlement in another currency than the books could not be written in the books at all, while the check
against the books compared one total: 6,026 on the wrong accounts passed.

## Decision

**A note is not a permission.** `cst.fn_may_go_out` stands before every step that takes a settlement, a refund claim or a certificate of foreign
components to an authority. Without a confirmed official source it asks for an exception (`cst.rule_exception`): a legal basis, a reason, evidence, the
records it names, a last day, and another person who approves it. That person is never the one who prepared the exception or a record in it, also
where an organization works with one person elsewhere. An exception does not make the rule confirmed. A record that changes its rule loses it.

**The charge counts from the registration of the import.** Another first day needs a rule with a confirmed official source that was in force on the
day of registration (`cst.trg_settlement_start`). Nobody types the first day.

**Both amounts stay.** `cst.cost_adjustment` keeps the currency of customs and the currency of the books, the approved rate (`cst.fx_rate`), which way
round it was written, its day and source, and what rounding did. The rate is the one of the day in the books, or the last of the 7 days before it.
Without a rate nothing is prepared (`NO_RATE`), and it goes on by itself when the rate is approved. A reversal keeps the rate of what it takes back.

**The books are checked line by line.** `cst.fn_books_check` compares organization, currency, month, total, and the net amount on every account that
Finance set: above 0 on the debit side, below 0 on the credit side. An entry that was wrong is replaced by another number with a reason; every number
stays in the history.

## Consequences

- Finance has to set an account for every amount that is booked. Without it an entry cannot be checked.
- The other side of the entry (what is owed to customs) is the choice of Finance and is not checked.
- Exchange differences on a payment or a new rate are shown apart from the settlement (`cst.fn_fx_differences`). The program does not book them.
- A file of the books without the column ORGANIZATION counts for the organization that reads it in.
- Whether an exception holds before the authority is for the people who sign it. The program only makes sure that it exists.
