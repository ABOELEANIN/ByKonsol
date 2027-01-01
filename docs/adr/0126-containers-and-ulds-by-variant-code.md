# 0126. Containers and unit load devices have variant codes too

- Status: Accepted
- Date: 2027-01-01

## Context

FCL and CNS had ten containers (20GP, 40HC and others, [ADR 0064](0064-trailers-and-container-types.md)) and air freight had weight steps only. After the vehicles ([ADR 0124](0124-vehicles-by-variant-code.md)) the
owner gave a list of 36 containers and one of 41 unit load devices (ULD) and asked for the same.

## Decision

- **The code is the variant code.** CNDYGP-40HC: CN for container, two letters for the family, two for the type, a dash, the length and the size. ULCAKE-LDQA: UL for ULD, C container, P pallet or T temperature
  control, the three letters of IATA, a dash, the deck and the airline.
- **Two lists in Master Data:** CONTAINER (`md.ctr`) and UNIT LOAD DEVICE (`md.uld`). A figure the list does not have stays empty.
- **FCL and CNS take the containers, AFR the ULDs beside its weight.** The window of the vehicles chooses them as well.
- **The records of today move** to the same type and size: 20GP to CNDYGP-20ST, 40GP to CNDYGP-40ST, 40HC to CNDYGP-40HC, 45HC to CNDYGP-45HC, 20OT and 40OT to CNOPOT-20ST and -40ST, 20RF and 40RF to
  CNCLRF-20ST and -40HC, 20FR and 40FR to CNFLFR-20ST and -40HC, 20TK to CNTKLQ-2024. A paper may still say 40HC or 45G1: `ops.fn_size_said` knows what is meant.
- **A tariff goes by the length in feet,** and 45 ft counts as 40 ft as before. There is no standard tariff for 10, 30 and 53 ft: the days count, the card says that the price is missing, and the sum of a shipment with such a
  container stays empty.
- **A ULD has its own line in a booking,** with its number (AKE12345QF). Air freight is priced by weight, or by the ULD when the offer has a price for every ULD of the load.

## Consequences

- The ten old codes are refused as equipment, also when another system sends them.
- Pages load the lists only when somebody opens the window or a container is shown.
- The figures differ from one container owner or airline to another, and the window says so.

## Alternatives considered

- **The ISO 6346 size code as the code.** It is the same for containers that differ in doors, floor or gas service, and a ULD has none. It is kept as a column of the container.
