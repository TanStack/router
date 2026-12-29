---
name: unit-tests
description: Use when adding, changing, running or debugging Vitest unit tests in this repository, when a test cannot redefine or delete window, finds no ReadableStream or fails with similar environment errors, when choosing between the vm and process projects, @module-tag process and @vitest-environment node, or when unit tests are slow.
---

# Unit tests

## Where a test file runs

`router-core`, `react-router`, `solid-router` and `vue-router` get two Vitest projects from [`scripts/vitest-projects.js`](../../scripts/vitest-projects.js):

- `vm`, the default: the `vmThreads` pool. It creates jsdom once per worker and still gives each file its own globals. Type tests run here too.
- `process`: each file gets a process of its own. Slower, but without the limits of a VM. Benchmarks run here.

Other packages use Vitest's default pool. Their suites are small, so `vmThreads` gains little and breaks some of them.

## Choosing for a new file

1. Add no marker. This is right for most files.
2. If the test needs no DOM, such as server or stream code, put this on the first line. It stays in the fast pool:

   ```ts
   // @vitest-environment node
   ```

3. If it still cannot run in a VM, use this instead:

   ```ts
   // @module-tag process
   ```

Do not add a marker as a precaution, and do not list files in a Vite config. A misspelled tag fails with `The tag "…" is not defined`.

| Failure in the `vm` project                                               | Fix                                                                 |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `Cannot redefine property: window` (or `document`), `Cannot delete …`     | `process`: `window` and `document` cannot be replaced in a jsdom VM |
| `ReadableStream is not defined`, `TransformStream is not defined`         | `node` environment; `process` if the file also needs a DOM          |
| `Value is none of these types …` from Rolldown, in tests that run a build | `process`: native modules reject objects from a VM                  |
| `instanceof` or equality fails for `DOMException` and similar             | `process`: the object comes from another realm                      |
| Passes in `process` only, for another reason                              | Find the reason first; it can be a leak or a timing bug in the test |

Stub single properties where possible, for example `vi.spyOn(window, 'scrollTo')`. That works in a VM, replacing `window` does not.

## Keep tests fast

- Do not wait for something to stay absent. `await expect(screen.findByText('x')).rejects.toThrow()` always takes the full timeout of one second. Wait for the event that would have rendered it, then check once:

  ```ts
  await vi.waitFor(() => expect(router.state.status).toBe('idle'))
  expect(screen.queryByText('x')).not.toBeInTheDocument()
  ```

- Make sure an absence check can fail: render the content once and see the test go red. A query that never matches, such as the role `header` instead of `heading`, always passes.
- Keep simulated delays short, but longer than the timer they have to outlast, for example the default preload delay of 50ms.
- Do not set `isolate: false`. Changes to `window` leak between files, and results then depend on file order.

## Running

Use Nx for validation, as described in the root [`AGENTS.md`](../../AGENTS.md). While iterating, run Vitest in the package directory, after building the packages it depends on:

```sh
pnpm vitest run tests/link.test.tsx        # one file, in the project it belongs to
pnpm vitest run --project process          # one project
pnpm vitest list --filesOnly               # which project each file is in
```

`--pool` and `--execArgv` on the command line do not reach the projects. A test that needs garbage collection enables it itself, see `setFlagsFromString('--expose-gc')` in [`link-departing-scope.test.tsx`](../../packages/react-router/tests/link-departing-scope.test.tsx).

## Using it in another package

Measure first: it only pays off with many jsdom files. Spread the helper into `test` in the package's `vite.config.ts`, run the whole suite, and mark the files that fail as described above:

```ts
test: {
  dir: './tests',
  environment: 'jsdom',
  ...vmProjects(fileURLToPath(new URL('./tests', import.meta.url))),
}
```

Compare the number of tests before and after, so that no file is lost.
