import { describe, expect, it } from 'vitest'

import plugin from '../index'

describe('@tanstack/eslint-plugin-router configs', () => {
  it('keeps recommended and flat/recommended framework-agnostic', () => {
    expect(plugin.configs.recommended.rules).toEqual({
      '@tanstack/router/create-route-property-order': 'warn',
      '@tanstack/router/route-param-names': 'error',
    })

    expect(plugin.configs['flat/recommended'][0]?.rules).toEqual({
      '@tanstack/router/create-route-property-order': 'warn',
      '@tanstack/router/route-param-names': 'error',
    })
  })

  it('includes React-only rules in react-recommended and flat/react-recommended', () => {
    const expectedReactRules = {
      '@tanstack/router/create-route-property-order': 'warn',
      '@tanstack/router/route-param-names': 'error',
      '@tanstack/router/no-unselected-router-state': 'warn',
      '@tanstack/router/require-structural-sharing': 'warn',
    }

    expect(plugin.configs['react-recommended'].rules).toEqual(
      expectedReactRules,
    )
    expect(plugin.configs['flat/react-recommended'][0]?.rules).toEqual(
      expectedReactRules,
    )
  })

  it('registers every rule referenced in configs', () => {
    const allConfigRuleMaps = [
      plugin.configs.recommended.rules,
      plugin.configs['flat/recommended'][0]?.rules,
      plugin.configs['react-recommended'].rules,
      plugin.configs['flat/react-recommended'][0]?.rules,
    ]

    for (const ruleMap of allConfigRuleMaps) {
      for (const ruleId of Object.keys(ruleMap ?? {})) {
        const shortName = ruleId.replace('@tanstack/router/', '')
        expect(plugin.rules).toHaveProperty(shortName)
      }
    }
  })
})
