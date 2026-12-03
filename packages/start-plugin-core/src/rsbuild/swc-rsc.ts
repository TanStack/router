import { RSBUILD_RSC_LAYERS } from './planning'
import type { ModifyRspackConfigFn, Rspack } from '@rsbuild/core'

type RspackConfig = Parameters<ModifyRspackConfigFn>[0]
type RspackRule = Rspack.RuleSetRule
type RspackUseItem = Rspack.RuleSetUseItem

const isRspackRule = (
  rule: NonNullable<RspackConfig['module']['rules']>[number],
): rule is RspackRule => !!rule && rule !== '...'

const isSwcLoader = (loader: RspackUseItem): boolean =>
  !!loader &&
  (typeof loader === 'string' ? loader : loader.loader).includes('swc-loader')

/** A rule's `use` with `rspackExperiments.reactServerComponents` on in its SWC loaders (copies). */
function withReactServerComponents(use: RspackRule['use']): RspackRule['use'] {
  const enable = (loader: RspackUseItem): RspackUseItem => {
    if (!isSwcLoader(loader) || !loader || typeof loader === 'string') {
      return loader
    }
    const options =
      loader.options && typeof loader.options === 'object' ? loader.options : {}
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
 * fn provider modules and the modules the RSC layer imports; route-split
 * modules resolve with the default conditions).
 *
 * Recurses into `oneOf` arrays because rsbuild nests the main SWC loader
 * inside a `oneOf` rule (e.g. separate branches for asset/source vs
 * javascript/auto). Without recursion, only the mimetype-based fallback
 * SWC rule gets the flag, leaving most .js/.ts files without RSC
 * directive detection.
 *
 * A rule keeps its conditions and its other effects: its `use` and
 * `resolve` move into a nested rule whose `oneOf` picks them per module
 * (Rspack applies a rule's own effects, then its `rules`, then its
 * `oneOf`: the loader order stays).
 */
export function enableSwcReactServerComponents(
  config: RspackConfig,
  scope: 'all' | 'rsc-subtree',
): void {
  const processRules = (rules: Array<unknown>): void => {
    for (const rule of rules as Array<RspackRule | '...'>) {
      if (!isRspackRule(rule)) {
        continue
      }
      processRules(Array.isArray(rule.oneOf) ? rule.oneOf : [])
      const { use, resolve } = rule
      if (
        !use ||
        typeof use === 'function' ||
        !(Array.isArray(use) ? use : [use]).some(isSwcLoader)
      ) {
        continue
      }
      if (scope === 'all') {
        rule.use = withReactServerComponents(use)
        continue
      }
      const rscUse = withReactServerComponents(use)
      const conditionNames = resolve?.conditionNames
      // (a nested rule's `use` runs at its own stage: the rule's)
      const stage = rule.enforce && { enforce: rule.enforce }
      delete rule.use
      delete rule.resolve
      rule.rules = [
        {
          oneOf: [
            {
              resourceQuery: /(?:^|[?&])tss-serverfn-split(?:&|$)/,
              use: rscUse,
              ...stage,
              ...(resolve && { resolve }),
            },
            {
              resourceQuery: /(?:^|[?&])tsr-split(?:=|&|$)/,
              use,
              ...stage,
              resolve: {
                ...resolve,
                conditionNames: Array.isArray(conditionNames)
                  ? conditionNames.includes('...')
                    ? conditionNames
                    : ['...', ...conditionNames]
                  : ['...'],
              },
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
}
