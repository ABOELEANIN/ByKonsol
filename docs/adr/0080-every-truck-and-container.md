# 0080. Every truck and container of a shipment has a line of its own

- Status: Accepted
- Date: 2026-12-30

## Context

A shipment can need several pieces of equipment: a Dababa and a Jumbo, or two 20GP and one 40RF. The booking of STEP 4 had room for one truck with one set of dates, and for no container at all. The owner asked for the details of each truck and container, by its type, in FIN, FOU, LIN and LOU.

## Decision

- One line for each planned piece (`ops.fn_equipment`). A line is a row of `ops.consignment_unit`, the table that already had the containers of demurrage, storage and landed cost. Nothing is entered twice.
- Of a truck the row has `unit_type` TRAILER, its number in `container_no` and its type in `size_type`.
- The type decides the fields (`ops.fn_unit_fields`):

| Type                            | Fields, those with \* are needed                                    |
| ------------------------------- | ------------------------------------------------------------------- |
| Truck at home                   | number\*, loading date\*, ETD\*, ETA with its hour\*, driver, phone |
| Truck across the border         | the same with ETA as a day, and the seal                            |
| Container                       | number\*, seal, gross weight, tare, VGM                             |
| Reefer (RF)                     | the same, and the temperature\*                                     |
| Open top (OT) or flat rack (FR) | the same, and the oversize                                          |
| Tank (TK)                       | the same, and the last cargo                                        |

- With several shippers or consignees a line may say which one it is for.
- The trucks belong to the booking and are sent with it. The booking as a whole (`ops.leg`, `ops.milestone`) is worked out from them: all numbers, the first loading and departure, the last arrival. My MAP and the warehouse read these as before.
- The number of a container is known later than the booking, so the containers are saved on their own (`public.fn_booking_containers_save`), by the service provider or the Logistics team. A full container (FCL) needs its number before "Loaded at the shipper", a consolidated one before "Loaded on the vessel".
- LCL, LTL, air and express have no equipment of their own and stay as they were.

## Other ways looked at

- **A new table for trucks.** Two tables would then say what a shipment travels in, and demurrage would read only one of them.
- **One free text with all truck numbers.** No dates for each truck, and nothing to check.

## Consequences

- A shipment has a truck number once. A truck that drives twice for the same shipment needs a second shipment.
- The steps of STEP 4 stay once for a shipment. A step for each truck or container can be added on the same rows.
- The equipment itself is changed in the load plan, not in the booking.
