# Filing, loading and discharge

Three places that are never taken for each other: **POF**, where the declaration is filed; **POL**, where the goods are loaded; **POD**, where they are
discharged.

| Declaration                         | POF    | POL            | POD                                               |
| ----------------------------------- | ------ | -------------- | ------------------------------------------------- |
| Import                              | needed | may stay empty | needed                                            |
| Export                              | needed | needed         | may stay empty                                    |
| Export of goods that came in before | needed | needed         | as above, and the original import with its places |

A draft may lack a place and says which one. It cannot go to customs without it (`public.fn_cst_declaration_save`).

```mermaid
flowchart TD
  A[Save a declaration] --> B{Goes to customs?}
  B -- no --> C[Kept as a draft, what is missing is named]
  B -- yes --> D{Places of its direction filled in?}
  D -- no --> E[Refused, the missing place is named]
  D -- yes --> F{Is POF an office for this direction, and open?}
  F -- no --> G[Refused]
  F -- yes --> H{POF the same as POD or POL?}
  H -- yes --> I[Asks once whether that is right] --> K
  H -- no --> K[Accepted]
  K --> L[A later change needs a reason; the earlier place stays]
```

- What a place may be used for must be confirmed: by the list of places, or by a paper that a manager of the organization writes down on the tab PLACES
  (number, day, person). An unknown use is refused with its reason and never taken for a yes. Declarations from before are listed there.
- The same place can play two parts, after a person said that it is so.
- Ports in between belong to the shipment, not to the declaration. The map and the page of the shipment show loading, ports in between, discharge
  and filing apart. A declaration that names another port than its shipment is shown.
- A re-export keeps the number, POF and POD of its import as they were on that day.
- **Old declarations without a place** stand in a list on the tab PLACES of `/customs` until a person fills them in. The app proposes nothing: a
  place that nobody knows stays empty.
- Numbers by place: by POF both directions, by POL exports only, by POD imports only (`public.fn_cst_places_report`).

Checks: acceptance tests 88 to 98 in [TEST_EVIDENCE.md](TEST_EVIDENCE.md), `tests/db/process/47_places.sql`.
