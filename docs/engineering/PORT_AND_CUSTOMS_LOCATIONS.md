# Ports and customs places

One list for all places: `md.unl` (UN/LOCODE). A place says which parts it can play, so nobody files a declaration at a quay without an office.

| Column                                  | Says                                           |
| --------------------------------------- | ---------------------------------------------- |
| `customs_office`, `customs_office_code` | There is a customs office, and its code        |
| `import_filing`, `export_filing`        | The office takes import or export declarations |
| `loading`, `discharge`                  | Goods can be loaded or discharged there        |
| `transport_modes`                       | Sea, air, road, rail                           |
| `valid_to`                              | The last day of a place that was closed        |

`cst.place_setting` keeps the places an organization uses, with its own code. They stand first in the lists.
`public.fn_cst_places` answers a search by place code, office code, name in any language and country, and offers only places that can play
the part that is asked for. A country without known offices still offers its ports.

```mermaid
erDiagram
  PLACE ||--o{ DECLARATION : "port of filing (POF)"
  PLACE ||--o{ DECLARATION : "port of loading (POL)"
  PLACE ||--o{ DECLARATION : "port of discharge (POD)"
  PLACE ||--o{ PLACE_SETTING : "used by an organization"
  SHIPMENT ||--o{ DECLARATION : has
  DECLARATION ||--o{ PLACE_CHANGE : "earlier place, reason, person"
  DECLARATION ||--o{ ORIGINAL_IMPORT : "a re-export names its imports"
```

Egypt has 39 customs offices in the list, with their sources. What no source confirms is marked in the list and not used as a rule.
Rules of a declaration: [POF_POL_POD_VALIDATION.md](POF_POL_POD_VALIDATION.md).
