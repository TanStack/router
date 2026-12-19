// @vitest-environment node
import { expect, test } from 'vitest'
import {
  any,
  createTrigger,
  focus,
  hover,
  idle,
  media,
  mount,
  visible,
  whileVisible,
} from '../src/triggers'
import type { PreloadTrigger } from '../src/triggers'

test('a shared policy can distinguish factories on the server', () => {
  const setup = () => {}
  const first = createTrigger(setup)
  const second = createTrigger(setup)
  const policy = new Map<PreloadTrigger, string>([
    [hover, 'hover'],
    [focus, 'focus'],
    [first, 'first'],
    [second, 'second'],
  ])
  expect(policy.get(hover)).toBe('hover')
  expect(policy.get(first)).toBe('first')
})

test('SSR reuses one inert leaf without reading browser options', () => {
  const options = {
    get delay(): number {
      throw new Error('client-only dwell')
    },
    get timeout(): number {
      throw new Error('client-only timeout')
    },
  }
  const leaf = idle()
  expect(hover()).toBe(leaf)
  expect(hover(options)).toBe(leaf)
  expect(idle(options)).toBe(leaf)
  expect(visible(options)).toBe(leaf)
  expect(mount()).toBe(leaf)
  expect(whileVisible(media('all'))).toBe(leaf)
  expect(createTrigger(({ fire }) => fire())()).toBe(leaf)
})

test('SSR retains nested Start children without collecting browser events', () => {
  const condition = { _t: 'condition' } as const
  const interaction = {
    _t: 'interaction' as const,
    get events(): never {
      throw new Error('client-only events')
    },
  }
  const group = any(idle(), any(condition, interaction))
  expect(group.triggers[1].triggers[0]).toBe(condition)
  expect(group.triggers[1].triggers[1]).toBe(interaction)
})
