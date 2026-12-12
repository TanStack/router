import { z } from 'zod'

export const schema = z.object({ count: z.coerce.number().int().min(0) })
