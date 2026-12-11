import { expect, test } from 'vitest'
import { build, head, renderAtEntry, rootRoute } from '../build-harness'

test('keeps imports used by an inferred page model out of the entry bundle', async () => {
  const app = await build({
    bundler: 'vite',
    env: 'client',
    files: {
      'badge.ts': `console.log('STATUS_BADGE_MODULE')
export function renderStatusBadge() { return 'ready' }`,
      'routes/__root.tsx': rootRoute,
      'routes/items.tsx': `${head}import { renderStatusBadge } from '../badge'

function useActiveItemColumns() {
  return renderStatusBadge()
}

function useItemsPageController() {
  return { status: useActiveItemColumns() }
}

type ItemsPageModel = ReturnType<typeof useItemsPageController>

function ItemsPageView({ status }: ItemsPageModel) {
  return <span>{status}</span>
}

function ItemsPage() {
  const model = useItemsPageController()
  return <ItemsPageView status={model.status} />
}

export const Route = createFileRoute('/items')({ component: ItemsPage })
`,
      'entry.ts': renderAtEntry,
    },
  })

  expect(app.where('STATUS_BADGE_MODULE')).toBe('lazy')
})
