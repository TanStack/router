import * as t from '@babel/types'
import { unwrapExpression } from '@tanstack/router-utils'
import type babel from '@babel/core'

/**
 * Removes the `requestMiddleware` property from the object literals that the
 * `createStart(getOptions)` callback returns. Request middleware only runs on
 * the server, so client builds drop it and dead code elimination then removes
 * the middleware, its wrappers and their imports.
 *
 * @returns whether a property was removed
 */
export function stripRequestMiddleware(
  createStartCall: babel.NodePath<t.CallExpression>,
): boolean {
  const getOptions = createStartCall.get('arguments')[0]
  if (
    !getOptions?.isArrowFunctionExpression() &&
    !getOptions?.isFunctionExpression()
  ) {
    return false
  }

  const returned: Array<t.Expression> = []
  const body = getOptions.node.body
  if (t.isBlockStatement(body)) {
    getOptions.traverse({
      Function(path) {
        path.skip()
      },
      ReturnStatement(path) {
        if (path.node.argument) {
          returned.push(path.node.argument)
        }
      },
    })
  } else {
    returned.push(body)
  }

  let stripped = false
  for (const expression of returned) {
    const options = unwrapExpression(expression)
    if (!t.isObjectExpression(options)) {
      continue
    }
    const properties = options.properties.filter(
      (property) =>
        !(
          t.isObjectProperty(property) &&
          !property.computed &&
          (t.isIdentifier(property.key, { name: 'requestMiddleware' }) ||
            t.isStringLiteral(property.key, { value: 'requestMiddleware' }))
        ),
    )
    if (properties.length !== options.properties.length) {
      options.properties = properties
      stripped = true
    }
  }
  return stripped
}
