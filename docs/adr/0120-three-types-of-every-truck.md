# 0120. Every truck is open, closed or refrigerated

- Status: Accepted
- Date: 2027-01-01

## Context

DOM had five trucks: TMN, DBB, JMB, TRO and TRC ([ADR 0064](0064-trailers-and-container-types.md)). FTL and GRP had JMC and TRC. Only the trailer said whether it was open
or closed, and no truck could be asked for with cooling. The owner wants three types of each truck, and the codes of today gone from the app.

## Decision

- **Twelve codes of four letters.** Two letters for the truck, Tomnya (TM), Dababa (DB), Jumbo (JM) or trailer (TR), and two for its type, open (OP), closed (CL) or
  refrigerated (RF): TMOP, DBCL, TRRF. A rule reads the type from the last two letters, as it does for 20RF and 40RF.
- **DOM offers all twelve; FTL and GRP the Jumbo and the trailer.**
- **The records of today are divided.** In each organization and mode of transport the shipments take open, closed and refrigerated in turn, by reference. What belongs to a
  shipment follows it: its requests, load, tender, quotes and trucks. The trucks of a service provider take them in turn by number plate.
- **A contract price of today counts for all three types** of its truck, until somebody types another one.
- **A refrigerated truck has a temperature**, which nobody has to fill in.

## Consequences

- TMN, DBB, JMB, JMC, TRO, TRC and T45 are not understood any more, also when another system sends them.
- The history of changes keeps the codes that were true on its day.
- The files of five older pictures keep their names, such as `truck-t45` for TRCL: a browser keeps a picture for a year. A type without a picture or a model of its own is shown by
  the nearest one.
- The size of the box of a closed or refrigerated Tomnya and Dababa is empty in Master Data until somebody measures it.

## Alternatives considered

- **One truck code and a second field for the type.** Every price, tender, quote and load would need the second field too.
- **Turning all records into the open type.** The owner asked to divide them.
