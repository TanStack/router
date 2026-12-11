import { count } from './telemetry'

export const sleep = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms))

/** Simulated backend state that tests and the UI can mutate. */
export const server = { version: 1 }

export const auth = { user: null as string | null }

export async function fetchUser(userId: string, q: string) {
  count(`loader:user:${userId}`)
  await sleep(50)
  return { userId, q, name: `User ${userId}`, results: `results for "${q}"` }
}
