import { describe, expect, test } from 'vitest'
import {
  describeRule,
  enableSwcReactServerComponents,
} from '../../src/rsbuild/swc-rsc'

describe('enableSwcReactServerComponents', () => {
  test('keeps the function fields of the rule and of its loader options', () => {
    const optionFn = () => 'kept'
    const ruleFn = () => true
    const rules = [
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
    ]

    const rule = enableSwcReactServerComponents(rules, 'rsc-subtree')
      .rules[0] as any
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
      const { rules } = enableSwcReactServerComponents([rule], scope)
      const flagged = swcLoaders(rules).map(
        (loader) => loader.options?.rspackExperiments?.reactServerComponents,
      )
      // `rsc-subtree`: the RSC branches flagged, the last branch as written
      expect(flagged).toEqual(scope === 'all' ? [{}] : [{}, {}, undefined])
    }
  })
})

describe('describeRule', () => {
  // (the warning of each rule whose `use` is a function is printed once per name)
  test('names the RegExps of a nested condition', () => {
    expect([
      describeRule({ test: [/\.a$/], use: () => [] }),
      describeRule({ test: [/\.b$/], use: () => [] }),
    ]).toEqual(['{ test: [/\\.a$/] }', '{ test: [/\\.b$/] }'])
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
