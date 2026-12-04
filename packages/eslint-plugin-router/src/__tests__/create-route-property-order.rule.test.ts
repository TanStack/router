import { RuleTester } from '@typescript-eslint/rule-tester'
import combinate from 'combinate'

import {
  name,
  rule,
} from '../rules/create-route-property-order/create-route-property-order.rule'
import {
  checkedProperties,
  createRouteFunctionsDirect,
  createRouteFunctionsIndirect,
} from '../rules/create-route-property-order/constants'
import {
  generateInterleavedCombinations,
  generatePartialCombinations,
  generatePermutations,
  normalizeIndent,
} from './test-utils'

const ruleTester = new RuleTester()

// reduce the number of test cases by only testing a subset of the checked properties
const testedCheckedProperties = [
  checkedProperties[0]!,
  checkedProperties[1]!,
  checkedProperties[2]!,
  checkedProperties[3]!,
]
type TestedCheckedProperties = (typeof testedCheckedProperties)[number]
const orderIndependentProps = ['gcTime', '...foo'] as const
type OrderIndependentProps = (typeof orderIndependentProps)[number]

// reduce the number of test cases by only testing the first function of createRouteFunctionsDirect
const testedCreateRouteFunctions = [
  ...createRouteFunctionsIndirect,
  createRouteFunctionsDirect[0],
]
type TestedCreateRouteFunction = (typeof testedCreateRouteFunctions)[number]

interface TestCase {
  createRouteFunction: TestedCreateRouteFunction
  properties: Array<TestedCheckedProperties | OrderIndependentProps>
}

const validTestMatrix = combinate({
  createRouteFunction: testedCreateRouteFunctions,
  properties: generatePartialCombinations(testedCheckedProperties, 2),
})

export function generateInvalidPermutations(
  arr: ReadonlyArray<TestedCheckedProperties>,
): Array<{
  invalid: Array<TestedCheckedProperties>
  valid: Array<TestedCheckedProperties>
}> {
  const combinations = generatePartialCombinations(arr, 2)
  const allPermutations: Array<{
    invalid: Array<TestedCheckedProperties>
    valid: Array<TestedCheckedProperties>
  }> = []

  for (const combination of combinations) {
    const permutations = generatePermutations(combination)
    // skip the first permutation as it matches the original combination
    const invalidPermutations = permutations.slice(1)

    if (
      combination.includes('params') &&
      combination.includes('validateSearch')
    ) {
      if (
        combination.indexOf('params') < combination.indexOf('validateSearch')
      ) {
        // since we ignore the relative order of 'params' and 'validateSearch', we skip this combination (but keep the other one where `validateSearch` is before `params`)
        continue
      }
    }

    allPermutations.push(
      ...invalidPermutations.map((p) => {
        // ignore the relative order of 'params' and 'validateSearch'
        const correctedValid = [...combination].sort((a, b) => {
          if (
            (a === 'params' && b === 'validateSearch') ||
            (a === 'validateSearch' && b === 'params')
          ) {
            return p.indexOf(a) - p.indexOf(b)
          }
          return checkedProperties.indexOf(a) - checkedProperties.indexOf(b)
        })
        return { invalid: p, valid: correctedValid }
      }),
    )
  }

  return allPermutations
}

const invalidPermutations = generateInvalidPermutations(testedCheckedProperties)

type Interleaved = TestedCheckedProperties | OrderIndependentProps
const interleavedInvalidPermutations: Array<{
  invalid: Array<Interleaved>
  valid: Array<Interleaved>
}> = []
for (const invalidPermutation of invalidPermutations) {
  const invalid = generateInterleavedCombinations(
    invalidPermutation.invalid,
    orderIndependentProps,
  )
  const valid = generateInterleavedCombinations(
    invalidPermutation.valid,
    orderIndependentProps,
  )

  for (let i = 0; i < invalid.length; i++) {
    interleavedInvalidPermutations.push({
      invalid: invalid[i]!,
      valid: valid[i]!,
    })
  }
}

const invalidTestMatrix = combinate({
  createRouteFunction: testedCreateRouteFunctions,
  properties: interleavedInvalidPermutations,
})

function getCode({ createRouteFunction, properties }: TestCase) {
  let invocation = ''
  switch (createRouteFunction) {
    case 'createFileRoute': {
      invocation = `('/_layout/hello/foo/$id')`
      break
    }
    case 'createRootRouteWithContext': {
      invocation = normalizeIndent`
      <{
          queryClient: QueryClient
       }>()`
      break
    }
  }
  function getPropertyCode(
    property: TestedCheckedProperties | OrderIndependentProps,
  ) {
    if (property.startsWith('...')) {
      return property
    }
    return `${property}: () => null`
  }
  return `
    import { ${createRouteFunction} } from '@tanstack/react-router'

    const Route = ${createRouteFunction}${invocation}({
        ${properties.map(getPropertyCode).join(',\n        ')}
    })
  `
}

const validTestCases = validTestMatrix.map(
  ({ createRouteFunction, properties }) => ({
    name: `should pass when order is correct for ${createRouteFunction} with order: ${properties.join(', ')}`,
    code: getCode({ createRouteFunction, properties }),
  }),
)

invalidTestMatrix.push({
  createRouteFunction: 'createFileRoute',
  properties: {
    invalid: ['loader', 'loaderDeps'],
    valid: ['loaderDeps', 'loader'],
  },
})

invalidTestMatrix.push({
  createRouteFunction: 'createFileRoute',
  properties: { invalid: ['head', 'loader'], valid: ['loader', 'head'] },
})

function reorderingCrossesSpread(
  invalid: ReadonlyArray<Interleaved>,
  valid: ReadonlyArray<Interleaved>,
): boolean {
  return valid.some((entry, newIndex) => {
    const oldIndex = invalid.indexOf(entry)
    if (oldIndex === newIndex) {
      return false
    }
    const start = Math.min(oldIndex, newIndex)
    const end = Math.max(oldIndex, newIndex)
    for (let i = start + 1; i < end; i++) {
      if (invalid[i] === '...foo') {
        return true
      }
    }
    return false
  })
}

const invalidTestCases = invalidTestMatrix.map(
  ({ createRouteFunction, properties }) => ({
    name: `incorrect property order is detected for ${createRouteFunction} with order: ${properties.invalid.join(', ')}`,
    code: getCode({
      createRouteFunction,
      properties: properties.invalid,
    }),
    errors: [{ messageId: 'invalidOrder' }],
    output: reorderingCrossesSpread(properties.invalid, properties.valid)
      ? null
      : getCode({
          createRouteFunction,
          properties: properties.valid,
        }),
  }),
)

ruleTester.run(name, rule, {
  valid: [
    ...validTestCases,
    {
      name: 'handles conditional spread element without crashing',
      code: `
        import { createRoute } from '@tanstack/react-router'

        const Route = createRoute({
          ...(cond ? { path: '/a' } : { id: 'a' }),
          beforeLoad: () => null,
          loader: () => null,
        })
      `,
    },
    {
      name: 'handles call-expression spread element without crashing',
      code: `
        import { createRoute } from '@tanstack/react-router'

        const Route = createRoute({
          ...createRegisteredRoute(config),
          beforeLoad: () => null,
          loader: () => null,
        })
      `,
    },
    {
      name: 'handles quoted and computed properties without crashing',
      code: `
        import { createRoute } from '@tanstack/react-router'

        const Route = createRoute({
          'custom-key': true,
          [loader]: () => null,
          beforeLoad: () => null,
          loader: () => null,
        })
      `,
    },
  ],
  invalid: [
    ...invalidTestCases,
    {
      name: 'reports but withholds autofix when reordering crosses conditional spread element',
      code: `
        import { createRoute } from '@tanstack/react-router'

        const Route = createRoute({
          loader: () => null,
          ...(cond ? { path: '/a' } : { id: 'a' }),
          beforeLoad: () => null,
        })
      `,
      errors: [{ messageId: 'invalidOrder' }],
      output: null,
    },
    {
      name: 'autofixes property order when call-expression spread element is not crossed',
      code: `
        import { createRoute } from '@tanstack/react-router'

        const Route = createRoute({
          ...createRegisteredRoute(config),
          loader: () => null,
          beforeLoad: () => null,
        })
      `,
      errors: [{ messageId: 'invalidOrder' }],
      output: `
        import { createRoute } from '@tanstack/react-router'

        const Route = createRoute({
          ...createRegisteredRoute(config),
          beforeLoad: () => null,
          loader: () => null,
        })
      `,
    },
    {
      name: 'reports but withholds autofix when reordering crosses computed property',
      code: `
        import { createRoute } from '@tanstack/react-router'

        const Route = createRoute({
          loader: () => null,
          'custom-key': true,
          [loader]: () => null,
          beforeLoad: () => null,
        })
      `,
      errors: [{ messageId: 'invalidOrder' }],
      output: null,
    },
    {
      name: 'autofixes property order across non-checked quoted string property',
      code: `
        import { createRoute } from '@tanstack/react-router'

        const Route = createRoute({
          loader: () => null,
          'custom-key': true,
          beforeLoad: () => null,
        })
      `,
      errors: [{ messageId: 'invalidOrder' }],
      output: `
        import { createRoute } from '@tanstack/react-router'

        const Route = createRoute({
          beforeLoad: () => null,
          'custom-key': true,
          loader: () => null,
        })
      `,
    },
    {
      name: 'reports but withholds autofix when reordering crosses quoted checked property',
      code: `
        import { createRoute } from '@tanstack/react-router'

        const Route = createRoute({
          loader: () => null,
          'beforeLoad': () => null,
          loaderDeps: () => null,
        })
      `,
      errors: [{ messageId: 'invalidOrder' }],
      output: null,
    },
  ],
})
