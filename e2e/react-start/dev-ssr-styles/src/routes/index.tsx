import { useEffect } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { CodeSplitStyledBox } from '../components/CodeSplitStyledBox'

export const Route = createFileRoute('/')({
  component: Home,
})

function Home() {
  // Compile the sibling route from the client so it is already known when the
  // browser navigates there.
  useEffect(() => {
    void import('./server-fn-zod')
  }, [])

  return (
    <div>
      <h1 data-testid="home-heading">Dev SSR Styles Test</h1>
      <CodeSplitStyledBox />
    </div>
  )
}
