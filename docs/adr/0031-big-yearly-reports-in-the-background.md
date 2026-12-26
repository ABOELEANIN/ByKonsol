# 0031. The yearly report of a big factory is made in the background

- Status: Accepted
- Date: 2026-12-26

## Context

The yearly report was made while the person waited. A page call ends after a few seconds on the live service, and a factory with thousands of
production orders needs longer. A report that is half written is worse than none.

## Decision

- **Up to 500 production orders the report is made at once.** Above that a job is written into `cst.year_job`; `cst.fn_year_work` takes one step a
  minute through pg_cron. Nothing outside the database is needed.
- **Two steps.** First the rows of the year are read into `cst.year_job_row`, then the report is written from them in one transaction. The report that
  counted before stays the one that counts until then.
- **A record that changes in between is seen**: the job compares a mark of the year before it writes and reads again. After three faults it stops and
  tells the person who asked.
- **BACKGROUND WORK** (`/customs/jobs`) shows what waits, failed or stands still, only to people with the right, and only of their organization.

## Other ways looked at

- **A server that works off a list.** One more service to pay and to watch.
- **Writing the report in pieces.** A reader could see half of a year.

## Consequences

- A big report is there after about three minutes, not at once.
- The rows that were read are erased when the job ends.
