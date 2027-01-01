import { For, createSignal, lazy, onMount } from 'solid-js'
import { Hydrate } from '@tanstack/solid-start'
import { interaction, never, visible } from '@tanstack/solid-start/hydration'
import { Comment } from './Comment'

const LateComment = lazy(() => import('./LateComment'))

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
                <Comment text={`Reply to ${text}`} />
              </Hydrate>
            </div>
          </Hydrate>
        )}
      </For>
      <Hydrate when={never()}>
        <p>Static</p>
      </Hydrate>
      <LateComment />
    </section>
  )
}
