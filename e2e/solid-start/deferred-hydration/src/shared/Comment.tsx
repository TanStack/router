import { createSignal, onMount } from 'solid-js'

export function Comment(props: { text: string }) {
  const [hydrated, setHydrated] = createSignal(false)
  const [likes, setLikes] = createSignal(0)

  onMount(() => setHydrated(true))

  return (
    <button
      data-testid="comment"
      data-hydrated={hydrated()}
      onClick={() => setLikes((prev) => prev + 1)}
    >
      {props.text}, likes: {likes()}
    </button>
  )
}
