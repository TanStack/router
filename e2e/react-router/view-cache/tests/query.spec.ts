import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import {
  cachesByDefault,
  gotoApp,
  measure,
  mounts,
  nav,
  printTimings,
  recordFrames,
  restoresOnPush,
  visible,
} from './helpers'
import type { Page } from '@playwright/test'

test.afterAll(() => printTimings('TanStack Query'))

// `/query` has no `viewCache` option, so it follows the variant's defaults.
const kept = cachesByDefault && restoresOnPush

const goQuery = (page: Page, todoId: string) =>
  measure(page, `/query?id=${todoId}`, () =>
    page.evaluate(
      (todoId) =>
        (window as any).__router.navigate({
          to: '/query',
          search: { id: todoId },
        }),
      todoId,
    ),
  )

const cachedQueries = (page: Page) =>
  page.evaluate(() =>
    (window as any).__queryClient
      .getQueryCache()
      .getAll()
      .map((q: any) => q.queryKey.join(':')),
  )

test('a query collected while hidden is fetched again before the reveal', async ({
  page,
}) => {
  await gotoApp(page)
  await goQuery(page, '1')
  await expect(visible(page, 'todo')).toHaveText('todo 1 v1')
  await page.getByRole('button', { name: 'Bump server version' }).click()

  await nav(page, '/xyz')
  // The hidden view unsubscribed its observer, so the query was collected.
  await expect.poll(() => cachedQueries(page)).toEqual([])

  const stop = await recordFrames(page, '[data-testid="query-view"]')
  await goQuery(page, '1')
  await expect(visible(page, 'todo')).toHaveText('todo 1 v2')
  expect(await mounts(page, 'query')).toBe(kept ? 1 : 2)
  const frames = (await stop()).flat()
  expect(frames.some((view) => view.loaded === '1|v1')).toBe(false)
})

test('a `loaderDeps` change while hidden mounts its own view without the old key', async ({
  page,
}) => {
  await gotoApp(page)
  await goQuery(page, '1')
  await expect(visible(page, 'todo')).toHaveText('todo 1 v1')
  await nav(page, '/xyz')

  const stop = await recordFrames(page, '[data-testid="query-view"]')
  await goQuery(page, '2')
  await expect(visible(page, 'todo')).toHaveText('todo 2 v1')
  // `id` is in `loaderDeps`: a new match, so a new view, like the data cache.
  expect(await mounts(page, 'query')).toBe(2)
  for (const view of (await stop()).flat()) {
    expect(view.id).toBe('2')
    expect(view.loaded).not.toMatch(/^1\|/)
  }
})

test('a mutation started before hiding settles and refreshes on reveal', async ({
  page,
}) => {
  await gotoApp(page)
  await goQuery(page, '1')
  await expect(visible(page, 'todo')).toHaveText('todo 1 v1')
  await page.getByRole('button', { name: 'Save (400 ms mutation)' }).click()
  await expect(visible(page, 'mutation-status')).toHaveText('pending')
  await nav(page, '/xyz')
  await page.waitForTimeout(600)

  await goQuery(page, '1')
  await expect(visible(page, 'todo')).toHaveText('todo 1 v2')
  // Kept-alive views keep their mutation state across hide/reveal.
  await expect(visible(page, 'mutation-status')).toHaveText(
    kept ? 'success' : 'idle',
  )
})
