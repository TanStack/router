import { describe, expect, test } from 'vitest'
import { enableSwcReactServerComponents } from '../../src/rsbuild/swc-rsc'

describe('enableSwcReactServerComponents', () => {
  test('keeps the function fields of the rule and of its loader options', () => {
    const optionFn = () => 'kept'
    const ruleFn = () => true
    const config = {
      module: {
        rules: [
          {
            test: /\.[jt]sx?$/,
            issuer: ruleFn,
            use: [
              {
                loader: 'builtin:swc-loader',
                options: {
                  optionFn,
                },
              },
            ],
          },
        ],
      },
      resolve: {},
    } as any

    expect(() => {
      enableSwcReactServerComponents(config, 'rsc-subtree')
    }).not.toThrow()

    const rule = config.module.rules[0]
    const oneOf = rule.rules[0].oneOf
    expect(oneOf).toHaveLength(3)
    expect(rule.issuer).toBe(ruleFn)
    expect(oneOf[0].use[0].options.optionFn).toBe(optionFn)
    expect(
      oneOf[0].use[0].options.rspackExperiments.reactServerComponents,
    ).toEqual({})
    expect(oneOf[2].use[0].options.rspackExperiments).toBeUndefined()
  })

  // Rspack's equivalent spellings of one SWC rule all get the flag.
  test.each([
    { shape: 'use: [{ loader }]', rule: { use: [{ loader: SWC }] } },
    { shape: 'nested rules', rule: { rules: [{ use: [{ loader: SWC }] }] } },
    { shape: 'nested oneOf', rule: { oneOf: [{ use: [{ loader: SWC }] }] } },
    { shape: 'loader shorthand', rule: { loader: SWC, options: { a: 1 } } },
    { shape: 'use string', rule: { use: SWC } },
    { shape: 'use string item', rule: { use: [SWC] } },
  ])('$shape: every SWC loader gets reactServerComponents', ({ rule }) => {
    for (const scope of ['all', 'rsc-subtree'] as const) {
      const config = {
        module: { rules: [structuredClone(rule)] },
        resolve: {},
      } as any
      enableSwcReactServerComponents(config, scope)
      const flagged = swcLoaders(config.module.rules).map(
        (loader) => loader.options?.rspackExperiments?.reactServerComponents,
      )
      // `rsc-subtree`: the RSC branches flagged, the last branch as written
      expect(flagged).toEqual(
        scope === 'all' ? [{}] : [{}, {}, undefined],
      )
    }
  })
})

const SWC = 'builtin:swc-loader'

/** The SWC loader items of `rules`, nested ones included, in order. */
function swcLoaders(rules: Array<any>): Array<any> {
  return rules.flatMap((rule) => [
    ...[rule.use ?? []]
      .flat()
      .filter((item: any) => (item?.loader ?? item) === SWC),
    ...(rule.loader === SWC ? [rule] : []),
    ...swcLoaders(rule.rules ?? []),
    ...swcLoaders(rule.oneOf ?? []),
  ])
}
