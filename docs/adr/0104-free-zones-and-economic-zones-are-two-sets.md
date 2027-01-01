# 0104. Free zones and economic zones are two complete sets

- Status: Accepted
- Date: 2027-01-02
- Changes: [0092](0092-regimes-and-import-clearance.md), [0103](0103-exports-and-goods-that-come-back-have-pages.md)

## Context

One set of tables with the column `regime` held the licences, production orders, movements, certificates, rules and periods of both kinds of zone, and one page showed both. The two kinds stand under different laws and authorities. The owner decided: "Two complete sets of tables and pages. Each change must then be built twice."

## Decision

- Free zones keep the tables `cst.zone_*`, `cst.component_*`, `cst.custody_*` and `cst.valuation_rule`. Economic zones have `cst.ez_*`. A check on each table refuses rows of the other kind. The migration moves the rows of economic zones, compares them with the originals, and only then removes them there.
- Every function `fn_zone_*` or `fn_certificate_*` has a twin `fn_ez_*`. `89_zzzzz_zzzzzzzzzzzz_zones.sql` compares the two texts after putting their names aside. Where the kinds differ on purpose, the function stands in the list of that test with its reason. Today this is only the saving of a period: the page of free zones also keeps the periods of temporary admission and of bonded warehouses, and only there a shortage is accepted.
- Readers that need both, such as the trace of a lot, the last days and the yearly books, read the views `cst.v_*`, which run with the rights of the person who asks.
- There are two pages, `/customs/zones` and `/customs/economic-zones`, in the menu group FREE & ECONOMIC ZONES. Each calls only the functions of its own set. They share the React parts, which receive the kind of zone, so a change of the looks is made once.
- New in both sets: entry permits with quantities, approvals of the authority, goods outside for a time, and fees. A declaration of a zone leaves the draft only when its goods stand in the licence or in an approval, and when its entry permit, if it is on file, has the quantity left and has not ended. A company without a licence on file is not stopped.
- A transfer between two zones needs the approval of each authority before its declaration, the zone that is left first. Two free zones need one approval, and so do two economic zones. The approvals are entered in the customs file and stand in the set of the zone that gave them.
- A fee names its law. Until that law is confirmed, an amount is shown as an estimate, and it is booked nowhere.

## Consequences

Each change to a rule of the zones is built and translated twice, and the test fails when one side is forgotten. Goods that are outside stay in the book of customs, so a count adds them to what is in the store.
