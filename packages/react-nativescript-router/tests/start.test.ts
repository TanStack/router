import { afterEach, describe, expect, test, vi } from 'vitest'
import { startReactApp } from '@nativescript-community/react'
import { startNativeScriptApp } from '../src/start'
import type { AnyRouter } from '@tanstack/react-router/native'

vi.mock('@nativescript/core', () => ({ Application: {} }))
vi.mock('@nativescript-community/react', () => ({
  render: vi.fn(),
  startReactApp: vi.fn(),
}))
vi.mock('../src/NativeScriptRouterProvider', () => ({
  NativeScriptRouterProvider: () => null,
}))

type HmrGlobal = typeof globalThis & { __NS_HMR_ON_UPDATE__?: unknown }

afterEach(() => {
  delete (globalThis as HmrGlobal).__NS_HMR_ON_UPDATE__
})

describe('startNativeScriptApp', () => {
  test('installs the HMR hook before awaiting initialization', async () => {
    let finishInitialize: () => void = () => undefined
    const started = startNativeScriptApp({
      router: { routesById: {} } as unknown as AnyRouter,
      initialize: () =>
        new Promise<void>((resolve) => {
          finishInitialize = resolve
        }),
    })

    expect((globalThis as HmrGlobal).__NS_HMR_ON_UPDATE__).toBeTypeOf(
      'function',
    )
    expect(startReactApp).not.toHaveBeenCalled()

    finishInitialize()
    await started
    expect(startReactApp).toHaveBeenCalledOnce()
  })
})
