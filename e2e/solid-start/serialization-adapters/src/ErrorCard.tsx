import { ClientOnly, useRouter } from '@tanstack/solid-router'
import { CustomError } from './CustomError'
import type { ErrorComponentProps } from '@tanstack/solid-router'

export function ErrorCard({ error }: ErrorComponentProps) {
  const router = useRouter()
  const detail =
    error instanceof CustomError ? `${error.foo}:${error.bar}` : error.message
  return (
    <section>
      <button data-error={detail} onClick={() => router.invalidate()}>
        Retry
      </button>
      <ClientOnly>
        <span data-testid="error-ready">{detail}</span>
      </ClientOnly>
    </section>
  )
}
