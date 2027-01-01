# 0125. The picture of a vehicle is found by its code

- Status: Accepted
- Date: 2027-01-01
- Changes: [0064](0064-trailers-and-container-types.md), [0119](0119-graphics-in-groups-and-uploads-of-the-map.md)

## Context

The app knew six trucks, and each had its picture written in six places of the code. The new list of the owner has 2,216 variant codes, such as `RTGCBX-DY42`, on 254 vehicles.

## Decision

- One set of pictures for each vehicle, the first six letters of the code: an icon, a picture on My MAP and a 3D model, all called `truck-rtgcbx`. All 254 vehicles have their own. Cab, drive, size and axles are written beside it.
- `src/shared/lib/vehiclePictures.ts` is the only place that finds them. A new vehicle without pictures shows the ones of its family (four letters), or of its class (two letters).
- `truck-rtgcbx` is also the name of an uploaded picture. It shows at once.
- The owner gives a 3D model without cab and wheels. They are joined before the file comes into the app, with the cab and the number of axles that are usual for the vehicle, so the close-up loads one small file.
- ICON LIBRARY and APP GRAPHICS SETTINGS show the vehicles by class and family, each by its code and description, as Master Data has them. A download and the note of an upload have the same name. A vehicle without a picture is also asked for under ICONS NEEDED and GRAPHICS NEEDED.
- Containers and ULDs work the same way in `src/shared/lib/unitPictures.ts`: one set for each base code and length of a container (`container-cndygp-45`), one for each type of ULD (`uld-ulcake`). The ten pictures of before keep their names (`container-40hc`), their 3D models too (`unitModels.ts`). All 36 containers and 41 ULDs have pictures; a new one shows the nearest kind and length, or the sign of airfreight. Their models have two materials, one in the colour of the shipment. Airfreight in known ULDs shows each of them in the close-up, with the weight on the first.

## Consequences

New pictures need only their files and their letters in `vehiclePictures.ts`. Another cab or number of axles than the usual one is not seen in the close-up.
