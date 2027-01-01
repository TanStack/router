import * as React from 'react'
import { Link, createFileRoute, useOutlet } from '@tanstack/react-router'

export const Route = createFileRoute('/tabs')({
  component: Tabs,
})

// Every tab that has been visited stays mounted.
function Tabs() {
  const outlet = useOutlet()
  const [pages, setPages] = React.useState<Array<React.ReactElement>>([])
  if (outlet && !pages.some((page) => page.key === outlet.key)) {
    setPages([...pages, outlet])
  }

  return (
    <>
      <Link to="/tabs/$tab" params={{ tab: 'first' }}>
        First tab
      </Link>{' '}
      <Link to="/tabs/$tab" params={{ tab: 'second' }}>
        Second tab
      </Link>
      {pages.map((page) => (
        <React.Activity
          key={page.key}
          mode={page.key === outlet?.key ? 'visible' : 'hidden'}
        >
          {page}
        </React.Activity>
      ))}
    </>
  )
}
