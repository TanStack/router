import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { CodeSplitStyledBox } from '../components/CodeSplitStyledBox'

export const Route = createFileRoute('/')({
  component: Home,
})

function Home() {
  const [loaded, setLoaded] = useState(false)

  // Compile the sibling route from the client so it is already known when the
  // browser navigates there.
  useEffect(() => {
    let active = true
    void import('./server-fn-zod').then(() => {
      if (active) setLoaded(true)
    })
    return () => {
      active = false
    }
  }, [])

  return (
    <div>
      <h1 data-testid="home-heading">Dev SSR Styles Test</h1>
      {loaded && (
        <p data-testid="sibling-route-loaded">Sibling route compiled</p>
      )}
      <CodeSplitStyledBox />
    </div>
  )
}
