import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

/**
 * Factory wrapper whose module also owns a Zod schema. Resolving the wrapper
 * while compiling a server function makes the compiler walk into this module
 * and its Zod import.
 */
export const countSchema = z.object({
  count: z.coerce.number().int().min(0),
})

export const defineServerFn = createServerFn