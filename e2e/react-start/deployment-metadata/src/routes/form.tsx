import { createFileRoute } from '@tanstack/react-router'
import { readQueryCarrierForm } from '~/serverFns'

export const Route = createFileRoute('/form')({
  component: Form,
})

function Form() {
  return (
    <form
      data-testid="carrier-form"
      method="POST"
      action={readQueryCarrierForm.url}
    >
      <input type="hidden" name="field" value="value" />
      <button type="submit" data-testid="submit-carrier-form">
        Submit (native)
      </button>
    </form>
  )
}
