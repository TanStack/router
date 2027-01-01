import { For, createSignal, lazy, onMount } from 'solid-js'
import { Hydrate } from '@tanstack/solid-start'
import { interaction, visible } from '@tanstack/solid-start/hydration'
import { Comment } from './Comment'
import NestedComment from './NestedComment'

const LastComment = lazy(() => import('./NestedComment'))

// Comes before `LastComment` in the page, but is loaded after it
const LateComment = lazy(async () => {
  await LastComment.preload()
  return import('./NestedComment')
})

export function Comments() {
  const [comments, setComments] = createSignal(['First', 'Second'])
  const [hydrated, setHydrated] = createSignal(false)

  onMount(() => setHydrated(true))

  return (
    <section data-testid="comments" data-hydrated={hydrated()}>
      <button onClick={() => setComments((prev) => ['New', ...prev])}>
        Add
      </button>
      <For each={comments()}>
        {(text) => (
          <Hydrate when={interaction()} fallback={<p>Loading</p>}>
            <div>
              <Comment text={text} />
              <Hydrate when={visible()}>
                <NestedComment text={`Reply to ${text}`} />
              </Hydrate>
            </div>
          </Hydrate>
        )}
      </For>
      <LateComment text="Late" />
      <LastComment text="Last" />
    </section>
  )
}
