# Deploy lanes

How threads change the live database, the live app and the test site without waiting for anybody to pass messages along.
Decision: [ADR 0009](adr/0009-deploy-lanes.md). Code: `supabase/migrations/*_deploy_lanes*.sql`.

| Lane   | Take it for                                                               | Runs beside    |
| ------ | ------------------------------------------------------------------------- | -------------- |
| `DB`   | any change to the live database: migrations, data fixes, translation rows | `PROD`, `TEST` |
| `PROD` | the production deploy of `main`                                           | `DB`, `TEST`   |
| `TEST` | building a branch and pointing https://bykonsol-test.vercel.app to it     | `DB`, `PROD`   |

One thread at a time in each lane. Reading, writing code, pull requests and preparing SQL need no lane.
The SQL below runs with the Supabase `execute_sql` tool on the live project. `<thread>` is your thread id (`cmsg_...`).

## Take, keep, release

```sql
select ops.fn_lane_take('DB', '<thread>', '<thread title>', '<what you will do>');        -- 10 minutes, also when you ask for more
select ops.fn_lane_keep('DB', '<thread>');                                                -- right before every step that changes something
select ops.fn_lane_release('DB', '<thread>', '<migration names, or deployment id and commit>', 1); -- 1 = how often a person had to confirm
select * from ops.v_deploy_lane order by lane, asked_at;                                  -- who works, who waits, what was done last
```

`fn_lane_take` answers with a `status`:

- **`yours`**: go, until the time in `until`.
- **`wait`**: you are in the queue, and `until` says when to ask again at the latest. Schedule a reminder and end the turn; do not
  poll. Whoever is before you sends you a message when your turn comes. Then ask again with the same call.
- **`backup`**: you are next, but a backup is needed first. You hold nothing while it runs. See below.
- **`test`** (only `DB`): no passing run of this change on ByKONSOL-test is recorded. You are not in the queue. See below.

**A lane is free again 10 minutes after its holder last kept it.** A step that takes longer, such as a build, needs `fn_lane_keep`
on the way. `fn_lane_keep` fails when the lane was lost, because the time ran out. Then stop and take it again.

`fn_lane_release` and `fn_backup_done` answer with `tell`: **send each of those threads one message** ("the DB lane is free, take it
now"). The first in the queue has 5 minutes, then the lane goes to whoever asks. Release as soon as the work is checked. Do not
hold a lane while you wait for a person. To leave the queue, call `fn_lane_release` too.

## Test run before the database lane

The `DB` lane is only for a change that already worked on `ByKONSOL-test`. When it did, record it on the live project:

```sql
select ops.fn_test_record('<thread>', '<migration name>', '<what you ran and checked there>');         -- it passed
select ops.fn_test_record('<thread>', '<migration name>', '<what went wrong>', false);                 -- it failed
select ops.fn_lane_take('DB', '<thread>', '<thread title>', '<migration name>: <what you will do>');   -- name the same change
```

A passing run counts for 24 hours, for that thread and that change; the last run decides. Changed the SQL afterwards? Run it
there again and record it again. Several changes in one turn: record the bundle as one change. A correction of live data that the
test site does not have is tried there on made-up rows of the same kind.

## Backup

One good backup serves everybody for 3 hours: one per evening of work, and all changes after it use it. A change is taken back with
its own undo SQL; restoring the backup would also lose every other change made after it. `fn_lane_take` checks this for `DB` and `PROD`. When it answers `backup`:

1. `select ops.fn_backup_start('<thread>');` Go on only when it says `run it`.
2. Start the workflow: `gh api -X POST repos/ABOELEANIN/ByKonsol_BackUp/actions/workflows/db-backup.yml/dispatches -f ref=main`.
3. When it has finished: `select ops.fn_backup_done('<thread>', '<run id>', true);` with `false` when the conclusion is not `success`.
4. Take the lane again. You kept your place.

No database change starts while a backup runs. Only new rows that are easy to remove again, such as translations, may skip the
backup: `select ops.fn_lane_take('DB', '<thread>', '<title>', '<what>', 10, false);`

## Database change

1. Take `DB`. Write DDL with `set local lock_timeout = '3s';`.
2. `fn_lane_keep`, then `apply_migration` with the file's `<name>`, and check the result. When a person has to confirm it, put
   `select ops.fn_lane_keep('DB', '<thread>');` as the first line of the SQL you send (not in the file): a confirmation that comes
   after the lane was lost then changes nothing.
3. `select audit.fn_schema_fingerprint_take();`
4. Release with the migration names. Name the file in `supabase/migrations/` after the version that the live database gave it, and
   merge its pull request the same day: the nightly check compares both.

## Release train

A pull request merges to `main` when **its checks pass, the owner said "go live" for it, and its database change is live**. So
everything on `main` may go to production at any time, and one deploy ships all of it. A change that waits for "go live" stays on
its branch.

1. Merge your pull request. No lane is needed for that.
2. Take `PROD`. While you waited, another thread may have shipped your commit: look at the last `PROD` line of
   `ops.v_deploy_lane`. If `git merge-base --is-ancestor <your commit> <deployed commit>` succeeds, leave the queue; you are live.
3. Take the newest `main` with green checks, and list every commit since the deployed one.
4. `fn_lane_keep`, then deploy that commit with target `production`. Check that it is `READY` and that `/login` answers 200.
5. Release with the deployment id and the commit, and tell the threads whose changes were on the train.

If the deploy is broken, promote the previous deployment (its id is in `ops.deploy_lock.result`) and release.

## Test site

Take `TEST`, build the branch on top of the newest `main`, point the address to it, release with the branch and deployment id. The
last `TEST` line shows whose build is there. If the owner is still trying it out, ask that thread before you replace it.

The test site has its own database, `ByKONSOL-test`, with invented data only. A migration goes there first, in the `TEST` lane,
and to the live database after the go-live. The accounts and the rules are in
[tests/db/testsite/README.md](../tests/db/testsite/README.md).

## Report

```sql
select * from ops.fn_lane_report();               -- today so far
select * from ops.fn_lane_report('2026-12-23');   -- a day
select day, turns, ran_out, refused, waited_min, longest_wait_min, held_min, presses from ops.deploy_report order by day desc;
```

One line per turn: how long it waited, why, how long it held the lane, how often a person had to confirm, and the result. A day
runs from 6:00 to 6:00 in Cairo, so a night of work is one day. The job `deploy-lane-report` keeps each day in
`ops.deploy_report` just after it ends.

## When something is stuck

A lane frees itself 10 minutes after it was last kept. A waiting thread that has not asked for 2 hours leaves the queue. A
backup counts as failed after 20 minutes. Nobody has to clean up.
