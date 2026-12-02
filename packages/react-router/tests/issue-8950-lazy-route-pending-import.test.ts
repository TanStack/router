// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { lazyRouteComponent } from '../src/lazyRouteComponent'

describe('lazyRouteComponent server import cache (#8950)', () => {
  it('does not reuse a pending server import across loads', async () => {
    let resolveSecond: (value: { default: () => null }) => void
    const importer = vi
      .fn<() => Promise<{ default: () => null }>>()
      .mockImplementationOnce(() => new Promise(() => {}))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve
          }),
      )

    const Page = lazyRouteComponent(importer)
    const first = Page.preload?.()
    const second = Page.preload?.()

    expect(first).not.toBe(second)
    expect(importer).toHaveBeenCalledTimes(2)

    const Comp = () => null
    resolveSecond!({ default: Comp })
    await second

    expect(Page.preload?.()).toBe(second)
    expect(importer).toHaveBeenCalledTimes(2)
  })

  it('keeps a resolved module when a competing import rejects afterwards', async () => {
    let resolveSecond: (value: { default: () => null }) => void
    let rejectFirst: (reason: Error) => void
    const importer = vi
      .fn<() => Promise<{ default: () => null }>>()
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectFirst = reject
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve
          }),
      )

    const Page = lazyRouteComponent(importer)
    const first = Page.preload?.()
    const second = Page.preload?.()

    resolveSecond!({ default: () => null })
    await second

    rejectFirst!(new Error('temporary import failure'))
    await first?.catch(() => {})

    expect(() => (Page as any)({})).not.toThrow()
  })

  it('clears an earlier failure when a competing import resolves', async () => {
    let resolveSecond: (value: { default: () => null }) => void
    let rejectFirst: (reason: Error) => void
    const importer = vi
      .fn<() => Promise<{ default: () => null }>>()
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectFirst = reject
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve
          }),
      )

    const Page = lazyRouteComponent(importer)
    const first = Page.preload?.()
    const second = Page.preload?.()

    rejectFirst!(new Error('temporary import failure'))
    await first?.catch(() => {})

    resolveSecond!({ default: () => null })
    await second

    expect(() => (Page as any)({})).not.toThrow()
  })
})
