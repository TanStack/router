---
'@tanstack/router-core': major
---

Keep loading the deferred data of a page that the user leaves

A page that the user leaves stays in the cache, but the signal of its loader was aborted. A request like `fetch(url, { signal: abortController.signal })` whose promise the loader returns without awaiting it failed, and coming back showed the error view of the page until the data was loaded again.

The signal now stays active until the data is loaded again or leaves the cache. Set `gcTime: 0` to cancel these requests as soon as the user leaves the page.
