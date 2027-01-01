import { ClientOnly, createFileRoute } from '@tanstack/react-router'
import { ResetScrollFalseList } from '../-components/reset-scroll-false-list'

export const Route = createFileRoute('/(tests)/reset-scroll-false-a')({
  component: Component,
})

function Component() {
  return (
    <div className="p-2">
      <h3>reset-scroll-false-a</h3>
      <ClientOnly>
        <span data-testid="reset-scroll-false-a-hydrated" hidden />
      </ClientOnly>
      <ResetScrollFalseList to="/reset-scroll-false-b" />
    </div>
  )
}
