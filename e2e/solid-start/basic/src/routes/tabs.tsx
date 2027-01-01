import { For, createMemo } from 'solid-js'
import { Link, createFileRoute, useOutlet } from '@tanstack/solid-router'
import type { OutletPage } from '@tanstack/solid-router'

export const Route = createFileRoute('/tabs')({
  component: Tabs,
})

// Every tab that has been visited stays mounted.
function Tabs() {
  const outlet = useOutlet()
  const pages = createMemo<Array<OutletPage>>((pages) => {
    const page = outlet()
    return !page || pages.some(({ key }) => key === page.key)
      ? pages
      : [...pages, page]
  }, [])

  return (
    <>
      <Link to="/tabs/$tab" params={{ tab: 'first' }}>
        First tab
      </Link>{' '}
      <Link to="/tabs/$tab" params={{ tab: 'second' }}>
        Second tab
      </Link>
      <For each={pages()}>
        {({ key, Page }) => (
          <div hidden={key !== outlet()?.key}>
            <Page />
          </div>
        )}
      </For>
    </>
  )
}
