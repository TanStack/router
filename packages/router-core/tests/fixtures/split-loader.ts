import { vi } from 'vitest'

export const loader = vi.fn(
  ({ params }: { params: { id: string } }) => params.id,
)
