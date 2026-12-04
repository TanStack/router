import { describe, expect, it } from 'vitest'

import plugin from '../index'

describe('@tanstack/eslint-plugin-router configs', () => {
  it('only reference registered rules', () => {
    const configuredRuleIds = [
      plugin.configs.recommended.rules,
      plugin.configs['flat/recommended'][0]?.rules,
      plugin.configs['react-recommended'].rules,
      plugin.configs['flat/react-recommended'][0]?.rules,
    ].flatMap((rules) => Object.keys(rules ?? {}))

    for (const ruleId of configuredRuleIds) {
      expect(plugin.rules).toHaveProperty(
        ruleId.replace('@tanstack/router/', ''),
      )
    }
  })
})
