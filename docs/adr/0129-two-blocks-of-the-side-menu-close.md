# 0129. The modules and the signed-in person are closed blocks of the side menu

- Status: Accepted
- Date: 2027-01-01

## Context

The block with the badges of the modules and the block of the signed-in person stood open in the side menu, above and
below the pages. Together they took more than half of its height, so few lines of the menu itself were seen. The owner
asked for both to be collapsible, each as one full block.

## Decision

Each block is one line with a plus sign: MODULES, and the name of the person. It opens everything in the block at once;
the groups inside do not close one by one. Both are closed at first. As with the groups of the menu, the browser
remembers what a person opened or closed (`byk-side-groups`), so this differs from the cards of
[0066](0066-every-card-starts-closed.md). The slim rail of an unpinned menu stays as it was.

## Consequences

The pages of the menu get the room. Language, theme, ACT AS and sign out take one more click the first time. While a
person acts as another, the bar on top of every page still says so, also when the block is closed.
