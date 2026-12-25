# Bills of material

`goods_services.recipe` has versions with their days; `cst.bom_use` says which version counts for engineering, manufacturing, costing, customs or origin.
The bill of the Industrial Control Authority is not a recipe: it is its accepted figures in `cst.norm`.

```mermaid
flowchart TB
  R[Recipe version 1..n] --> U{Used for}
  U --> ENG[Engineering]
  U --> MAN[Manufacturing]
  U --> COSTING[Costing]
  U --> CUS[Customs]
  U --> ORI[Origin]
  R -- can be copied into --> STD[Own standard in cst.norm]
```

- A product with parts that are made here is worked out through all levels; a circle is refused (`cst.fn_norm_circular`).
- An order keeps the version of its own day (test 31). A new version ends the one before and changes nothing that was made.
- A factory can have figures of its own; another factory takes the general ones (test 32).
