# 0030. An exchange difference is booked once, under a rule of Finance

- Status: Accepted
- Date: 2026-12-26

## Context

A settlement with customs is in the money of customs, the books are in another. Since release 38 both amounts and the approved rate are kept, and the
difference is shown. Which account takes it, on which day and from which amount on is a decision of an accountant. Booking it into the landed cost
would change what the goods cost because of a bank rate, and booking it twice is easy when a settlement is paid in parts.

## Decision

- **A rule comes first.** `cst.fx_rule` names the account of a loss, of a gain and of the other side, the day, the smallest amount and the paper of
  the accountant. Another person approves it. Without a rule for that day the difference stays pending. The app proposes no account.
- **One entry for one difference.** `cst.fx_entry` is prepared, approved, written in the books and checked against the books. The database refuses a
  second open entry for the same settlement and source. What was wrong is taken back by an entry of its own, never erased.
- **The landed cost is not touched**, and the first amounts stay as they were.
- **Finance answers for each amount of each import line.** The page CHECK AGAINST THE BOOKS compares the sum on an account, because the books show the
  sum only.

## Other ways looked at

- **Accounts filled in by the app.** That is the work of an accountant, and a wrong account looks as official as a right one.
- **A live connection to the accounting program.** There is no program to connect yet. Entries go out as a file and the books come in as a file.

## Consequences

- Until an accountant writes a rule nothing is booked. That is meant.
