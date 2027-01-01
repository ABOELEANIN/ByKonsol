# 0125. The picture of a vehicle is found by its code

- Status: Accepted
- Date: 2027-01-01
- Changes: [0064](0064-trailers-and-container-types.md), [0119](0119-graphics-in-groups-and-uploads-of-the-map.md)

## Context

The app knew six trucks, and each had its picture written in six places of the code. The new list of the owner has 2,216 variant codes, such as `RTGCBX-DY42`, on 254 vehicles.

## Decision

- One set of pictures for each vehicle, the first six letters of the code: an icon, a picture on My MAP and a 3D model, all called `truck-rtgcbx`. Cab, drive, size and axles are written beside it.
- `src/shared/lib/vehiclePictures.ts` is the only place that finds them. A vehicle without a picture shows the one of its family (four letters), then the nearest one, then the one of its class (two letters).
- `truck-rtgcbx` is also the name of an uploaded picture. It shows at once, also where a near one stood before.
- The files of the six trucks and of the other 3D models got the code of the vehicle they show.

## Consequences

New pictures need only their files and their code in `vehiclePictures.ts`. A browser that kept an old picture asks for the new name.
