# 0015. One application made of modules (modular monolith)

- Status: Accepted
- Date: 2026-12-23 (written down now; one application from the start, divided into enforced modules since ADR 0002)

## Context

ADRs 0002, 0003, 0006 and 0008 each describe a part of the structure. None of them named the approach, gave the reasons for it or said
what else could have been chosen. What shapes the choice:

- The business areas are closely linked. A purchase order becomes a shipment, which runs a flow, needs customs papers, uses the goods
  master and moves a pin on the map. One action often changes several areas and must succeed or fail as a whole.
- The product is young and changes daily. The borders between areas still move.
- One owner and a small team (people and AI threads) build and run it. Nobody is on call for a fleet of services.
- Every rule on who sees what is kept in one place, the database ([ADR 0003](0003-database-enforces-access.md)).
- Running costs have to stay low.

## Decision

ByKonsol is a **modular monolith**: one repository, one Next.js application, one PostgreSQL database and one production deploy,
divided inside into business modules with borders that are checked by a machine.

- **Modules in the code:** `src/features/<area>`, 23 areas on this date. A module is used only through its root files; its subfolders
  are private ([ADR 0002](0002-feature-folders.md)). Circular imports are refused.
- **Data:** only the `data/` folder of a module talks to the database ([ADR 0006](0006-data-access.md)). Tables are grouped in schemas by
  subject (`core`, `md`, `goods_services`, `cst`, `ops`, `intel`, `audit`, `public`).
- **Between modules:** a plain function call, or one database transaction when several areas change together.

"Monolith" is about how the app is built and released, not about where it runs. Vercel runs the same single build as serverless
functions, so it still scales with the number of requests. Slow or repeated work (e-mail sync, translations, notifications) already runs
in the background from scheduled jobs and queue tables in the same database. Two small pieces run apart because they have to: the
converter for old Excel files needs Python (`api/xls2csv.py`), and the outage e-mail must work when the app does not
(`supabase/functions/outage-mail`).

## Options compared

| Question                        | Modular monolith (chosen)    | Classic monolith, no borders | Microservices                       | Monorepo with packages              | Event-driven, separate functions   |
| ------------------------------- | ---------------------------- | ---------------------------- | ----------------------------------- | ----------------------------------- | ---------------------------------- |
| What is released                | One app                      | One app                      | Each service by itself              | One or several apps                 | Each function by itself            |
| Borders between areas           | Lint rules, checked in CI    | None                         | Network and separate databases      | Package exports and dependencies    | Message formats                    |
| A change across areas           | One pull request, one deploy | One, but side effects hide   | Several releases in the right order | One pull request, versions to align | Several functions and messages     |
| Data that must agree            | One transaction              | One transaction              | Sagas, agrees later                 | One transaction if one database     | Agrees later, repeats to handle    |
| Finding a fault                 | One log, one stack trace     | One log, tangled code        | Tracing across services             | As the app inside it                | Hard: the path is spread out       |
| Cost and work to run            | Low                          | Low                          | High                                | Low, plus build tooling             | Low when idle, more parts to watch |
| Scaling one area alone          | No                           | No                           | Yes                                 | Only if it is its own app           | Yes                                |
| One faulty area can hurt others | Yes                          | Yes                          | Less                                | As the app inside it                | Less                               |
| Fits best                       | Small team, linked areas     | A small or short-lived tool  | Many teams with stable borders      | Several apps sharing code           | Spikes and independent reactions   |

Why not the others, today:

- **Classic monolith:** just as simple to run, but the code tangles as it grows. ADR 0002 was written because that had begun.
- **Microservices:** they pay off when several teams need to release separately. Here they would turn function calls into network calls,
  split transactions, and spread the access rules over many databases.
- **Monorepo with packages:** the closest alternative. It helps when several apps share code. With one app, the lint rules give the same
  borders without package versions and extra build steps. It is the natural next step if a second app appears.
- **Event-driven:** good for work that may happen later, and used in that form for background jobs. As the main structure it would make
  an order and its shipment disagree for a while, and every handler would have to cope with repeated messages.

## Consequences

Easier: one change to several areas ships together, data stays consistent, one place to look for a fault, one application to run, one set of access
rules, and a module can still be taken out later because its entry points are known.

Harder, and accepted:

- Every release ships the whole app, and a serious fault or a slow query can affect all areas. Pull request checks, the release train and
  the rollback by deployment ([ADR 0009](0009-deploy-lanes.md)) reduce this.
- The database is shared. The code borders do not stop a database function from reading a table of another area.
- Borders hold only while CI enforces them. Do not switch a border rule off to get a change through.

Look at this decision again, for one module and not for the whole app, when at least one of these is true and measured:

1. A module needs far more computing power than the rest, or slows the others down.
2. Separate teams own separate modules and wait for each other to release.
3. A module needs another language or runtime, or must keep working when the app is down.
4. A portal customer or a law requires a module or its data to run somewhere else.
5. A second app needs the same code: move to a monorepo with packages first.

Further reading: [Microservices vs. monolith for SaaS](https://vercel.com/i/microservices-vs-monolith-saas) and
[Event-driven architecture](https://vercel.com/i/event-driven-architecture), both by Vercel, our host.
