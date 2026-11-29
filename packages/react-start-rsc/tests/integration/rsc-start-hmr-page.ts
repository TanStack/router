/**
 * `/`: a server fn returning `handler`, called by loader and page, the
 * page's `text` and a counter. With `baseFrom`, the fn is built on that
 * module's `base` export and the page shows its `baseText`.
 */
export const route = (
  handler: string,
  text: string,
  baseFrom?: string,
) => `import { createFileRoute } from '@tanstack/react-router'
${baseFrom === undefined ? `import { createServerFn } from '@tanstack/react-start'` : `import { base, baseText } from '${baseFrom}'`}
import { useState } from 'react'
const getLabel = ${baseFrom === undefined ? 'createServerFn()' : 'base'}.handler(() => '${handler}')
export const Route = createFileRoute('/')({
  loader: () => getLabel(),
  component: Page,
})
function Page() {
  const label = Route.useLoaderData()
  const [called, setCalled] = useState('')
  const [count, setCount] = useState(0)
  return (
    <main>
      <p data-testid="text">${text} {label}</p>
${baseFrom === undefined ? '' : `      <p data-testid="base">{baseText}</p>\n`}      <p data-testid="called">called {called}</p>
      <button data-testid="call" onClick={() => getLabel().then((answer) => setCalled('${text} ' + answer))}>call</button>
      <button data-testid="count" onClick={() => setCount(count + 1)}>count {count}</button>
    </main>
  )
}
`
