import { createFileRoute } from '@tanstack/react-router'

const before = '(window.INLINE_SCRIPT_ORDER ??= []).push("before")'
const after = '(window.INLINE_SCRIPT_ORDER ??= []).push("after")'

export const Route = createFileRoute('/inline-scripts')({
  head: () => ({
    scripts: [
      {
        children:
          'window.INLINE_SCRIPT_1 = true; console.log("Inline script 1 executed");',
      },
      {
        children:
          'window.INLINE_SCRIPT_2 = "test"; console.log("Inline script 2 executed");',
        type: 'text/javascript',
      },
      { children: before, noModule: true },
      { children: before },
      { children: after },
      { children: after, noModule: true },
    ],
  }),
  component: InlineScriptsComponent,
})

function InlineScriptsComponent() {
  return (
    <div className="p-2">
      <h3 data-testid="inline-scripts-test-heading">Inline Scripts Test</h3>
      <p>This route tests inline script duplication prevention.</p>
    </div>
  )
}
