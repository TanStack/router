import { Hydrate } from '@tanstack/solid-start'
import { visible } from '@tanstack/solid-start/hydration'
import { Comment } from './Comment'

export default function LateComment() {
  return (
    <Hydrate when={visible()}>
      <Comment text="Late" />
    </Hydrate>
  )
}
