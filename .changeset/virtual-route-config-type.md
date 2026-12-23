---
'@tanstack/router-generator': patch
'@tanstack/router-plugin': patch
'@tanstack/start-plugin-core': patch
---

Fix the published types of the `virtualRouteConfig` plugin option. They referred to `@tanstack/virtual-file-routes`, which `@tanstack/router-plugin` and `@tanstack/start-plugin-core` do not depend on, so the option became `any`, or an error without `skipLibCheck`, in installs that do not hoist that package.
