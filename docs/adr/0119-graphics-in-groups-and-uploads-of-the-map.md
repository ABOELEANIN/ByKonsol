# 0119. Icons and graphics in groups, and uploads of the pictures of My MAP

- Status: Accepted
- Date: 2027-01-01

## Context

ICON LIBRARY showed about two hundred icons in one long list. The other pictures of the app, the signs and vehicles of My MAP, the 3D models, the logos and the flags, were nowhere to be seen, and a new one needed a new version of the app.

## Decision

- ICON LIBRARY and the new page APP GRAPHICS SETTINGS list everything in groups that are closed at first. A search opens the groups that hold something.
- The Portal Super Admin can replace each picture of My MAP. It is kept in `public.app_icons` like an icon, as `graphic-` and the name of the built-in file, so no new table or rule was needed.
- A picture of My MAP is drawn as a CSS background: `var(--graphic-<name>, url(<built-in file>))`. The style sheet of the uploaded icons sets the property, so an upload shows on the next page without a release.
- 3D models, logos and flags can be seen and downloaded. They are replaced with a new version of the app, because the close-up and the browser icons read them as files.
- The trucks stand in the classes Tomnya, Dababa, Jumbo, Trailer and Van in both lists, each under its code and description (the owner, 1 January 2027). Every file of a truck has its code in its name: `truck-tmop`. A truck without a picture stands in its class too.

## Consequences

A picture that the map needs and that does not exist yet goes into NEEDED_PICTURES with a stand-in, and the page asks for it. Pictures of new 3D models are made with `npm run map:model-pictures`.
