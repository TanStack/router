import { globSync, readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Vitest options that run test files in the `vmThreads` pool, which is faster
 * because it creates jsdom once per worker instead of once per file.
 *
 * Some tests do not work there: `window` and `document` cannot be replaced,
 * jsdom has no web streams, and native modules such as Rolldown fail. Put
 * `// @module-tag process` at the top of such a file to run it in a process of
 * its own. If it needs no DOM, try `// @vitest-environment node` first.
 * See `skills/unit-tests/SKILL.md`.
 *
 * @param {string} dir The directory of the tests.
 */
export function vmProjects(dir) {
  const processTests = globSync('**/*.test.{ts,tsx}', { cwd: dir }).filter(
    (file) =>
      /(\/\/|\*)\s*@module-tag\s+process\b/.test(
        readFileSync(path.join(dir, file), 'utf8'),
      ),
  )
  return {
    tags: [{ name: 'process', description: 'Runs in a process of its own.' }],
    projects: [
      {
        extends: /** @type {const} */ (true),
        test: {
          name: 'vm',
          pool: /** @type {const} */ ('vmThreads'),
          benchmark: { include: [] },
          exclude: processTests,
        },
      },
      {
        extends: /** @type {const} */ (true),
        test: {
          name: 'process',
          include: processTests,
          typecheck: { enabled: false },
        },
      },
    ],
  }
}
