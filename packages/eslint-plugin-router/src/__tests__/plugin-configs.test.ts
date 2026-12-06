import { describe, expect, it } from 'vitest'

import plugin from '../index'

describe('@tanstack/eslint-plugin-router configs', () => {
  it('only reference registered rules', () => {
    const configuredRuleIds = [
      plugin.configs.recommended.rules,
      plugin.configs['flat/recommended'][0]?.rules,
      plugin.configs['react-recommended'].rules,
      plugin.configs['flat/react-recommended'][0]?.rules,
      plugin.configs['react-recommended-type-checked'].rules,
      plugin.configs['flat/react-recommended-type-checked'][0]?.rules,
    ].flatMap((rules) => Object.keys(rules ?? {}))

    for (const ruleId of configuredRuleIds) {
      expect(plugin.rules).toHaveProperty(
        ruleId.replace('@tanstack/router/', ''),
      )
    }
  })

  it('keeps non-type-checked configs free of type-checked rules', () => {
    const astOnlyRuleIds = [
      plugin.configs.recommended.rules,
      plugin.configs['flat/recommended'][0]?.rules,
      plugin.configs['react-recommended'].rules,
      plugin.configs['flat/react-recommended'][0]?.rules,
    ].flatMap((rules) => Object.keys(rules ?? {}))

    for (const ruleId of astOnlyRuleIds) {
      const ruleName = ruleId.replace('@tanstack/router/', '')
      const ruleModule = plugin.rules[ruleName]
      expect(ruleModule?.meta.docs?.requiresTypeChecking).not.toBe(true)
    }

    expect(
      plugin.configs['react-recommended-type-checked'].rules,
    ).toHaveProperty('@tanstack/router/prefer-structural-sharing', 'warn')
    expect(
      plugin.configs['flat/react-recommended-type-checked'][0]?.rules,
    ).toHaveProperty('@tanstack/router/prefer-structural-sharing', 'warn')
  })
})
