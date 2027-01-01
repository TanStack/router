import * as Vue from 'vue'
import { cleanup, render, screen } from '@testing-library/vue'
import { afterEach, expect, test } from 'vitest'
import {
  Await,
  CatchBoundary,
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'

afterEach(cleanup)

function openAwait(first: Promise<string>) {
  const promise = Vue.shallowRef(first)
  const App = Vue.defineComponent(() => () => (
    <CatchBoundary
      getResetKey={() => ''}
      errorComponent={({ error }: { error: unknown }) => (
        <p>Failed: {String(error)}</p>
      )}
      children={
        <div>
          <Vue.Suspense>
            {{
              default: () => (
                <Await
                  promise={promise.value}
                  children={(result: unknown) => <p>{String(result)}</p>}
                />
              ),
              fallback: () => <p>Loading...</p>,
            }}
          </Vue.Suspense>
        </div>
      }
    />
  ))
  render(<App />)
  return promise
}

test('the result of a new promise replaces the old one', async () => {
  const promise = openAwait(Promise.resolve('first'))
  expect(await screen.findByText('first')).toBeInTheDocument()

  let resolveSecond!: (result: string) => void
  promise.value = new Promise((resolve) => (resolveSecond = resolve))
  await Vue.nextTick()
  expect(screen.getByText('first')).toBeInTheDocument()

  resolveSecond('second')
  expect(await screen.findByText('second')).toBeInTheDocument()
  expect(screen.queryByText('first')).not.toBeInTheDocument()
})

test('an old promise changes nothing after a new one has replaced it', async () => {
  let resolveFirst!: (result: string) => void
  const promise = openAwait(new Promise((resolve) => (resolveFirst = resolve)))
  expect(await screen.findByText('Loading...')).toBeInTheDocument()

  promise.value = Promise.resolve('second')
  expect(await screen.findByText('second')).toBeInTheDocument()

  resolveFirst('first')
  await new Promise((resolve) => setTimeout(resolve))
  expect(screen.getByText('second')).toBeInTheDocument()
})

test('an error boundary gets the error of the first promise', async () => {
  openAwait(Promise.reject(new Error('no answer')))
  expect(
    await screen.findByText('Failed: Error: no answer'),
  ).toBeInTheDocument()
})

test('an error boundary gets the error of a new promise', async () => {
  const promise = openAwait(Promise.resolve('first'))
  expect(await screen.findByText('first')).toBeInTheDocument()

  promise.value = Promise.reject(new Error('no answer'))
  expect(
    await screen.findByText('Failed: Error: no answer'),
  ).toBeInTheDocument()
})

test('a page that loads again shows its new data instead of the cancelled request', async () => {
  const answers: Array<(comment: string) => void> = []
  // Like `fetch(url, { signal })`.
  const request = (signal: AbortSignal) =>
    new Promise<string>((resolve, reject) => {
      answers.push(resolve)
      signal.addEventListener('abort', () => reject(signal.reason))
    })
  const root = createRootRoute({ component: Outlet })
  const post = createRoute({
    getParentRoute: () => root,
    path: '/',
    loader: ({ abortController }) => ({
      comment: request(abortController.signal),
    }),
    component: Vue.defineComponent({
      setup() {
        const data = post.useLoaderData()
        return () => (
          <Vue.Suspense>
            {{
              default: () => (
                <Await
                  promise={(data.value as { comment: Promise<string> }).comment}
                  children={(comment: unknown) => <p>{String(comment)}</p>}
                />
              ),
              fallback: () => <p>Loading...</p>,
            }}
          </Vue.Suspense>
        )
      },
    }),
    errorComponent: ({ error }: { error: unknown }) => (
      <p>Failed: {String(error)}</p>
    ),
  })
  const router = createRouter({
    routeTree: root.addChildren([post]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Loading...')).toBeInTheDocument()

  await router.invalidate()
  answers[1]!('Second comment')
  expect(await screen.findByText('Second comment')).toBeInTheDocument()
})
