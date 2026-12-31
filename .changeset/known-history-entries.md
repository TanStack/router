---
'@tanstack/history': patch
---

Fix cases in which a blocker reloaded the page that it should keep, or left the address bar at another page:

- When other code replaces `history.state`, for example a login library that removes its parameters from the URL, the indexes of later entries no longer become `NaN`.
- When the visitor presses the back and forward buttons several times while a blocker decides, only the answer about the last press counts. A blocker could reload a page to which the visitor had already returned.
- Two navigations in the same tick count as one entry, and an entry that is added while a blocker decides about the back button gets the right index.

`history.subscribe` callbacks are no longer called for a step back or forward that a blocker has stopped. The router used to load the data of the kept page again.

The router keeps the `history.state` that other code has stored on the entry at which it starts.
