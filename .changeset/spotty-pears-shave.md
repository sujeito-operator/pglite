---
'@electric-sql/pglite': patch
---

Fix an infinite synchronous spin when the Postgres backend terminates mid-message.

`execProtocolRawSync` swallowed every exception that was not the longjmp sentinel. Once the backend had exited or trapped it stopped consuming input, so the loop condition could never become false and the call spun at 100% CPU without ever yielding to the event loop — no timer, `Promise.race` or `AbortSignal` could rescue the caller. `pglite.exec('COPY t FROM STDIN')` is the simplest trigger. PGlite now gives up on a backend that is no longer alive, rejecting with a `PGliteTerminatedError`, reporting `ready === false`, and remaining closeable so host-side resources can still be released.
