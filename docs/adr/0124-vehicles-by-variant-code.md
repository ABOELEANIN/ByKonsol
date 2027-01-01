# 0124. Every vehicle has its variant code

- Status: Accepted
- Date: 2027-01-01

## Context

DOM had five trucks: TMN, DBB, JMB, TRO and TRC ([ADR 0064](0064-trailers-and-container-types.md)); FTL and GRP had JMC and TRC. A truck had no cab, size, axles or body, so nobody could ask for a
chilled body or a lowbed. The owner gave a list of 2,216 vehicles and wants its VARIANT CODE as the code of each vehicle, and the codes of today gone from the app.

## Decision

- **The code is the variant code**, such as PUEGDB-SC42 or TRGCDV-AX03: two letters for the class (PU pickup truck, VN cargo van, RT rigid truck, TR trailer, TU tractor unit), two for the family, two for the
  vehicle, a dash, and four signs for the cab, size or axles. A rule reads the class and the family from the first letters.
- **Two lists in Master Data:** VEHICLE FAMILY (`md.vfm`, 33 rows) and VEHICLE (`md.vhc`, 2,216 rows) with sizes and estimated payload.
- **A figure nobody confirmed is empty.** "Verify", "N/A", "Open" and "Split" of the list are kept as words in their own column and never become a number. The load says that the payload is missing. The
  comparison value of a body is a column of its own and is never shown as a payload.
- **DOM, FTL and GRP take pickup trucks, cargo vans, rigid trucks and trailers; FEX and DEX take cargo vans.** A tractor unit carries nothing and is in Master Data only.
- **One window chooses a vehicle** everywhere, by class, family, or a search by code or name. The pages load the list only when somebody opens it or a vehicle is shown.
- **The records of today move:** TMN to PUEGTM-SC42, DBB to PUEGDB-SC42, JMB and JMC to RTEGJM-DY42, TRO to TRGCDS-AX03, TRC and T45 to TRGCDV-AX03.
- **A refrigerated vehicle has a temperature**, which nobody has to fill in.

## Consequences

- TMN, DBB, JMB, JMC, TRO, TRC and T45 are not understood any more, also when another system sends them. The search still finds a vehicle by its short code.
- The history of changes keeps the codes that were true on its day.
- The unit of measure is the class (PKP, VAN, RIG, TRL), not each of 2,216 vehicles.
- The port list `md.unl` no longer says which truck a place allows: no row had an answer.
- A vehicle without a picture of its own shows the picture of its family or class.

## Alternatives considered

- **The vehicle and its variant in two fields.** Every price, tender, quote and load would need the second field too.
- **A menu with all vehicles.** 2,216 lines cannot be read, and they would add to the weight of every page.
