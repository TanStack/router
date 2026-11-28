import { expect, test } from 'vitest'
import { SettleTimeout, settleTimeoutIn } from '../src/run-node'

test('settleTimeoutIn finds a SettleTimeout a wrapper carries, also through a cycle of causes', () => {
  const timeout = new SettleTimeout('a wait ran out of time')
  const cyclic = new Error('wrapper', { cause: new Error('inner') })
  ;(cyclic.cause as Error).cause = cyclic
  expect(settleTimeoutIn(cyclic)).toBeUndefined()
  ;(cyclic.cause as Error & { errors?: unknown }).errors = [timeout]
  expect(settleTimeoutIn({ error: cyclic })).toBe(timeout)
})
