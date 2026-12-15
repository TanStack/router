import { createStart } from '@tanstack/solid-start'
import { carAdapter, fooAdapter, nestedOuterAdapter } from './data'
import { customErrorAdapter, domExceptionAdapter } from './CustomError'

export const startInstance = createStart(() => {
  return {
    defaultSsr: true,
    serializationAdapters: [
      fooAdapter,
      carAdapter,
      customErrorAdapter,
      domExceptionAdapter,
      // only register nestedOuterAdapter here, nestedInnerAdapter is registered as an "extends" of nestedOuterAdapter
      nestedOuterAdapter,
    ],
  }
})
