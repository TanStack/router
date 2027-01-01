import { Hydrate } from '@tanstack/solid-start'
import { never, visible } from '@tanstack/solid-start/hydration'
import { Comment } from './Comment'

export default function NestedComment(props: { text: string }) {
  return (
    <>
      <Hydrate when={visible()}>
        <Comment text={props.text} />
      </Hydrate>
      <Hydrate when={never()}>
        <p data-testid="static">{props.text}</p>
      </Hydrate>
    </>
  )
}
