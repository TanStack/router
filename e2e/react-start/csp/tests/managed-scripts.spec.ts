import { writeFile } from 'node:fs/promises'
import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'

// Compare the same workload on each revision, including its built dependencies:
// TSS_SCRIPT_DIAGNOSTICS=1 pnpm nx run-many -p tanstack-react-start-e2e-csp -t test:e2e--vite-ssr --skipNxCache -- tests/managed-scripts.spec.ts
// Read e2e/react-start/csp/test-results/*/*/managed-scripts.json after each run.
test.skip(
  process.env.TSS_SCRIPT_DIAGNOSTICS !== '1',
  'Opt-in managed script execution diagnostic',
)

test('managed scripts across hydration, first navigation and cleanup', async ({
  page,
}, testInfo) => {
  const runs: Record<string, number> = {}
  const nonces = new Set<string>()
  await page.exposeFunction('recordScript', (name: string, nonce: string) => {
    runs[name] = (runs[name] ?? 0) + 1
    nonces.add(nonce)
  })

  const managed = page.locator(
    'script[id^="managed-"], script[src*="managed.js"]',
  )
  // Count executions even if hydration or a subsequent render removed the node.
  async function report(phase: string) {
    const connected = await managed.evaluateAll((scripts) =>
      scripts.map((script) => script.id || script.getAttribute('src')),
    )
    const snapshot = { runs: { ...runs }, connected }
    console.log(phase, JSON.stringify(snapshot))
    return snapshot
  }

  const response = await page.goto('/managed-scripts')
  const csp = response?.headers()['content-security-policy']
  const nonce = csp?.match(/'nonce-([^']+)'/)?.[1]
  expect(nonce).toBeTruthy()

  await expect(page.getByTestId('managed-scripts-hydrated')).toBeAttached()
  const pending = page.locator('script[src*="managed.js"]:not([data-executed])')
  await expect(pending).toHaveCount(0)
  // Report repeated layout executions without pinning the current CSP behavior.
  const hydration = await report('After hydration:')
  expect(Object.keys(runs)).toEqual(
    expect.arrayContaining(['head', 'body', '?layout-head', '?layout-body']),
  )

  await page.getByRole('link', { name: 'Add scripts' }).click()
  const data = page.locator('script#managed-data[type="text/plain"]')
  await expect(data).toHaveJSProperty('nonce', nonce)
  expect(await data.textContent()).toContain('window.recordScript')
  await expect
    .poll(() => Object.keys(runs))
    .toEqual(expect.arrayContaining(['child', '?one', '?two']))
  await expect(pending).toHaveCount(0)
  const firstNavigation = await report('After first navigation:')

  await page.getByRole('link', { name: 'Leave layout' }).click()
  await expect(page.getByTestId('csp-heading')).toBeVisible()
  await expect(managed).toHaveCount(0)
  const cleanup = await report('After cleanup:')
  const snapshotPath = testInfo.outputPath('managed-scripts.json')
  await writeFile(
    snapshotPath,
    JSON.stringify({ hydration, firstNavigation, cleanup }, null, 2),
  )
  await testInfo.attach('managed-scripts', {
    path: snapshotPath,
    contentType: 'application/json',
  })

  expect(runs).toMatchObject({ child: 1, '?one': 1, '?two': 1 })
  expect(runs.data).toBeUndefined()
  expect(nonces).toEqual(new Set([nonce]))
})
