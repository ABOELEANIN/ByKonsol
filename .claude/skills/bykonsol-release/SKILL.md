---
name: bykonsol-release
description: The one routine for bringing a ByKonsol change to the test site and live - branch, checks, 12 languages, lanes, backup, migration, deploy, change note, report. Use before any pull request, merge, SQL on the test or live database, test build or production deploy.
---

# ByKonsol release

Follow the steps in order and skip those that do not apply. Details and the reasons are in `docs/deploy-lanes.md` and
`CONTRIBUTING.md`; if this text differs from them, they win, and correct it here. A newer word of the owner wins over all of them.

`<T>` is your thread id (`cmsg_...`), never the title. `ops.*` functions run on the live project with the Supabase `execute_sql` tool.

## Which steps

| Change                             | Steps                      |
| ---------------------------------- | -------------------------- |
| Text or files outside the app only | 1, 2, 3, 6 (merge), 9      |
| App, no database change            | 1, 2, 3, 4, 6 (merge), 7-9 |
| App with a migration               | all                        |
| Rows on the live database only     | 1, 5, 6 (other SQL), 8, 9  |

## 1. Plan first

- Write the steps with minutes, and the expected finish in Cairo time. Say what runs side by side (code, checks, test build; the
  lanes `DB`, `PROD` and `TEST`) and what must wait (live database changes, one at a time).
- Prepare everything before taking a lane. Never hold a lane while you wait for a person, a check or a build of somebody else.
- The owner gave a standing "go live" for all threads on 23 December 2026. It is the "go live" the other documents ask for: when the checks and the test pass, go on to the next step without asking. Ask only before
  spending money or upgrading a plan, or when the goal itself would change.

## 2. Make the change

- Branch from the newest `main`: `claude/<topic>`. Commits: `type(area): what changed`.
- **12 languages.** English is the key in the code. Every new text goes into all 11 files of `src/infra/i18n/dict/`
  (ar, tr, fr, es, zh-CN, de, hi, pt, ja, ru, ko). One whole sentence per key, with `{n}` or `{a}` for the changing part. A new list
  field that people read also goes into `public.text_fields()`. `npm run i18n:check` must show 0 missing.
- **Migration.** `supabase/migrations/<UTC time as YYYYMMDDHHMMSS>_<name>.sql`, no `begin` or `commit`, first line
  `set local lock_timeout = '3s';` when it changes an existing table. A new table gets row level security, a policy and change history.
- **Change note.** One plain English row per change, the key fact first. The documentation in the app is updated from it every night:

  ```sql
  select public.fn_app_change_note('<area>', '<what changed, who uses it, on which page>');
  ```

  Put it at the end of the migration. Without a migration, see step 8. Add a line to `CHANGELOG.md` when a user notices the change.

- **Public repository.** No customer data, names of people, ID or tax numbers, passwords, keys, preview addresses or open security
  risks in files, commits, pull requests or logs. Demo data and corrections of live rows stay out of it too.

## 3. Pull request

Run the list "Before you open a pull request" in `CONTRIBUTING.md`, fill in the template and open it. Checks take 4 to 8 minutes. After
a failure, run again only what failed. Every merge into `main` can make the checks of other pull requests run again, so merge one at a
time in the planned order.

## 4. Test site

1. `select ops.fn_lane_take('TEST', '<T>', '<thread title>', '<branch>: <what>');`
2. Migration first: `npm run db:sql -- test <file> --migration`. Check what it did.
3. Build the branch on top of the newest `main` and point https://bykonsol-test.vercel.app to it. Never share another test address.
4. Look at the changed pages, also in Arabic (right to left) and on a phone.
5. `select ops.fn_lane_release('TEST', '<T>', '<branch, deployment id>');` and send one message to each thread in `tell`.

## 5. Backup: one per evening run

One good backup serves every change and deploy of all threads for 3 hours. Do not make one for each change. When
`fn_lane_take` answers `backup`, and only then:

```bash
# 1. select ops.fn_backup_start('<T>');            go on only when it says: run it
gh api -X POST repos/ABOELEANIN/ByKonsol_BackUp/actions/workflows/db-backup.yml/dispatches -f ref=main
# 2. when the run has finished, about 3 minutes:   select ops.fn_backup_done('<T>', '<run id>', true);   (false if it failed)
# 3. take the lane again; you kept your place
```

A change that only adds passes `10, false` as the last two arguments of `fn_lane_take` and needs none. One bad change is taken back with its own undo
SQL, not by restoring the backup.

## 6. Live database

1. `npm run db:check -- <file>` says: adds only, rewrites data, or deletes data. Rewriting and deleting need the fresh backup.
2. Record the test run, then ask for the lane with the same name in the text:

   ```sql
   select ops.fn_test_record('<T>', '<migration name>', '<what you checked on ByKONSOL-test>');
   select ops.fn_lane_take('DB', '<T>', '<thread title>', '<migration name>: <what>');
   ```

   | Answer   | Do                                                                               |
   | -------- | -------------------------------------------------------------------------------- |
   | `yours`  | Go. You have 10 minutes; `ops.fn_lane_keep('DB', '<T>')` before every step       |
   | `wait`   | Set a reminder for the time in `until`, end the turn, ask again then. No polling |
   | `backup` | Step 5, then ask again                                                           |
   | `test`   | Record the test run first; you are not in the queue                              |

3. Only when it is `yours` and the checks are green: merge the pull request, and at once start the workflow (several files in order,
   separated by spaces):

   ```bash
   gh api -X POST repos/ABOELEANIN/ByKonsol_BackUp/actions/workflows/db-change.yml/dispatches -f ref=main \
     -f 'inputs[files]=<file> <file>' -f 'inputs[thread]=<T>'
   ```

4. Check the run, then the result with a `select`. Release: `select ops.fn_lane_release('DB', '<T>', '<migration names>');` and message
   the threads in `tell`.

**Merge without a migration:** no lane; merge when the checks are green.

**Other SQL** (rows that may not be public): `npm run db:sql -- live <file> --thread <T>` while you hold `DB`; keep the file out of the
repository. Before a delete, select and count the rows, and delete only what the task asks for.

## 7. Production

1. `select ops.fn_lane_take('PROD', '<T>', '<thread title>', 'deploy main');`
2. Look at the last `PROD` line of `ops.v_deploy_lane`. If your commit is already in the deployed one, release: you are live.
3. Take the newest `main` with green checks. Every new file in `supabase/migrations` since the deployed commit must already be live
   (`supabase_migrations.schema_migrations`). **Never deploy the app before its migration.**
4. `fn_lane_keep`, deploy that commit with target `production`, wait for `READY`, and open https://mylogistics.bykonsol.app/login.
5. Release with the deployment id and commit. Tell the threads whose changes were on board.

Broken? Promote the previous deployment first, release, then look for the cause.

## 8. Change note without a migration

Write the `select public.fn_app_change_note(...)` line in a file outside the repository. Run it on the test site and record that with `ops.fn_test_record`, take `DB` with `10, false` at the end, run it
with `npm run db:sql -- live <file> --thread <T>`, release. Join it to other work on the live database when there is some.

## 9. Record and report

- Save to project memory in the same turn: what is live, deployment id and commit, decisions; correct lines that became wrong.
- Tell the owner the result first, in one or two plain sentences, with the **full address** of every page to look at, such as
  https://mylogistics.bykonsol.app/settings, never only the start page, and a link to the pull request. Times are Cairo time.
- Name tables as `schema.table`. Say "organization", "External Organization", "Portal Customer", "Goods & Services" and "mainland".
- When a promised time moves, say so before it passes. Do not resolve the thread until the owner says "mark resolved".
