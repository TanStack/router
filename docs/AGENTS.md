# Documentation

- Register new published pages in `router/config.json` or `start/config.json`; drafts need not be registered.
- Run `pnpm test:docs` from the repository root to check links in all `docs/**/*.md` files. To check only specific files, pass their paths, e.g. `pnpm test:docs docs/router/overview.md docs/start/framework/react/overview.md`. Relative links resolve from the containing file.
