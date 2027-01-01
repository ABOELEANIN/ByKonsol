# 0128. My MAP draws the vehicles of a shipment by their variant codes

- Status: Accepted
- Date: 2027-01-01
- Changes: [0125](0125-pictures-of-vehicles-by-code.md)

## Context

A shipment booked on one rigid truck (RTEGJM-DY42) was drawn at a border as a tractor with a three-axle trailer. Two causes: the border had one fixed truck for every shipment, and the map read only `public.shipments.truck_code`, which FTL and GRP shipments do not fill. Their vehicles stand in the equipment behind the shipment number.

## Decision

- `vehiclesOf` (src/features/my-map/lib/vehiclesOf.ts) is the only place that says what vehicles a shipment has: one variant code for each vehicle in its equipment, at most eight, else `truck_code`, else the courier van of DEX. The road, the border, warehouses, factories, customs, the pin, the legend and the facts of the shipment all use it.
- Every vehicle is drawn, one behind the other on the road and side by side at the border, a warehouse or a factory.
- A closed trailer stands only for a shipment without a vehicle of its own: LTL, which is booked by CBM.
- The axles follow the code (`withAxles`): AXnn is the number of axles of the trailer, and the first digit of 42, 62, 64 and 84 is the number of wheel ends of a truck. The models come with the usual number; axles are moved, copied or taken away. Modular trailers, whose axles stand in groups, and the code AXNN keep what the model has.
- `public.fn_my_map` gives the trucks of a shipment (`trucks`: number, variant code, driver, mobile number, cargo weight from `ops.consignment_unit`). Names of drivers reach nobody new: the map and the booking ask the same question, who may see the shipments of this organization. The close-up writes them below each vehicle; what is missing is said at the side, and a total is never divided among the trucks.
- The ten functions behind the port days and the equipment of a shipment are written in PL/pgSQL. My MAP calls them for every shipment, and a function in the language SQL is planned again at every call. With 678 shipments the data of the map took 5.9 seconds and takes 2.3 now.

## Consequences

The pictures on the pin and in ICON LIBRARY stay one for each base code. Cab types other than the usual one are not drawn. A new model must name its axles `rear_1`, `rear_2` and `front_1`, and the axles of its tractor must stand behind the part `tractor`.
