# 0101. Temporary admission stays open until customs releases it

- Status: Accepted
- Date: 2027-01-01
- Changes: [0033](0033-a-letter-decides-what-temporary-admission-discharges.md) and [0035](0035-an-export-is-settled-as-a-whole.md)

## Context

An open balance of temporary admission went down as soon as the goods were exported and the letter of the Industrial Control Authority accepted what was used. Customs itself closes it later, on an application, and may leave out a part. The balance in the app was then lower than that of customs. The owner decided that only the paper of customs closes goods.

## Decision

- `cst.tad_application` is an application to customs with whole export declarations. A person sends it and enters its number and day. `cst.tad_application_line` keeps what was asked for each use of an import line, and what customs released of it.
- `cst.fn_tad_use` is the one place that says what is settled. The letter accepts a quantity (`letter`), an application has it (`submitted`), and customs releases it (`accepted`). The obligations, the guarantees, the reports and the waiting lists read only the last one.
- Two papers close goods: the release letter of customs, or its settlement report with the statement of the guarantee. Number, day and the paper itself are needed. Recording it needs the right to approve.
- Customs may release less than asked, with the reason. The rest stays open and can go into another application. The earlier rules stay: nothing without the letter of the industry, and an application takes an export declaration only as a whole.
- A use that customs has cannot be reversed before the application is withdrawn.
- `cst.tad_release_start` holds the moment from which this rule counts. What was used and accepted before it stays settled, so no balance moves when this release goes live.
- `cst.subcontract_move` follows material to a subcontractor and back. It never changes the customs balance; a day by which it has to be back is among the last days.
- The statement of the drawback is calculated from the exports, the claims and their money. It covers customs duty, not VAT.

## Consequences

The app does not send the application. An export without a declaration number cannot be settled, and the page says so. Nobody has confirmed yet that the release letter names quantities; if customs gives only the settlement report, the quantities are taken from there.
