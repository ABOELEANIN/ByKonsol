# 0114. The score of a customs broker

- Status: Accepted
- Date: 2027-01-01
- Changes: [0112](0112-customs-dashboard.md)

## Context

The key figure "Performance of customs brokers" had no value, because the rule was a decision of the owner. The owner decided on 1 January 2027: clearance time counts 50%, corrected declarations 25% and penalties 25%.

## Decision

- `cst.fn_broker_scores` gives each part as a percentage of the declarations of a broker, and the score as 0.5 × released in time + 0.25 × without a correction + 0.25 × without a penalty. 100 is the best.
- Released in time means within three days of lodging. The three days are our choice; the number stands in this one function.
- It counts declarations released in the period, and declarations that are still open more than three days after they were lodged. Those are late already, so a broker does not gain by leaving them open.
- A correction counts when customs accepted it. A penalty counts when it is entered as a violation with its declaration; one without a declaration belongs to no broker.
- The control tower shows all brokers together, each declaration counted once. The report `BROKER_AGE` shows each broker with the three parts beside the score. Declarations without a broker have no score.

## Consequences

The score says nothing about the cause: a correction that the importer asked for counts as well. With few declarations it moves a lot, so the report shows their number beside it.
