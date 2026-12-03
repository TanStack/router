import { RSBUILD_PROVIDER_QUERY_RE, RSBUILD_RSC_LAYERS } from './planning'
import type { ModifyRspackConfigFn, Rspack } from '@rsbuild/core'

type RspackConfig = Parameters<ModifyRspackConfigFn>[0]
type RspackRule = Rspack.RuleSetRule
type RspackUseItem = Rspack.RuleSetUseItem

const isRspackRule = (
  rule: NonNullable<RspackConfig['module']['rules']>[number],
): rule is RspackRule => !!rule && rule !== '...'

// Rspack's builtin SWC loader, its request's query aside: `rspackExperiments`
// is its own option (the npm `swc-loader` hands its options to `@swc/core`,
// which rejects the field)
const isSwcLoader = (loader: RspackUseItem): boolean =>
  !!loader &&
  (typeof loader === 'string' ? loader : loader.loader).split('?', 1)[0] ===
    'builtin:swc-loader'

/** Rspack's string form of a loader's options is their JSON (null: options Rspack itself would refuse). */
function parsedOptions(options: string): Record<string, any> | null {
  try {
    return JSON.parse(options) as Record<string, any>
  } catch {
    return null
  }
}

/** A rule's `use` with `rspackExperiments.reactServerComponents` on in its SWC loaders (copies). */
function withReactServerComponents(use: RspackRule['use']): RspackRule['use'] {
  const enable = (item: RspackUseItem): RspackUseItem => {
    if (!item || !isSwcLoader(item)) {
      return item
    }
    const loader = typeof item === 'string' ? { loader: item } : item
    const options =
      typeof loader.options === 'string'
        ? parsedOptions(loader.options)
        : (loader.options ?? {})
    if (options === null) {
      return item
    }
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
 * The rules `rules` with `rspackExperiments.reactServerComponents` on in their
 * SWC loaders: in every one (`all`), or only for the RSC provider subtree
 * (`rsc-subtree`: the server fn provider modules and the modules the RSC
 * layer imports). New rule objects: a rule object two environments' configs
 * share is the app's, and each environment gets its own rewrite.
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
 * `unread`: the rules whose `use` is a function: what it gives is known per
 * module only, so their SWC loaders keep their options.
 */
export function enableSwcReactServerComponents(
  rules: ReadonlyArray<unknown>,
  scope: 'all' | 'rsc-subtree',
): { rules: Array<unknown>; unread: Array<RspackRule> } {
  const unread: Array<RspackRule> = []
  const rewrite = (list: ReadonlyArray<unknown>): Array<unknown> =>
    (list as ReadonlyArray<RspackRule | '...'>).map((rule) =>
      isRspackRule(rule) ? rewriteRule(rule) : rule,
    )
  const rewriteRule = (rule: RspackRule): RspackRule => {
    const next: RspackRule = { ...rule }
    if (rule.rules) {
      next.rules = rewrite(rule.rules) as RspackRule['rules']
    }
    if (rule.oneOf) {
      next.oneOf = rewrite(rule.oneOf) as RspackRule['oneOf']
    }
    if (next.loader && isSwcLoader(next.loader)) {
      // the `loader`/`options` shorthand, as the `use` it stands for
      const { loader, options } = next
      const shorthand: Partial<Record<'loader' | 'options' | 'use', unknown>> =
        next
      delete shorthand.loader
      delete shorthand.options
      shorthand.use = [{ loader, options }]
    }
    const { use, resolve } = next
    if (typeof use === 'function') {
      unread.push(rule)
      return next
    }
    if (!use || !(Array.isArray(use) ? use : [use]).some(isSwcLoader)) {
      return next
    }
    if (scope === 'all') {
      next.use = withReactServerComponents(use)
      return next
    }
    const rscUse = withReactServerComponents(use)
    // (a nested rule's `use` runs at its own stage: the rule's)
    const stage = next.enforce && { enforce: next.enforce }
    delete next.use
    delete next.resolve
    next.rules = [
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
      ...(next.rules ?? []),
    ]
    return next
  }
  return { rules: rewrite(rules), unread }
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
    .map(([key, value]) => `${key}: ${describeCondition(value)}`)
  return `{ ${conditions.join(', ')} }`
}

/** A condition as a warning names it: its RegExps and functions, nested too. */
function describeCondition(value: unknown): string {
  if (value instanceof RegExp) {
    return String(value)
  }
  if (typeof value === 'function') {
    return 'a function'
  }
  if (Array.isArray(value)) {
    return `[${value.map(describeCondition).join(', ')}]`
  }
  if (value && typeof value === 'object') {
    return `{ ${Object.entries(value)
      .map(([key, nested]) => `${key}: ${describeCondition(nested)}`)
      .join(', ')} }`
  }
  // (`undefined` has no JSON)
  return String(JSON.stringify(value))
}
