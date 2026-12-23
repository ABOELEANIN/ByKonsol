# Deploy lanes

How threads change the live database, the live app and the test site without waiting for anybody to pass messages along.
Decision: [ADR 0009](adr/0009-deploy-lanes.md). Code: `supabase/migrations/*_deploy_lanes.sql`.

| Lane   | Take it for                                                               | Runs beside    |
| ------ | ------------------------------------------------------------------------- | -------------- |
| `DB`   | any change to the live database: migrations, data fixes, translation rows | `PROD`, `TEST` |
| `PROD` | the production deploy of `main`                                           | `DB`, `TEST`   |
| `TEST` | building a branch and pointing https://bykonsol-test.vercel.app to it     | `DB`, `PROD`   |

One thread at a time in each lane. Reading, writing code, pull requests and preparing SQL need no lane.
The SQL below runs with the Supabase `execute_sql` tool on the live project. `<thread>` is your thread id (`cmsg_...`).

## Take, keep, release

```sql
select ops.fn_lane_take('DB', '<thread>', '<thread title>', '<what you will do>');        -- 20 minutes
select ops.fn_lane_take('DB', '<thread>', '<thread title>', '<what you will do>', 40);    -- longer, at most 60
select ops.fn_lane_keep('DB', '<thread>');                                                -- right before every step that changes something
select ops.fn_lane_release('DB', '<thread>', '<migration names, or deployment id and commit>');
select * from ops.v_deploy_lane order by lane, asked_at;                                  -- who works, who waits, what was done last
```

`fn_lane_take` answers with a `status`:

- **`yours`**: go, until the time in `until`.
- **`wait`**: you are in the queue, and `until` says when to ask again at the latest. Schedule a reminder and end the turn; do not
  poll. Whoever is before you sends you a message when your turn comes. Then ask again with the same call.
- **`backup`**: you are next, but a backup is needed first. You hold nothing while it runs. See below.

`fn_lane_keep` fails when the lane was lost, because the time ran out. Then stop and take it again.

`fn_lane_release` and `fn_backup_done` answer with `tell`: **send each of those threads one message** ("the DB lane is free, take it
now"). The first in the queue has 5 minutes, then the lane goes to whoever asks. Release as soon as the work is checked. Do not
hold a lane while you wait for a person. To leave the queue, call `fn_lane_release` too.

## Backup

One good backup serves everybody for 30 minutes, until a database change after it is finished. `fn_lane_take` checks this for `DB`
and `PROD`. When it answers `backup`:

1. `select ops.fn_backup_start('<thread>');` Go on only when it says `run it`.
2. Start the workflow: `gh api -X POST repos/ABOELEANIN/ByKonsol_BackUp/actions/workflows/db-backup.yml/dispatches -f ref=main`.
3. When it has finished: `select ops.fn_backup_done('<thread>', '<run id>', true);` with `false` when the conclusion is not `success`.
4. Take the lane again. You kept your place.

No database change starts while a backup runs. Only new rows that are easy to remove again, such as translations, may skip the
backup: `select ops.fn_lane_take('DB', '<thread>', '<title>', '<what>', 20, false);`

## Database change

1. Take `DB`. Write DDL with `set local lock_timeout = '3s';`.
2. `fn_lane_keep`, then `apply_migration` with the file's `<name>`, and check the result.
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

## When something is stuck

A lane frees itself when its time runs out, at most 60 minutes after it was last kept. A waiting thread that has not asked for 2 hours leaves the queue. A
backup counts as failed after 20 minutes. Nobody has to clean up.
