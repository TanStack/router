---
'@tanstack/router-utils': patch
---

webpack and Rspack development builds whose `output.devtoolNamespace` holds a hash template (`app-[fullhash:8]`) keep the route file's text in the maps of split routes.
