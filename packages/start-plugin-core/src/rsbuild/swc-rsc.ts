import { RSBUILD_PROVIDER_QUERY_RE, RSBUILD_RSC_LAYERS } from './planning'
import type { ModifyRspackConfigFn, Rspack } from '@rsbuild/core'

type RspackConfig = Parameters<ModifyRspackConfigFn>[0]
type RspackRule = Rspack.RuleSetRule
type RspackUseItem = Rspack.RuleSetUseItem

const isRspackRule = (
  rule: NonNullable<RspackConfig['module']['rules']>[number],
): rule is RspackRule => !!rule && rule !== '...'

// Rspack's builtin SWC loader: `rspackExperiments` is its own option (the npm
// `swc-loader` hands its options to `@swc/core`, which rejects the field)
const isSwcLoader = (loader: RspackUseItem): boolean =>
  !!loader &&
  (typeof loader === 'string' ? loader : loader.loader) === 'builtin:swc-loader'

/** A rule's `use` with `rspackExperiments.reactServerComponents` on in its SWC loaders (copies). */
function withReactServerComponents(use: RspackRule['use']): RspackRule['use'] {
  const enable = (item: RspackUseItem): RspackUseItem => {
    if (!item || !isSwcLoader(item)) {
      return item
    }
    const loader = typeof item === 'string' ? { loader: item } : item
    // Rspack's string form of the options is their JSON
    const options =
      typeof loader.options === 'string'
        ? (JSON.parse(loader.options) as Record<string, any>)
        : (loader.options ?? {})
    const experiments =
      options.rspackExperiments && typeof options.rspackExperiments === 'object'
        ? options.rspackExperiments
        : {}
    const current = experiments.reactServerComponents
    return {
      ...loader,
      options: {
        ...options,
        rspackExperiments: {
          ...experiments,
          reactServerComponents:
            current && typeof current === 'object' && !Array.isArray(current)
              ? { ...current }
              : {},
        },
      },
    }
  }
  return (
    Array.isArray(use) ? use.map(enable) : enable(use as RspackUseItem)
  ) as RspackRule['use']
}

/**
 * Walk the rspack config's module.rules and turn on
 * `rspackExperiments.reactServerComponents` in SWC loaders: in every one
 * (`all`), or only for the RSC provider subtree (`rsc-subtree`: the server
 * fn provider modules and the modules the RSC layer imports).
 *
 * Recurses into `rules` and `oneOf` arrays: rsbuild nests the main SWC
 * loader inside a `oneOf` rule (e.g. separate branches for asset/source vs
 * javascript/auto), and an app's rule may sit anywhere. A rule's
 * `loader`/`options` shorthand and a string use item count as the loader
 * they name; string options are Rspack's JSON form.
 *
 * A rule keeps its conditions and its other effects: its `use` and
 * `resolve` move into a nested rule whose `oneOf` picks them per module
 * (Rspack applies a rule's own effects, then its `rules`, then its
 * `oneOf`: the loader order stays).
 *
 * Returns the rules whose `use` is a function: what it gives is known per
 * module only, so their SWC loaders keep their options.
 */
export function enableSwcReactServerComponents(
  config: RspackConfig,
  scope: 'all' | 'rsc-subtree',
): Array<RspackRule> {
  const unread: Array<RspackRule> = []
  const processRules = (rules: Array<unknown>): void => {
    for (const rule of rules as Array<RspackRule | '...'>) {
      if (!isRspackRule(rule)) {
        continue
      }
      processRules(rule.rules ?? [])
      processRules(rule.oneOf ?? [])
      if (rule.loader && isSwcLoader(rule.loader)) {
        // the `loader`/`options` shorthand, as the `use` it stands for
        const { loader, options } = rule
        const shorthand: Partial<
          Record<'loader' | 'options' | 'use', unknown>
        > = rule
        delete shorthand.loader
        delete shorthand.options
        shorthand.use = [{ loader, options }]
      }
      const { use, resolve } = rule
      if (typeof use === 'function') {
        unread.push(rule)
        continue
      }
      if (!use || !(Array.isArray(use) ? use : [use]).some(isSwcLoader)) {
        continue
      }
      if (scope === 'all') {
        rule.use = withReactServerComponents(use)
        continue
      }
      const rscUse = withReactServerComponents(use)
      // (a nested rule's `use` runs at its own stage: the rule's)
      const stage = rule.enforce && { enforce: rule.enforce }
      delete rule.use
      delete rule.resolve
      rule.rules = [
        {
          oneOf: [
            {
              resourceQuery: RSBUILD_PROVIDER_QUERY_RE,
              use: rscUse,
              ...stage,
              ...(resolve && { resolve }),
            },
            {
              issuerLayer: RSBUILD_RSC_LAYERS.rsc,
              use: rscUse,
              ...stage,
              ...(resolve && { resolve }),
            },
            { use, ...stage, ...(resolve && { resolve }) },
          ],
        },
        ...(rule.rules ?? []),
      ]
    }
  }
  processRules((config.module.rules ??= []))
  return unread
}

/** A rule as a warning names it: its conditions (`{ test: /\.custom$/ }`). */
export function describeRule(rule: RspackRule): string {
  const conditions = Object.entries(rule)
    .filter(
      ([key, value]) =>
        value !== undefined &&
        key !== 'use' &&
        key !== 'rules' &&
        key !== 'oneOf' &&
        key !== 'options',
    )
    .map(
      ([key, value]) =>
        `${key}: ${
          value instanceof RegExp
            ? String(value)
            : typeof value === 'function'
              ? 'a function'
              : JSON.stringify(value)
        }`,
    )
  return `{ ${conditions.join(', ')} }`
}
