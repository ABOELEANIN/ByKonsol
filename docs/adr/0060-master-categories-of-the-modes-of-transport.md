# 0060. Each mode of transport belongs to a master category

- Status: Accepted
- Date: 2026-12-29

## Context

STEP 4, THE JOURNEY, said "Sea", "Air", "Road" or "Express" for ten modes of transport. The words came from a list in the app, not from Master Data, and hid the mode that was chosen. The owner asked where
they are kept, and gave four master categories instead.

## Decision

- Master Data has the list TRANSPORT MASTER CATEGORY, `md.mtc`, with names in 12 languages:

  | Category | Name                       | Modes         |
  | -------- | -------------------------- | ------------- |
  | OFR      | Ocean Freight              | FCL, LCL, CNS |
  | AFR      | Air Freight                | AFR, FEX      |
  | IRF      | International Road Freight | FTL, LTL, GRP |
  | DRF      | Mainland Road Freight      | DOM, DEX      |

- `md.mot.mtc_code` says which category a mode is in. Another name, or another category for a mode, is changed there and shows on every shipment at once.
- THE JOURNEY, and the booking that the service provider sees, show MASTER CATEGORY and MODE OF TRANSPORT. The list of words in the app is gone.
- The owner did not name GRP. It is a full truck like FTL, so it is in IRF.
- The modes that no flow uses, such as rail, have no category until the owner gives them one.

## Other ways looked at

- **The categories as rows of `md.mot`.** AFR is a category and a mode, so one code would mean two things, and every list of modes would offer the categories as well.
- **The names in the app.** That is what hid the source before.

## Consequences

- `ops.leg.mode` (SEA, AIR, LAND, RAIL, EXPRESS) stays. It is no word for people: it decides which details a booking needs and what My MAP draws. FEX and AFR are one category, but a courier is not booked
  like air freight at home, so the category cannot replace it.
- My MAP and the consignments of Landed cost are filtered by master category since 29 December 2026 (owner), no longer by sea, air, road, rail and express. The buttons come from `md.mtc`. A shipment is
  in one category, that of its mode of transport, also when its goods go on by truck. One that has no mode yet is in the category of the usual mode for its way (`ops.fn_category_of`), and one by rail is
  only under All.
