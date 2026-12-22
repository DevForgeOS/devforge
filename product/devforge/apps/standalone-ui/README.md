# DevForge standalone guide surface

These static assets render the `guided.find_replace` experience in a separate
browser app window. The surface knows nothing about VS Code or model providers;
the local host supplies state and handles user-authorized actions. The UI does
not itself execute IDE commands or modify files. It uses only built-in browser
APIs, with no runtime package or asset downloads.

The local host serves the three files at `/`, `/app.css` and `/app.js`. It gives
the window a URL whose fragment contains `token=<secret>`. Requests to `/state`,
`/action` and `/close` carry that token as a bearer header; the fragment is not
sent as a request path or query. The host remains responsible for loopback
binding, authentication, origin and host checks, request limits, lifecycle and
workspace security. The browser must share the server's origin.

`GET /state` returns a `GuidanceRuntime.snapshot()` shape, plus optional plain
text `notice` for a host action error. The page sends `POST /action` with
`{type:"presented",requestId}` after rendering, and with
`{type:"act",requestId,action}` only after a user's button click. Supported
actions are `next`, `back`, `open_search`, `finish`, and `cancel`. `POST /close`
with `{requestId}` is a best-effort notification on page exit. The host should
also handle dropped or unclosed windows independently. Every endpoint response
is JSON; non-success responses can contain a plain-text `message`.

Run `node --test apps/standalone-ui/test.mjs` from the repository root for a
simulated DOM/host interaction test. Real browser, host and IDE integration
requires separate testing.
