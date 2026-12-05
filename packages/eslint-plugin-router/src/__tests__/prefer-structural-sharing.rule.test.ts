import * as fs from 'node:fs'
import { createRequire } from 'node:module'
import * as os from 'node:os'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Linter } from 'eslint'
import * as ts from 'typescript'
import { afterAll, describe, expect, it } from 'vitest'
import { RuleTester } from '@typescript-eslint/rule-tester'

import plugin from '../index'
import {
  name,
  rule,
} from '../rules/prefer-structural-sharing/prefer-structural-sharing.rule'

const REACT_ROUTER_DTS = `
export interface Register {}

export type RegisteredRouter = Register extends { router: infer TRouter }
  ? TRouter
  : AnyRouter

export type ValidateJSON<T> = ((...args: Array<any>) => any) extends T
  ? unknown extends T
    ? never
    : 'Function is not serializable'
  : { [K in keyof T]: ValidateJSON<T[K]> }

export interface RouterOptions<
  TRouteTree = any,
  TDefaultStructuralSharing extends boolean = false,
> {
  routeTree: TRouteTree
  defaultStructuralSharing?: TDefaultStructuralSharing
}

export interface RouterCore<
  TRouteTree = any,
  TDefaultStructuralSharing extends boolean = false,
> {
  routeTree: TRouteTree
  options: RouterOptions<TRouteTree, TDefaultStructuralSharing>
}

export type AnyRouter = RouterCore<any, any>

export interface ParsedLocation<TSearch = Record<string, any>> {
  href: string
  pathname: string
  search: TSearch
  searchStr: string
  hash: string
  state: { key?: string; __TSR_index: number }
}

export interface RouteMatch<
  TSearch = any,
  TParams = any,
  TLoaderDeps = any,
  TLoaderData = any,
  TContext = any,
> {
  id: string
  routeId: string
  pathname: string
  search: TSearch
  params: TParams
  loaderDeps: TLoaderDeps
  loaderData: TLoaderData
  context: TContext
  status: 'pending' | 'success' | 'error'
  abortController: AbortController
  error: unknown
}

export interface RouterState<TSearch = Record<string, any>> {
  status: 'pending' | 'idle'
  isLoading: boolean
  location: ParsedLocation<TSearch>
  matches: Array<RouteMatch<TSearch>>
}

type DefaultStructuralSharingEnabled<TRouter extends AnyRouter> =
  boolean extends TRouter['options']['defaultStructuralSharing']
    ? false
    : NonNullable<TRouter['options']['defaultStructuralSharing']>

type StructuralSharingEnabled<
  TRouter extends AnyRouter,
  TStructuralSharing,
> = boolean extends TStructuralSharing
  ? DefaultStructuralSharingEnabled<TRouter>
  : TStructuralSharing

export type ValidateSelected<
  TRouter extends AnyRouter,
  TSelected,
  TStructuralSharing,
> =
  StructuralSharingEnabled<TRouter, TStructuralSharing> extends true
    ? ValidateJSON<TSelected>
    : TSelected

type OptionalStructuralSharing<
  TStructuralSharing,
  TConstraint extends boolean,
> = {
  structuralSharing?: TStructuralSharing & TConstraint
}

type RequiredStructuralSharing<
  TStructuralSharing,
  TConstraint extends boolean,
> = {
  structuralSharing: TStructuralSharing & TConstraint
}

export type StructuralSharingOption<
  TRouter extends AnyRouter,
  TSelected,
  TStructuralSharing,
> = unknown extends TSelected
  ? OptionalStructuralSharing<TStructuralSharing, boolean>
  : unknown extends TRouter['routeTree']
    ? OptionalStructuralSharing<TStructuralSharing, boolean>
    : TSelected extends ValidateJSON<TSelected>
      ? OptionalStructuralSharing<TStructuralSharing, boolean>
      : DefaultStructuralSharingEnabled<TRouter> extends true
        ? RequiredStructuralSharing<TStructuralSharing, false>
        : OptionalStructuralSharing<TStructuralSharing, false>

export interface TestSearch {
  page: number
  filter: { tag: string; labels: Array<string> }
  tab?: 'open' | 'closed'
}

export interface TestParams {
  postId: string
  slug: string
}

export interface TestLoaderDeps {
  page: number
  sort: 'asc' | 'desc'
}

export interface TestLoaderData {
  title: string
  items: Array<{ id: number; name: string }>
  createdAt: Date
  meta: Map<string, number>
  tags: Set<string>
  onRefresh: () => void
  raw: unknown
}

export class TestQueryClient {
  invalidateQueries(): void
}

export interface TestRouteContext {
  user: { id: string; name: string }
  queryClient: TestQueryClient
  logout: () => void
}

type ResolveSearch<TRouter extends AnyRouter> =
  unknown extends TRouter['routeTree'] ? Record<string, any> : TestSearch

type ResolveParams<TRouter extends AnyRouter> =
  unknown extends TRouter['routeTree'] ? Record<string, any> : TestParams

type ResolveLoaderDeps<TRouter extends AnyRouter> =
  unknown extends TRouter['routeTree'] ? any : TestLoaderDeps

type ResolveLoaderData<TRouter extends AnyRouter> =
  unknown extends TRouter['routeTree'] ? any : TestLoaderData

type ResolveRouteContext<TRouter extends AnyRouter> =
  unknown extends TRouter['routeTree'] ? any : TestRouteContext

export function createRouter<
  TRouteTree,
  TDefaultStructuralSharing extends boolean = false,
>(
  options: RouterOptions<TRouteTree, TDefaultStructuralSharing>,
): RouterCore<TRouteTree, TDefaultStructuralSharing>

export function useRouterState<
  TRouter extends AnyRouter = RegisteredRouter,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts?: {
    router?: TRouter
    select?: (
      state: RouterState<ResolveSearch<TRouter>>,
    ) => ValidateSelected<TRouter, TSelected, TStructuralSharing>
  } & StructuralSharingOption<TRouter, TSelected, TStructuralSharing>,
): unknown extends TSelected ? RouterState<ResolveSearch<TRouter>> : TSelected

export function useMatch<
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string | undefined = undefined,
  TStrict extends boolean = true,
  TThrow extends boolean = true,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts: {
    from?: TFrom
    strict?: TStrict
    shouldThrow?: TThrow
    select?: (
      match: RouteMatch<
        ResolveSearch<TRouter>,
        ResolveParams<TRouter>,
        ResolveLoaderDeps<TRouter>,
        ResolveLoaderData<TRouter>
      >,
    ) => ValidateSelected<TRouter, TSelected, TStructuralSharing>
  } & StructuralSharingOption<TRouter, TSelected, TStructuralSharing>,
): unknown extends TSelected ? RouteMatch : TSelected

export function useMatches<
  TRouter extends AnyRouter = RegisteredRouter,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts?: {
    select?: (
      matches: Array<RouteMatch<ResolveSearch<TRouter>>>,
    ) => ValidateSelected<TRouter, TSelected, TStructuralSharing>
  } & StructuralSharingOption<TRouter, TSelected, TStructuralSharing>,
): unknown extends TSelected ? Array<RouteMatch> : TSelected

export function useParentMatches<
  TRouter extends AnyRouter = RegisteredRouter,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts?: {
    select?: (
      matches: Array<RouteMatch<ResolveSearch<TRouter>>>,
    ) => ValidateSelected<TRouter, TSelected, TStructuralSharing>
  } & StructuralSharingOption<TRouter, TSelected, TStructuralSharing>,
): unknown extends TSelected ? Array<RouteMatch> : TSelected

export function useChildMatches<
  TRouter extends AnyRouter = RegisteredRouter,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts?: {
    select?: (
      matches: Array<RouteMatch<ResolveSearch<TRouter>>>,
    ) => ValidateSelected<TRouter, TSelected, TStructuralSharing>
  } & StructuralSharingOption<TRouter, TSelected, TStructuralSharing>,
): unknown extends TSelected ? Array<RouteMatch> : TSelected

export function useLoaderData<
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string | undefined = undefined,
  TStrict extends boolean = true,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts: {
    from?: TFrom
    strict?: TStrict
    select?: (
      data: ResolveLoaderData<TRouter>,
    ) => ValidateSelected<TRouter, TSelected, TStructuralSharing>
  } & StructuralSharingOption<TRouter, TSelected, TStructuralSharing>,
): unknown extends TSelected ? ResolveLoaderData<TRouter> : TSelected

export function useLoaderDeps<
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string | undefined = undefined,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts: {
    from?: TFrom
    select?: (
      deps: ResolveLoaderDeps<TRouter>,
    ) => ValidateSelected<TRouter, TSelected, TStructuralSharing>
  } & StructuralSharingOption<TRouter, TSelected, TStructuralSharing>,
): unknown extends TSelected ? ResolveLoaderDeps<TRouter> : TSelected

export function useParams<
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string | undefined = undefined,
  TStrict extends boolean = true,
  TThrow extends boolean = true,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts: {
    from?: TFrom
    strict?: TStrict
    shouldThrow?: TThrow
    select?: (
      params: ResolveParams<TRouter>,
    ) => ValidateSelected<TRouter, TSelected, TStructuralSharing>
  } & StructuralSharingOption<TRouter, TSelected, TStructuralSharing>,
): unknown extends TSelected ? ResolveParams<TRouter> : TSelected

export function useSearch<
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string | undefined = undefined,
  TStrict extends boolean = true,
  TThrow extends boolean = true,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts: {
    from?: TFrom
    strict?: TStrict
    shouldThrow?: TThrow
    select?: (
      search: ResolveSearch<TRouter>,
    ) => ValidateSelected<TRouter, TSelected, TStructuralSharing>
  } & StructuralSharingOption<TRouter, TSelected, TStructuralSharing>,
): unknown extends TSelected ? ResolveSearch<TRouter> : TSelected

export function useLocation<
  TRouter extends AnyRouter = RegisteredRouter,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts?: {
    select?: (
      location: ParsedLocation<ResolveSearch<TRouter>>,
    ) => ValidateSelected<TRouter, TSelected, TStructuralSharing>
  } & StructuralSharingOption<TRouter, TSelected, TStructuralSharing>,
): unknown extends TSelected ? ParsedLocation<ResolveSearch<TRouter>> : TSelected

export function useRouteContext<
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string | undefined = undefined,
  TStrict extends boolean = true,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts: {
    from?: TFrom
    strict?: TStrict
    select?: (
      context: ResolveRouteContext<TRouter>,
    ) => ValidateSelected<TRouter, TSelected, TStructuralSharing>
  } & StructuralSharingOption<TRouter, TSelected, TStructuralSharing>,
): unknown extends TSelected ? ResolveRouteContext<TRouter> : TSelected

export type UseMatchRoute<out TFrom> = <
  TRouter extends AnyRouter = RegisteredRouter,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
  TThrow extends boolean = true,
>(
  opts?: {
    shouldThrow?: TThrow
    select?: (
      match: RouteMatch<
        ResolveSearch<TRouter>,
        ResolveParams<TRouter>,
        ResolveLoaderDeps<TRouter>,
        ResolveLoaderData<TRouter>
      >,
    ) => ValidateSelected<TRouter, TSelected, TStructuralSharing>
  } & StructuralSharingOption<TRouter, TSelected, TStructuralSharing>,
) => unknown extends TSelected ? RouteMatch : TSelected

export type UseLoaderDataRoute<out TId> = <
  TRouter extends AnyRouter = RegisteredRouter,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts?: {
    select?: (
      data: ResolveLoaderData<TRouter>,
    ) => ValidateSelected<TRouter, TSelected, TStructuralSharing>
  } & StructuralSharingOption<TRouter, TSelected, TStructuralSharing>,
) => unknown extends TSelected ? ResolveLoaderData<TRouter> : TSelected

export type UseLoaderDepsRoute<out TId> = <
  TRouter extends AnyRouter = RegisteredRouter,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts?: {
    select?: (
      deps: ResolveLoaderDeps<TRouter>,
    ) => ValidateSelected<TRouter, TSelected, TStructuralSharing>
  } & StructuralSharingOption<TRouter, TSelected, TStructuralSharing>,
) => unknown extends TSelected ? ResolveLoaderDeps<TRouter> : TSelected

export type UseParamsRoute<out TFrom> = <
  TRouter extends AnyRouter = RegisteredRouter,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
  TThrow extends boolean = true,
>(
  opts?: {
    shouldThrow?: TThrow
    select?: (
      params: ResolveParams<TRouter>,
    ) => ValidateSelected<TRouter, TSelected, TStructuralSharing>
  } & StructuralSharingOption<TRouter, TSelected, TStructuralSharing>,
) => unknown extends TSelected ? ResolveParams<TRouter> : TSelected

export type UseSearchRoute<out TFrom> = <
  TRouter extends AnyRouter = RegisteredRouter,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
  TThrow extends boolean = true,
>(
  opts?: {
    shouldThrow?: TThrow
    select?: (
      search: ResolveSearch<TRouter>,
    ) => ValidateSelected<TRouter, TSelected, TStructuralSharing>
  } & StructuralSharingOption<TRouter, TSelected, TStructuralSharing>,
) => unknown extends TSelected ? ResolveSearch<TRouter> : TSelected

export type UseRouteContextRoute<out TFrom> = <
  TRouter extends AnyRouter = RegisteredRouter,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts?: {
    select?: (
      context: ResolveRouteContext<TRouter>,
    ) => ValidateSelected<TRouter, TSelected, TStructuralSharing>
  } & StructuralSharingOption<TRouter, TSelected, TStructuralSharing>,
) => unknown extends TSelected ? ResolveRouteContext<TRouter> : TSelected

export class RouteApi<TId extends string> {
  useMatch: UseMatchRoute<TId>
  useLoaderData: UseLoaderDataRoute<TId>
  useLoaderDeps: UseLoaderDepsRoute<TId>
  useParams: UseParamsRoute<TId>
  useSearch: UseSearchRoute<TId>
  useRouteContext: UseRouteContextRoute<TId>
}

export function getRouteApi<TId extends string>(id: TId): RouteApi<TId>
export function createRoute<TId extends string>(opts: { path: TId }): RouteApi<TId>
`

const REACT_TYPES_DTS = `
export interface ReactElement<P = unknown, T = string> {
  type: T
  props: P
  key: string | null
}
`

const OTHER_ROUTER_DTS = `
export function useSearch<TSelected = unknown>(opts: {
  from?: string
  select?: (s: { page: number }) => TSelected
  structuralSharing?: boolean
}): TSelected
export function useRouterState<TSelected = unknown>(opts?: {
  select?: (s: { pathname: string }) => TSelected
  structuralSharing?: boolean
}): TSelected
`

const tmpRoot = fs.mkdtempSync(
  path.join(os.tmpdir(), 'tsr-eslint-structural-sharing-'),
)

function createProjectFixture(
  dirName: string,
  extraFiles: Record<string, string> = {},
): string {
  const dir = path.join(tmpRoot, dirName)
  fs.mkdirSync(path.join(dir, 'node_modules', '@tanstack', 'react-router'), {
    recursive: true,
  })
  fs.mkdirSync(path.join(dir, 'node_modules', '@tanstack', 'solid-router'), {
    recursive: true,
  })
  fs.mkdirSync(path.join(dir, 'node_modules', '@tanstack', 'vue-router'), {
    recursive: true,
  })
  fs.mkdirSync(path.join(dir, 'node_modules', '@types', 'react'), {
    recursive: true,
  })

  fs.writeFileSync(
    path.join(dir, 'node_modules', '@tanstack', 'react-router', 'package.json'),
    JSON.stringify({ name: '@tanstack/react-router', types: 'index.d.ts' }),
  )
  fs.writeFileSync(
    path.join(dir, 'node_modules', '@tanstack', 'react-router', 'index.d.ts'),
    REACT_ROUTER_DTS,
  )
  fs.writeFileSync(
    path.join(dir, 'node_modules', '@tanstack', 'solid-router', 'package.json'),
    JSON.stringify({ name: '@tanstack/solid-router', types: 'index.d.ts' }),
  )
  fs.writeFileSync(
    path.join(dir, 'node_modules', '@tanstack', 'solid-router', 'index.d.ts'),
    OTHER_ROUTER_DTS,
  )
  fs.writeFileSync(
    path.join(dir, 'node_modules', '@tanstack', 'vue-router', 'package.json'),
    JSON.stringify({ name: '@tanstack/vue-router', types: 'index.d.ts' }),
  )
  fs.writeFileSync(
    path.join(dir, 'node_modules', '@tanstack', 'vue-router', 'index.d.ts'),
    OTHER_ROUTER_DTS,
  )
  fs.writeFileSync(
    path.join(dir, 'node_modules', '@types', 'react', 'package.json'),
    JSON.stringify({ name: '@types/react', types: 'index.d.ts' }),
  )
  fs.writeFileSync(
    path.join(dir, 'node_modules', '@types', 'react', 'index.d.ts'),
    REACT_TYPES_DTS,
  )

  fs.writeFileSync(
    path.join(dir, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'Bundler',
        strict: true,
        noEmit: true,
        skipLibCheck: true,
      },
      include: ['*.ts'],
    }),
  )
  fs.writeFileSync(path.join(dir, 'test.ts'), 'export {}\n')

  for (const [fileName, content] of Object.entries(extraFiles)) {
    const fullPath = path.join(dir, fileName)
    fs.mkdirSync(path.dirname(fullPath), { recursive: true })
    fs.writeFileSync(fullPath, content)
  }

  return dir
}

const registeredFalseDir = createProjectFixture('registered-false', {
  'register.ts': `
    import { createRouter } from '@tanstack/react-router'

    export const routeTree = { id: '__root__' } as const
    export const router = createRouter({
      routeTree,
      defaultStructuralSharing: false,
    })
    export const routerWithTrue = createRouter({
      routeTree,
      defaultStructuralSharing: true,
    })

    declare module '@tanstack/react-router' {
      interface Register {
        router: typeof router
      }
    }
  `,
  'reexport.ts': `
    export { useSearch as useAppSearch } from '@tanstack/react-router'
  `,
})

const registeredTrueDir = createProjectFixture('registered-true', {
  'register.ts': `
    import { createRouter } from '@tanstack/react-router'

    export const routeTree = { id: '__root__' } as const
    export const router = createRouter({
      routeTree,
      defaultStructuralSharing: true,
    })
    export const routerWithFalse = createRouter({
      routeTree,
      defaultStructuralSharing: false,
    })

    declare module '@tanstack/react-router' {
      interface Register {
        router: typeof router
      }
    }
  `,
})

const registeredOmittedDir = createProjectFixture('registered-omitted', {
  'register.ts': `
    import { createRouter } from '@tanstack/react-router'

    export const routeTree = { id: '__root__' } as const
    export const router = createRouter({ routeTree })

    declare module '@tanstack/react-router' {
      interface Register {
        router: typeof router
      }
    }
  `,
})

const registeredBooleanDir = createProjectFixture('registered-boolean', {
  'register.ts': `
    import { createRouter } from '@tanstack/react-router'

    declare const flag: boolean
    export const routeTree = { id: '__root__' } as const
    export const router = createRouter({
      routeTree,
      defaultStructuralSharing: flag,
    })

    declare module '@tanstack/react-router' {
      interface Register {
        router: typeof router
      }
    }
  `,
})

const unregisteredDir = createProjectFixture('unregistered')

const workspaceCollisionDir = createProjectFixture('workspace-collision', {
  'packages/react-router/package.json': JSON.stringify({
    name: '@example/react-router',
  }),
  'packages/react-router/src/index.ts': `
    export function useLocation<TSelected = unknown>(_opts?: {
      select?: (loc: { pathname: string }) => TSelected
      structuralSharing?: boolean
    }): TSelected {
      return undefined as TSelected
    }
    export function useSearch<TSelected = unknown>(_opts: {
      from?: string
      select?: (search: { page: number }) => TSelected
      structuralSharing?: boolean
    }): TSelected {
      return undefined as TSelected
    }
  `,
  'node_modules/@tanstack/react-router/node_modules/other-lib/package.json':
    JSON.stringify({ name: 'other-lib', types: 'index.d.ts' }),
  'node_modules/@tanstack/react-router/node_modules/other-lib/index.d.ts': `
    export function useLocation<TSelected = unknown>(opts?: {
      select?: (loc: { pathname: string }) => TSelected
      structuralSharing?: boolean
    }): TSelected
  `,
})

const monorepoReactRouterDir = createProjectFixture('monorepo-react-router', {
  'packages/react-router/package.json': JSON.stringify({
    name: '@tanstack/react-router',
  }),
  'packages/react-router/src/index.ts': `
    export function useLocation<TSelected = unknown>(_opts?: {
      select?: (loc: { pathname: string }) => TSelected
      structuralSharing?: boolean
    }): TSelected {
      return undefined as TSelected
    }
  `,
})

const jsdocDir = createProjectFixture('jsdoc-checkjs', {
  'tsconfig.json': JSON.stringify({
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'Bundler',
      strict: true,
      allowJs: true,
      checkJs: true,
      noEmit: true,
      skipLibCheck: true,
    },
    include: ['*.js'],
  }),
  'test.js': 'export {}\n',
})

const exactOptionalDir = createProjectFixture('exact-optional', {
  'tsconfig.json': JSON.stringify({
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'Bundler',
      strict: true,
      exactOptionalPropertyTypes: true,
      noEmit: true,
      skipLibCheck: true,
    },
    include: ['*.ts'],
  }),
  'register.ts': `
    import { createRouter } from '@tanstack/react-router'

    export const routeTree = { id: '__root__' } as const
    export const router = createRouter({
      routeTree,
      defaultStructuralSharing: false,
    })
    export const routerWithTrue = createRouter({
      routeTree,
      defaultStructuralSharing: true,
    })

    declare module '@tanstack/react-router' {
      interface Register {
        router: typeof router
      }
    }
  `,
})

const nonStrictNullChecksDir = createProjectFixture('non-strict-null-checks', {
  'tsconfig.json': JSON.stringify({
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'Bundler',
      strict: false,
      strictNullChecks: false,
      noEmit: true,
      skipLibCheck: true,
    },
    include: ['*.ts'],
  }),
  'register.ts': `
    import { createRouter } from '@tanstack/react-router'

    export const routeTree = { id: '__root__' } as const
    export const router = createRouter({
      routeTree,
      defaultStructuralSharing: false,
    })
    export const routerWithTrue = createRouter({
      routeTree,
      defaultStructuralSharing: true,
    })

    declare module '@tanstack/react-router' {
      interface Register {
        router: typeof router
      }
    }
  `,
})

const nonStrictNullChecksTrueDir = createProjectFixture(
  'non-strict-null-checks-true',
  {
    'tsconfig.json': JSON.stringify({
      compilerOptions: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'Bundler',
        strict: false,
        strictNullChecks: false,
        noEmit: true,
        skipLibCheck: true,
      },
      include: ['*.ts'],
    }),
    'register.ts': `
      import { createRouter } from '@tanstack/react-router'

      export const routeTree = { id: '__root__' } as const
      export const router = createRouter({
        routeTree,
        defaultStructuralSharing: true,
      })
      export const routerWithFalse = createRouter({
        routeTree,
        defaultStructuralSharing: false,
      })

      declare module '@tanstack/react-router' {
        interface Register {
          router: typeof router
        }
      }
    `,
  },
)

const LEGACY_ROUTE_CONTEXT_DTS = REACT_ROUTER_DTS.replace(
  /export function useRouteContext[\s\S]*?\): unknown extends TSelected \? ResolveRouteContext<TRouter> : TSelected/,
  `export function useRouteContext<
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string | undefined = undefined,
  TStrict extends boolean = true,
  TSelected = unknown,
>(opts: {
  from?: TFrom
  strict?: TStrict
  select?: (context: ResolveRouteContext<TRouter>) => TSelected
}): unknown extends TSelected ? ResolveRouteContext<TRouter> : TSelected`,
).replace(
  /export type UseRouteContextRoute<out TFrom> = [\s\S]*?=> unknown extends TSelected \? ResolveRouteContext<TRouter> : TSelected/,
  `export type UseRouteContextRoute<out TFrom> = <
  TRouter extends AnyRouter = RegisteredRouter,
  TSelected = unknown,
>(opts?: {
  select?: (context: ResolveRouteContext<TRouter>) => TSelected
}) => unknown extends TSelected ? ResolveRouteContext<TRouter> : TSelected`,
)

const legacyRouteContextDir = createProjectFixture('legacy-route-context', {
  'node_modules/@tanstack/react-router/index.d.ts': LEGACY_ROUTE_CONTEXT_DTS,
  'register.ts': `
    import { createRouter } from '@tanstack/react-router'

    export const routeTree = { id: '__root__' } as const
    export const router = createRouter({
      routeTree,
      defaultStructuralSharing: false,
    })

    declare module '@tanstack/react-router' {
      interface Register {
        router: typeof router
      }
    }
  `,
})

function createTypeCheckedTester(tsconfigRootDir: string) {
  return new RuleTester({
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir,
      },
    },
  })
}

afterAll(() => {
  fs.rmSync(tmpRoot, { recursive: true, force: true })
})

const suggestedOutputs: Array<{
  name: string
  dir: string
  ext: string
  output: string
}> = []

function singleCallInvalid(
  testName: string,
  filename: string,
  hook: string,
  code: string,
  output: string | null,
) {
  if (output !== null) {
    suggestedOutputs.push({
      name: testName,
      dir: path.dirname(filename),
      ext: path.extname(filename) || '.ts',
      output,
    })
  }
  return {
    name: testName,
    filename,
    code,
    errors: [
      {
        messageId: 'preferStructuralSharing' as const,
        data: { hook },
        suggestions:
          output === null
            ? null
            : [
                {
                  messageId: 'addStructuralSharing' as const,
                  data: { hook },
                  output,
                },
              ],
      },
    ],
  }
}

// 1. Registered router with defaultStructuralSharing: false
createTypeCheckedTester(registeredFalseDir).run(
  `${name} (defaultStructuralSharing: false)`,
  rule,
  {
    valid: [
      {
        name: 'explicit structuralSharing true, false, or dynamic boolean',
        filename: path.join(registeredFalseDir, 'test.ts'),
        code: `
          import { useSearch } from '@tanstack/react-router'
          declare const dynamicFlag: boolean
          useSearch({ from: '/posts', select: (s) => ({ page: s.page }), structuralSharing: true })
          useSearch({ from: '/posts', select: (s) => ({ page: s.page }), structuralSharing: false })
          useSearch({ from: '/posts', select: (s) => ({ page: s.page }), structuralSharing: dynamicFlag })
        `,
      },
      {
        name: 'hooks called without select',
        filename: path.join(registeredFalseDir, 'test.ts'),
        code: `
          import {
            createRoute,
            getRouteApi,
            useChildMatches,
            useLoaderData,
            useLoaderDeps,
            useLocation,
            useMatch,
            useMatches,
            useParams,
            useParentMatches,
            useRouteContext,
            useRouterState,
            useSearch,
          } from '@tanstack/react-router'
          const Route = createRoute({ path: '/posts' })
          const api = getRouteApi('/posts')
          useRouterState()
          useMatch({ from: '/posts' })
          useMatches()
          useParentMatches()
          useChildMatches()
          useLoaderData({ from: '/posts' })
          useLoaderDeps({ from: '/posts' })
          useParams({ from: '/posts' })
          useSearch({ from: '/posts' })
          useLocation()
          useRouteContext({ from: '/posts' })
          Route.useSearch()
          Route.useParams()
          Route.useLoaderData()
          Route.useLoaderDeps()
          Route.useMatch()
          Route.useRouteContext()
          api.useSearch()
          api.useRouteContext()
        `,
      },
      {
        name: 'useRouteContext skips primitive and non-JSON selectors',
        filename: path.join(registeredFalseDir, 'test.ts'),
        code: `
          import { createRoute, getRouteApi, useRouteContext } from '@tanstack/react-router'
          const Route = createRoute({ path: '/posts' })
          const api = getRouteApi('/posts')
          useRouteContext({ from: '/posts', select: (c) => c.user.name })
          useRouteContext({ from: '/posts', select: (c) => c.queryClient })
          useRouteContext({ from: '/posts', select: (c) => ({ client: c.queryClient }) })
          useRouteContext({ from: '/posts', select: (c) => ({ logout: c.logout }) })
          Route.useRouteContext({ select: (c) => c.queryClient })
          api.useRouteContext({ select: (c) => c.logout })
        `,
      },
      {
        name: 'non-React TanStack Router packages and custom hooks are ignored',
        filename: path.join(registeredFalseDir, 'test.ts'),
        code: `
          import { useSearch as useSolidSearch } from '@tanstack/solid-router'
          import { useRouterState as useVueRouterState } from '@tanstack/vue-router'
          function useSearch<T>(opts: { select: (s: { page: number }) => T }) {
            return opts.select({ page: 1 })
          }
          const customRoute = {
            useSearch<T>(opts: { select: (s: { page: number }) => T }) {
              return opts.select({ page: 1 })
            },
          }
          useSolidSearch({ from: '/posts', select: (s) => ({ page: s.page }) })
          useVueRouterState({ select: (s) => ({ pathname: s.pathname }) })
          useSearch({ select: (s) => ({ page: s.page }) })
          customRoute.useSearch({ select: (s) => ({ page: s.page }) })
        `,
      },
      {
        name: 'useRouterState with explicit runtime router having defaultStructuralSharing: true',
        filename: path.join(registeredFalseDir, 'test.ts'),
        code: `
          import { useRouterState } from '@tanstack/react-router'
          import { routerWithTrue } from './register'
          useRouterState({
            router: routerWithTrue,
            select: (s) => ({ pathname: s.location.pathname }),
          })
        `,
      },
      {
        name: 'optional or nullable select is ignored so structuralSharing: true is not applied to unselected fallback',
        filename: path.join(registeredFalseDir, 'test.ts'),
        code: `
          import { useRouterState, useSearch } from '@tanstack/react-router'

          declare const cond: boolean
          declare const maybeSelect:
            | ((s: { page: number; tab: string }) => { page: number })
            | undefined
          declare const optsWithOptionalSelect: {
            from: '/posts'
            select?: (s: { page: number }) => { page: number }
          }
          declare const maybeSelectSpread: {
            select?: (s: { page: number }) => { page: number }
          }
          declare const unionOptsWithUndefinedSelect:
            | { from: '/posts'; select: (s: { page: number }) => { page: number } }
            | { from: '/posts'; select: undefined }

          useSearch({
            from: '/posts',
            select: cond ? (s) => ({ page: s.page }) : undefined,
          })
          useSearch({ from: '/posts', select: maybeSelect })
          useSearch({ from: '/posts', select: undefined })
          useSearch(optsWithOptionalSelect)
          useSearch({ from: '/posts', ...maybeSelectSpread })
          useSearch(unionOptsWithUndefinedSelect)
          useRouterState({
            select: cond ? (s) => ({ pathname: s.location.pathname }) : undefined,
          })
        `,
      },
      {
        name: 'primitive-only and empty-object selectors are ignored',
        filename: path.join(registeredFalseDir, 'test.ts'),
        code: `
          import { useLoaderData, useRouterState, useSearch } from '@tanstack/react-router'
          type UserId = string & { readonly __brand: 'UserId' }
          declare const userId: UserId
          declare const sym: symbol
          declare const big: bigint
          declare const nonNullUnknown: NonNullable<unknown>

          useSearch({ from: '/posts', select: (s) => s.page })
          useSearch({ from: '/posts', select: (s) => s.tab })
          useSearch({ from: '/posts', select: (s) => s.page > 0 })
          useSearch({ from: '/posts', select: () => null })
          useSearch({ from: '/posts', select: () => undefined })
          useSearch({ from: '/posts', select: () => big })
          useSearch({ from: '/posts', select: () => sym })
          useSearch({ from: '/posts', select: () => userId })
          useSearch({ from: '/posts', select: () => nonNullUnknown })
          useRouterState({ select: (s) => s.location.pathname })
          useLoaderData({ from: '/posts', select: (d) => d.title })
        `,
      },
      {
        name: 'non-JSON, class, ReactElement, any, unknown, RouterState, RouteMatch, recursive JSON unions, and generic selectors are ignored',
        filename: path.join(registeredFalseDir, 'test.ts'),
        code: `
          import type { ReactElement } from 'react'
          import { useLoaderData, useMatch, useMatches, useRouterState, useSearch } from '@tanstack/react-router'

          class Point {
            x = 1
            y = 2
          }
          class EmptyClass {}
          type OpenTheme = 'light' | 'dark' | (string & {})
          type JsonValue =
            | string
            | number
            | boolean
            | null
            | Array<JsonValue>
            | { [k: string]: JsonValue }
          type JsonObj = { [k: string]: JsonValue }
          type RecArray = Array<RecArray>

          declare const el: ReactElement<{ id: string }, 'div'>
          declare const anyVal: any
          declare const unknownVal: unknown
          declare const bareObj: object
          declare const emptyNested: { empty: {} }
          declare const openTheme: { theme: OpenTheme }
          declare const jsonVal: JsonValue
          declare const jsonObj: JsonObj
          declare const recArr: RecArray
          declare const err: Error
          declare const rx: RegExp
          declare const promise: Promise<string>
          declare const bytes: Uint8Array
          declare const url: URL
          declare const big: bigint
          declare const sym: symbol

          useLoaderData({ from: '/posts', select: (d) => d.createdAt })
          useLoaderData({ from: '/posts', select: (d) => ({ createdAt: d.createdAt }) })
          useLoaderData({ from: '/posts', select: (d) => d.meta })
          useLoaderData({ from: '/posts', select: (d) => d.tags })
          useLoaderData({ from: '/posts', select: (d) => d.onRefresh })
          useLoaderData({ from: '/posts', select: (d) => ({ title: d.title, onRefresh: d.onRefresh }) })
          useLoaderData({ from: '/posts', select: (d) => d.raw })
          useLoaderData({ from: '/posts', select: (d) => ({ raw: d.raw }) })
          useSearch({ from: '/posts', select: () => ({ count: big }) })
          useSearch({ from: '/posts', select: () => ({ tag: sym }) })
          useSearch({ from: '/posts', select: () => emptyNested })
          useSearch({ from: '/posts', select: () => openTheme })
          useSearch({ from: '/posts', select: () => jsonVal })
          useSearch({ from: '/posts', select: () => jsonObj })
          useSearch({ from: '/posts', select: () => recArr })
          useSearch({ from: '/posts', select: () => new Point() })
          useSearch({ from: '/posts', select: () => new EmptyClass() })
          useSearch({ from: '/posts', select: () => el })
          useSearch({ from: '/posts', select: () => anyVal })
          useSearch({ from: '/posts', select: () => unknownVal })
          useSearch({ from: '/posts', select: () => bareObj })
          useSearch({ from: '/posts', select: () => err })
          useSearch({ from: '/posts', select: () => rx })
          useSearch({ from: '/posts', select: () => promise })
          useSearch({ from: '/posts', select: () => bytes })
          useSearch({ from: '/posts', select: () => url })
          useSearch({ from: '/posts', select: (s) => (s.page > 0 ? { page: s.page } : new Date()) })
          useSearch({ from: '/posts', select: (s) => ({ get page() { return s.page } }) })
          useRouterState({ select: (s) => s })
          useMatch({ from: '/posts', select: (m) => m })
          useMatches({ select: (ms) => ms })

          function useGenericSearch<T extends { page: number }>(select: (s: { page: number }) => T) {
            return useSearch({ from: '/posts', select })
          }
          void useGenericSearch
        `,
      },
      {
        name: 'options variables and spreads (including unions) that may set structuralSharing are skipped conservatively',
        filename: path.join(registeredFalseDir, 'test.ts'),
        code: `
          import { useSearch } from '@tanstack/react-router'

          const optsWithSS = {
            from: '/posts' as const,
            select: (s: { page: number }) => ({ page: s.page }),
            structuralSharing: true as const,
          }
          const optsWithOptionalSS: {
            from: '/posts'
            select: (s: { page: number }) => { page: number }
            structuralSharing?: boolean
          } = {
            from: '/posts',
            select: (s) => ({ page: s.page }),
          }
          declare const unionOptsWithSS:
            | {
                from: '/posts'
                select: (s: { page: number }) => { page: number }
                structuralSharing: false
              }
            | {
                from: '/posts'
                select: (s: { page: number }) => { page: number }
              }
          declare const unionSpreadWithSS:
            | { from: '/posts'; structuralSharing: false }
            | { from: '/posts' }
          const spreadWithSS = { from: '/posts' as const, structuralSharing: false as const }
          declare const anySpread: any
          declare const recordSpread: Record<string, any>
          declare const dynamicKey: string

          useSearch(optsWithSS)
          useSearch(optsWithOptionalSS)
          useSearch(unionOptsWithSS)
          useSearch({ ...spreadWithSS, select: (s) => ({ page: s.page }) })
          useSearch({ ...unionSpreadWithSS, select: (s) => ({ page: s.page }) })
          useSearch({ ...anySpread, select: (s) => ({ page: s.page }) })
          useSearch({ ...recordSpread, select: (s) => ({ page: s.page }) })
          useSearch({ from: '/posts', [dynamicKey]: true, select: (s) => ({ page: s.page }) })
        `,
      },
      {
        name: 'respects router StructuralSharingOption when ValidateJSON rejects branded primitive property',
        filename: path.join(registeredFalseDir, 'test.ts'),
        code: `
          import { useSearch } from '@tanstack/react-router'
          type BrandedId = string & { readonly __brand: 'Id' }
          declare const id: BrandedId
          useSearch({ from: '/posts', select: () => ({ id }) })
        `,
      },
    ],

    invalid: [
      // All 10 top-level hooks
      singleCallInvalid(
        'useRouterState with JSON selector',
        path.join(registeredFalseDir, 'test.ts'),
        'useRouterState',
        `import { useRouterState } from '@tanstack/react-router'\nuseRouterState({ select: (s) => ({ pathname: s.location.pathname, isLoading: s.isLoading }) })`,
        `import { useRouterState } from '@tanstack/react-router'\nuseRouterState({ select: (s) => ({ pathname: s.location.pathname, isLoading: s.isLoading }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'useMatch with JSON selector',
        path.join(registeredFalseDir, 'test.ts'),
        'useMatch',
        `import { useMatch } from '@tanstack/react-router'\nuseMatch({ from: '/posts', select: (m) => ({ id: m.id, status: m.status }) })`,
        `import { useMatch } from '@tanstack/react-router'\nuseMatch({ from: '/posts', select: (m) => ({ id: m.id, status: m.status }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'useMatches with JSON selector',
        path.join(registeredFalseDir, 'test.ts'),
        'useMatches',
        `import { useMatches } from '@tanstack/react-router'\nuseMatches({ select: (ms) => ms.map((m) => m.routeId) })`,
        `import { useMatches } from '@tanstack/react-router'\nuseMatches({ select: (ms) => ms.map((m) => m.routeId), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'useParentMatches with JSON selector',
        path.join(registeredFalseDir, 'test.ts'),
        'useParentMatches',
        `import { useParentMatches } from '@tanstack/react-router'\nuseParentMatches({ select: (ms) => ms.map((m) => m.id) })`,
        `import { useParentMatches } from '@tanstack/react-router'\nuseParentMatches({ select: (ms) => ms.map((m) => m.id), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'useChildMatches with JSON selector',
        path.join(registeredFalseDir, 'test.ts'),
        'useChildMatches',
        `import { useChildMatches } from '@tanstack/react-router'\nuseChildMatches({ select: (ms) => ms.map((m) => ({ id: m.id })) })`,
        `import { useChildMatches } from '@tanstack/react-router'\nuseChildMatches({ select: (ms) => ms.map((m) => ({ id: m.id })), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'useLoaderData with JSON selector',
        path.join(registeredFalseDir, 'test.ts'),
        'useLoaderData',
        `import { useLoaderData } from '@tanstack/react-router'\nuseLoaderData({ from: '/posts', select: (d) => ({ title: d.title, items: d.items }) })`,
        `import { useLoaderData } from '@tanstack/react-router'\nuseLoaderData({ from: '/posts', select: (d) => ({ title: d.title, items: d.items }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'useLoaderDeps with JSON selector',
        path.join(registeredFalseDir, 'test.ts'),
        'useLoaderDeps',
        `import { useLoaderDeps } from '@tanstack/react-router'\nuseLoaderDeps({ from: '/posts', select: (d) => ({ page: d.page, sort: d.sort }) })`,
        `import { useLoaderDeps } from '@tanstack/react-router'\nuseLoaderDeps({ from: '/posts', select: (d) => ({ page: d.page, sort: d.sort }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'useParams with JSON selector',
        path.join(registeredFalseDir, 'test.ts'),
        'useParams',
        `import { useParams } from '@tanstack/react-router'\nuseParams({ from: '/posts', select: (p) => ({ postId: p.postId, slug: p.slug }) })`,
        `import { useParams } from '@tanstack/react-router'\nuseParams({ from: '/posts', select: (p) => ({ postId: p.postId, slug: p.slug }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'useSearch with JSON selector',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select: (s) => ({ page: s.page, filter: s.filter }) })`,
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select: (s) => ({ page: s.page, filter: s.filter }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'useLocation with JSON selector',
        path.join(registeredFalseDir, 'test.ts'),
        'useLocation',
        `import { useLocation } from '@tanstack/react-router'\nuseLocation({ select: (l) => ({ pathname: l.pathname, hash: l.hash }) })`,
        `import { useLocation } from '@tanstack/react-router'\nuseLocation({ select: (l) => ({ pathname: l.pathname, hash: l.hash }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'useRouteContext with JSON selector',
        path.join(registeredFalseDir, 'test.ts'),
        'useRouteContext',
        `import { useRouteContext } from '@tanstack/react-router'\nuseRouteContext({ from: '/posts', select: (c) => ({ id: c.user.id, name: c.user.name }) })`,
        `import { useRouteContext } from '@tanstack/react-router'\nuseRouteContext({ from: '/posts', select: (c) => ({ id: c.user.id, name: c.user.name }), structuralSharing: true })`,
      ),

      // Route-bound hooks on Route and getRouteApi()
      singleCallInvalid(
        'Route.useMatch',
        path.join(registeredFalseDir, 'test.ts'),
        'useMatch',
        `import { createRoute } from '@tanstack/react-router'\nconst Route = createRoute({ path: '/posts' })\nRoute.useMatch({ select: (m) => ({ id: m.id }) })`,
        `import { createRoute } from '@tanstack/react-router'\nconst Route = createRoute({ path: '/posts' })\nRoute.useMatch({ select: (m) => ({ id: m.id }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'Route.useLoaderData',
        path.join(registeredFalseDir, 'test.ts'),
        'useLoaderData',
        `import { createRoute } from '@tanstack/react-router'\nconst Route = createRoute({ path: '/posts' })\nRoute.useLoaderData({ select: (d) => d.items })`,
        `import { createRoute } from '@tanstack/react-router'\nconst Route = createRoute({ path: '/posts' })\nRoute.useLoaderData({ select: (d) => d.items, structuralSharing: true })`,
      ),
      singleCallInvalid(
        'Route.useLoaderDeps',
        path.join(registeredFalseDir, 'test.ts'),
        'useLoaderDeps',
        `import { createRoute } from '@tanstack/react-router'\nconst Route = createRoute({ path: '/posts' })\nRoute.useLoaderDeps({ select: (d) => ({ page: d.page }) })`,
        `import { createRoute } from '@tanstack/react-router'\nconst Route = createRoute({ path: '/posts' })\nRoute.useLoaderDeps({ select: (d) => ({ page: d.page }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'Route.useParams',
        path.join(registeredFalseDir, 'test.ts'),
        'useParams',
        `import { createRoute } from '@tanstack/react-router'\nconst Route = createRoute({ path: '/posts' })\nRoute.useParams({ select: (p) => ({ postId: p.postId }) })`,
        `import { createRoute } from '@tanstack/react-router'\nconst Route = createRoute({ path: '/posts' })\nRoute.useParams({ select: (p) => ({ postId: p.postId }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'Route.useSearch',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { createRoute } from '@tanstack/react-router'\nconst Route = createRoute({ path: '/posts' })\nRoute.useSearch({ select: (s) => s.filter })`,
        `import { createRoute } from '@tanstack/react-router'\nconst Route = createRoute({ path: '/posts' })\nRoute.useSearch({ select: (s) => s.filter, structuralSharing: true })`,
      ),
      singleCallInvalid(
        'Route.useRouteContext',
        path.join(registeredFalseDir, 'test.ts'),
        'useRouteContext',
        `import { createRoute } from '@tanstack/react-router'\nconst Route = createRoute({ path: '/posts' })\nRoute.useRouteContext({ select: (c) => ({ id: c.user.id, name: c.user.name }) })`,
        `import { createRoute } from '@tanstack/react-router'\nconst Route = createRoute({ path: '/posts' })\nRoute.useRouteContext({ select: (c) => ({ id: c.user.id, name: c.user.name }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'getRouteApi().useSearch',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { getRouteApi } from '@tanstack/react-router'\nconst api = getRouteApi('/posts')\napi.useSearch({ select: (s) => ({ page: s.page }) })`,
        `import { getRouteApi } from '@tanstack/react-router'\nconst api = getRouteApi('/posts')\napi.useSearch({ select: (s) => ({ page: s.page }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'getRouteApi().useRouteContext',
        path.join(registeredFalseDir, 'test.ts'),
        'useRouteContext',
        `import { getRouteApi } from '@tanstack/react-router'\nconst api = getRouteApi('/posts')\napi.useRouteContext({ select: (c) => ({ id: c.user.id, name: c.user.name }) })`,
        `import { getRouteApi } from '@tanstack/react-router'\nconst api = getRouteApi('/posts')\napi.useRouteContext({ select: (c) => ({ id: c.user.id, name: c.user.name }), structuralSharing: true })`,
      ),

      // Aliased, namespace, and cross-file re-exported hooks
      singleCallInvalid(
        'namespace import Router.useSearch',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import * as Router from '@tanstack/react-router'\nRouter.useSearch({ from: '/posts', select: (s) => ({ page: s.page }) })`,
        `import * as Router from '@tanstack/react-router'\nRouter.useSearch({ from: '/posts', select: (s) => ({ page: s.page }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'aliased import useLocalSearch',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch as useLocalSearch } from '@tanstack/react-router'\nuseLocalSearch({ from: '/posts', select: (s) => ({ page: s.page }) })`,
        `import { useSearch as useLocalSearch } from '@tanstack/react-router'\nuseLocalSearch({ from: '/posts', select: (s) => ({ page: s.page }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'cross-file re-exported hook useAppSearch',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useAppSearch } from './reexport'\nuseAppSearch({ from: '/posts', select: (s) => ({ page: s.page }) })`,
        `import { useAppSearch } from './reexport'\nuseAppSearch({ from: '/posts', select: (s) => ({ page: s.page }), structuralSharing: true })`,
      ),

      // Complex JSON-compatible return types
      singleCallInvalid(
        'optional JSON object union',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select: (s) => (s.page > 0 ? { page: s.page } : undefined) })`,
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select: (s) => (s.page > 0 ? { page: s.page } : undefined), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'tuple return type',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select: (s): [number, string] => [s.page, s.filter.tag] })`,
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select: (s): [number, string] => [s.page, s.filter.tag], structuralSharing: true })`,
      ),
      singleCallInvalid(
        'readonly tuple return type',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\ndeclare const readonlyTuple: readonly [string, number]\nuseSearch({ from: '/posts', select: () => readonlyTuple })`,
        `import { useSearch } from '@tanstack/react-router'\ndeclare const readonlyTuple: readonly [string, number]\nuseSearch({ from: '/posts', select: () => readonlyTuple, structuralSharing: true })`,
      ),
      singleCallInvalid(
        'ReadonlyArray return type',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\ndeclare const readonlyArr: ReadonlyArray<{ id: number }>\nuseSearch({ from: '/posts', select: () => readonlyArr })`,
        `import { useSearch } from '@tanstack/react-router'\ndeclare const readonlyArr: ReadonlyArray<{ id: number }>\nuseSearch({ from: '/posts', select: () => readonlyArr, structuralSharing: true })`,
      ),
      singleCallInvalid(
        'Record<string, number> return type',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\ndeclare const record: Record<string, number>\nuseSearch({ from: '/posts', select: () => record })`,
        `import { useSearch } from '@tanstack/react-router'\ndeclare const record: Record<string, number>\nuseSearch({ from: '/posts', select: () => record, structuralSharing: true })`,
      ),
      singleCallInvalid(
        'recursive TreeNode interface return type',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\ninterface TreeNode { id: string; children: Array<TreeNode> }\ndeclare const tree: TreeNode\nuseSearch({ from: '/posts', select: () => tree })`,
        `import { useSearch } from '@tanstack/react-router'\ninterface TreeNode { id: string; children: Array<TreeNode> }\ndeclare const tree: TreeNode\nuseSearch({ from: '/posts', select: () => tree, structuralSharing: true })`,
      ),
      singleCallInvalid(
        'recursive named Dict object return type',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\ntype Dict = { [k: string]: string | Dict }\ndeclare const dict: Dict\nuseSearch({ from: '/posts', select: () => dict })`,
        `import { useSearch } from '@tanstack/react-router'\ntype Dict = { [k: string]: string | Dict }\ndeclare const dict: Dict\nuseSearch({ from: '/posts', select: () => dict, structuralSharing: true })`,
      ),
      singleCallInvalid(
        'user-defined domain interfaces sharing built-in names (Node, File, Event)',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\ninterface Node { id: string }\ninterface File { path: string; size: number }\ninterface Event { kind: string }\ndeclare const payload: { node: Node; file: File; event: Event }\nuseSearch({ from: '/posts', select: () => payload })`,
        `import { useSearch } from '@tanstack/react-router'\ninterface Node { id: string }\ninterface File { path: string; size: number }\ninterface Event { kind: string }\ndeclare const payload: { node: Node; file: File; event: Event }\nuseSearch({ from: '/posts', select: () => payload, structuralSharing: true })`,
      ),
      singleCallInvalid(
        'optional Function-named property and narrowed literal Function-named property',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select: (s) => ({ name: s.filter.tag as string | undefined, optionalOnly: true as const }) })`,
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select: (s) => ({ name: s.filter.tag as string | undefined, optionalOnly: true as const }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'weak object with only optional name property',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\ndeclare const optName: { name?: string }\nuseSearch({ from: '/posts', select: () => optName })`,
        `import { useSearch } from '@tanstack/react-router'\ndeclare const optName: { name?: string }\nuseSearch({ from: '/posts', select: () => optName, structuralSharing: true })`,
      ),
      singleCallInvalid(
        'enum property inside plain object',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\nenum Status { Active = 'active', Inactive = 'inactive' }\ndeclare const status: Status\nuseSearch({ from: '/posts', select: () => ({ status }) })`,
        `import { useSearch } from '@tanstack/react-router'\nenum Status { Active = 'active', Inactive = 'inactive' }\ndeclare const status: Status\nuseSearch({ from: '/posts', select: () => ({ status }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'empty tuple return type',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\ndeclare const emptyTuple: readonly []\nuseSearch({ from: '/posts', select: () => emptyTuple })`,
        `import { useSearch } from '@tanstack/react-router'\ndeclare const emptyTuple: readonly []\nuseSearch({ from: '/posts', select: () => emptyTuple, structuralSharing: true })`,
      ),
      singleCallInvalid(
        'union spread without structuralSharing in any branch',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\ndeclare const baseUnion: { from: '/posts' } | { strict: false }\nuseSearch({ ...baseUnion, select: (s) => ({ page: s.page }) })`,
        `import { useSearch } from '@tanstack/react-router'\ndeclare const baseUnion: { from: '/posts' } | { strict: false }\nuseSearch({ ...baseUnion, select: (s) => ({ page: s.page }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'phantom unique-symbol branded object',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\ndeclare const brand: unique symbol\ntype BrandedObj = { page: number } & { readonly [brand]: { Search: true } }\ndeclare const brandedObj: BrandedObj\nuseSearch({ from: '/posts', select: () => brandedObj })`,
        `import { useSearch } from '@tanstack/react-router'\ndeclare const brand: unique symbol\ntype BrandedObj = { page: number } & { readonly [brand]: { Search: true } }\ndeclare const brandedObj: BrandedObj\nuseSearch({ from: '/posts', select: () => brandedObj, structuralSharing: true })`,
      ),
      singleCallInvalid(
        'helper function selector and conditional union of valid selectors',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\ntype Selected = { page: number } | { count: number }\nconst selectA = (s: { page: number }): Selected => ({ page: s.page })\nconst selectB = (s: { page: number }): Selected => ({ count: s.page })\ndeclare const cond: boolean\nuseSearch({ from: '/posts', select: cond ? selectA : selectB })`,
        `import { useSearch } from '@tanstack/react-router'\ntype Selected = { page: number } | { count: number }\nconst selectA = (s: { page: number }): Selected => ({ page: s.page })\nconst selectB = (s: { page: number }): Selected => ({ count: s.page })\ndeclare const cond: boolean\nuseSearch({ from: '/posts', select: cond ? selectA : selectB, structuralSharing: true })`,
      ),

      // Options variables, spreads, structuralSharing: undefined, optional/union router
      singleCallInvalid(
        'options variable without structuralSharing reports with no suggestion',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\nconst optsNoSS = { from: '/posts' as const, select: (s: { page: number }) => ({ page: s.page }) }\nuseSearch(optsNoSS)`,
        null,
      ),
      singleCallInvalid(
        'spread options without structuralSharing reports with suggestion',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\nconst baseNoSS = { from: '/posts' as const }\nuseSearch({ ...baseNoSS, select: (s) => ({ page: s.page }) })`,
        `import { useSearch } from '@tanstack/react-router'\nconst baseNoSS = { from: '/posts' as const }\nuseSearch({ ...baseNoSS, select: (s) => ({ page: s.page }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'explicit structuralSharing: undefined reports without duplicate-key suggestion',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', structuralSharing: undefined, select: (s) => ({ page: s.page }) })`,
        null,
      ),
      singleCallInvalid(
        'useRouterState with optional routerWithTrue | undefined falls back to context router (false)',
        path.join(registeredFalseDir, 'test.ts'),
        'useRouterState',
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\ndeclare const maybeRouter: typeof routerWithTrue | undefined\nuseRouterState({ router: maybeRouter, select: (s) => ({ pathname: s.location.pathname }) })`,
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\ndeclare const maybeRouter: typeof routerWithTrue | undefined\nuseRouterState({ router: maybeRouter, select: (s) => ({ pathname: s.location.pathname }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'useRouterState with union routerWithTrue | router (false)',
        path.join(registeredFalseDir, 'test.ts'),
        'useRouterState',
        `import { useRouterState } from '@tanstack/react-router'\nimport { router, routerWithTrue } from './register'\ndeclare const unionRouter: typeof router | typeof routerWithTrue\nuseRouterState({ router: unionRouter, select: (s) => ({ pathname: s.location.pathname }) })`,
        `import { useRouterState } from '@tanstack/react-router'\nimport { router, routerWithTrue } from './register'\ndeclare const unionRouter: typeof router | typeof routerWithTrue\nuseRouterState({ router: unionRouter, select: (s) => ({ pathname: s.location.pathname }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'local variable alias of useSearch with object literal',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\nconst fn = useSearch\nfn({ from: '/posts', select: (s) => ({ page: s.page }) })`,
        `import { useSearch } from '@tanstack/react-router'\nconst fn = useSearch\nfn({ from: '/posts', select: (s) => ({ page: s.page }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'local use-prefixed variable alias of useSearch with options variable',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\nconst useAlias = useSearch\nconst opts = { from: '/posts' as const, select: (s: { page: number }) => ({ page: s.page }) }\nuseAlias(opts)`,
        null,
      ),
      singleCallInvalid(
        'destructured route-bound hook with options variable',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { getRouteApi } from '@tanstack/react-router'\nconst { useSearch: useRouteSearch } = getRouteApi('/posts')\nconst opts = { select: (s: { page: number }) => ({ page: s.page }) }\nuseRouteSearch(opts)`,
        null,
      ),
      singleCallInvalid(
        'parenthesized callee preserves detection',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\n;(useSearch)({ from: '/posts', select: (s) => ({ page: s.page }) })`,
        `import { useSearch } from '@tanstack/react-router'\n;(useSearch)({ from: '/posts', select: (s) => ({ page: s.page }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'aliased import called with options variable',
        path.join(registeredFalseDir, 'test.ts'),
        'useRouterState',
        `import { useRouterState as useRS } from '@tanstack/react-router'\nconst opts = { select: (s: { location: { pathname: string } }) => ({ pathname: s.location.pathname }) }\nuseRS(opts)`,
        null,
      ),
      singleCallInvalid(
        'homomorphic mapped type over method signature preserves detection',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\ninterface BaseHooks { useAppSearch(): void }\ntype AsRouterHooks<T> = { [K in keyof T]: typeof useSearch }\ndeclare const hooks: AsRouterHooks<BaseHooks>\nhooks.useAppSearch({ from: '/posts', select: (s) => ({ page: s.page }) })`,
        `import { useSearch } from '@tanstack/react-router'\ninterface BaseHooks { useAppSearch(): void }\ntype AsRouterHooks<T> = { [K in keyof T]: typeof useSearch }\ndeclare const hooks: AsRouterHooks<BaseHooks>\nhooks.useAppSearch({ from: '/posts', select: (s) => ({ page: s.page }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'homomorphic mapped type over namespace variable preserves detection',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\ndeclare namespace NS { export const useX: () => void }\ntype AsRouterHooks<T> = { [K in keyof T]: typeof useSearch }\ndeclare const hooks: AsRouterHooks<typeof NS>\nhooks.useX({ from: '/posts', select: (s) => ({ page: s.page }) })`,
        `import { useSearch } from '@tanstack/react-router'\ndeclare namespace NS { export const useX: () => void }\ntype AsRouterHooks<T> = { [K in keyof T]: typeof useSearch }\ndeclare const hooks: AsRouterHooks<typeof NS>\nhooks.useX({ from: '/posts', select: (s) => ({ page: s.page }), structuralSharing: true })`,
      ),

      singleCallInvalid(
        'explicit TRouter type argument does not suppress flagging when registered router has defaultStructuralSharing: false',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\nuseSearch<typeof routerWithTrue, '/posts', true, true, { page: number }>({ from: '/posts', select: (s) => ({ page: s.page }) })`,
        `import { useSearch } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\nuseSearch<typeof routerWithTrue, '/posts', true, true, { page: number }>({ from: '/posts', select: (s) => ({ page: s.page }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'explicit TRouter type argument on useLocation does not suppress flagging when registered router has defaultStructuralSharing: false',
        path.join(registeredFalseDir, 'test.ts'),
        'useLocation',
        `import { useLocation } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\nuseLocation<typeof routerWithTrue, { pathname: string }>({ select: (l) => ({ pathname: l.pathname }) })`,
        `import { useLocation } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\nuseLocation<typeof routerWithTrue, { pathname: string }>({ select: (l) => ({ pathname: l.pathname }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'conditional select between two non-nullable functions is still flagged',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\ndeclare const cond: boolean\nuseSearch({ from: '/posts', select: cond ? (s) => ({ page: s.page }) : (s) => ({ page: s.page + 1 }) })`,
        `import { useSearch } from '@tanstack/react-router'\ndeclare const cond: boolean\nuseSearch({ from: '/posts', select: cond ? (s) => ({ page: s.page }) : (s) => ({ page: s.page + 1 }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'required select property overriding an optional spread is still flagged',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\ndeclare const extra: { select?: (s: { page: number }) => { page: number } }\nuseSearch({ from: '/posts', ...extra, select: (s) => ({ page: s.page }) })`,
        `import { useSearch } from '@tanstack/react-router'\ndeclare const extra: { select?: (s: { page: number }) => { page: number } }\nuseSearch({ from: '/posts', ...extra, select: (s) => ({ page: s.page }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'useRouterState with nullable routerWithTrue falls back to registered false router',
        path.join(registeredFalseDir, 'test.ts'),
        'useRouterState',
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\ndeclare const maybeTrueRouter: typeof routerWithTrue | undefined\nuseRouterState({ router: maybeTrueRouter, select: (s) => ({ pathname: s.location.pathname }) })`,
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\ndeclare const maybeTrueRouter: typeof routerWithTrue | undefined\nuseRouterState({ router: maybeTrueRouter, select: (s) => ({ pathname: s.location.pathname }), structuralSharing: true })`,
      ),

      // Suggestion formatting edge cases
      singleCallInvalid(
        'single-line trailing comma preserves trailing comma',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select: (s) => ({ page: s.page }), })`,
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select: (s) => ({ page: s.page }), structuralSharing: true, })`,
      ),
      singleCallInvalid(
        'multiline suggestion preserves indentation and trailing comma',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\n\nuseSearch({\n  from: '/posts',\n  select: (s) => ({ page: s.page }),\n})`,
        `import { useSearch } from '@tanstack/react-router'\n\nuseSearch({\n  from: '/posts',\n  select: (s) => ({ page: s.page }),\n  structuralSharing: true,\n})`,
      ),
      singleCallInvalid(
        'multiline suggestion without trailing comma',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\n\nuseSearch({\n  from: '/posts',\n  select: (s) => ({ page: s.page })\n})`,
        `import { useSearch } from '@tanstack/react-router'\n\nuseSearch({\n  from: '/posts',\n  select: (s) => ({ page: s.page }),\n  structuralSharing: true\n})`,
      ),
    ],
  },
)

// 2. Registered router with defaultStructuralSharing: true
createTypeCheckedTester(registeredTrueDir).run(
  `${name} (defaultStructuralSharing: true)`,
  rule,
  {
    valid: [
      {
        name: 'does not flag any hook when registered router sets defaultStructuralSharing: true',
        filename: path.join(registeredTrueDir, 'test.ts'),
        code: `
          import {
            createRoute,
            getRouteApi,
            useLoaderData,
            useLocation,
            useMatches,
            useRouteContext,
            useRouterState,
            useSearch,
          } from '@tanstack/react-router'
          import type { AnyRouter } from '@tanstack/react-router'
          import { router, routerWithFalse } from './register'

          const Route = createRoute({ path: '/posts' })
          const api = getRouteApi('/posts')
          declare const maybeRouter: typeof router | undefined

          useRouterState({ select: (s) => ({ pathname: s.location.pathname }) })
          useRouterState({ router: undefined, select: (s) => ({ pathname: s.location.pathname }) })
          useRouterState({ router: maybeRouter, select: (s) => ({ pathname: s.location.pathname }) })
          useRouterState<typeof routerWithFalse, { pathname: string }>({
            select: (s) => ({ pathname: s.location.pathname }),
          })
          useMatches({ select: (ms) => ms.map((m) => m.routeId) })
          useLoaderData({ from: '/posts', select: (d) => ({ title: d.title }) })
          useSearch({ from: '/posts', select: (s) => ({ page: s.page }) })
          useSearch<typeof routerWithFalse, '/posts', true, true, { page: number }>({
            from: '/posts',
            select: (s) => ({ page: s.page }),
          })
          useLocation<AnyRouter, { pathname: string }>({
            select: (l) => ({ pathname: l.pathname }),
          })
          useRouteContext({ from: '/posts', select: (c) => ({ id: c.user.id, name: c.user.name }) })
          Route.useSearch({ select: (s) => ({ page: s.page }) })
          Route.useRouteContext({ select: (c) => ({ id: c.user.id, name: c.user.name }) })
          api.useSearch({ select: (s) => ({ page: s.page }) })
          api.useRouteContext({ select: (c) => ({ id: c.user.id, name: c.user.name }) })
        `,
      },
    ],
    invalid: [
      singleCallInvalid(
        'flags explicit router override with defaultStructuralSharing: false',
        path.join(registeredTrueDir, 'test.ts'),
        'useRouterState',
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithFalse } from './register'\nuseRouterState({ router: routerWithFalse, select: (s) => ({ pathname: s.location.pathname }) })`,
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithFalse } from './register'\nuseRouterState({ router: routerWithFalse, select: (s) => ({ pathname: s.location.pathname }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'flags explicit any-typed router override instead of inheriting context defaultStructuralSharing: true',
        path.join(registeredTrueDir, 'test.ts'),
        'useRouterState',
        `import { useRouterState } from '@tanstack/react-router'\ndeclare const anyRouter: any\nuseRouterState({ router: anyRouter, select: (s) => ({ pathname: s.location.pathname }) })`,
        `import { useRouterState } from '@tanstack/react-router'\ndeclare const anyRouter: any\nuseRouterState({ router: anyRouter, select: (s) => ({ pathname: s.location.pathname }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'flags union options where one branch overrides router with defaultStructuralSharing: false',
        path.join(registeredTrueDir, 'test.ts'),
        'useRouterState',
        `import { useRouterState } from '@tanstack/react-router'\nimport type { routerWithFalse } from './register'\ndeclare const opts: { router: typeof routerWithFalse; select: (s: { location: { pathname: string } }) => { pathname: string } } | { select: (s: { location: { pathname: string } }) => { pathname: string } }\nuseRouterState(opts)`,
        null,
      ),
    ],
  },
)

// 2b. exactOptionalPropertyTypes: true edge cases
createTypeCheckedTester(exactOptionalDir).run(
  `${name} (exactOptionalPropertyTypes: true)`,
  rule,
  {
    valid: [
      {
        name: 'skips optional select property under exactOptionalPropertyTypes: true',
        filename: path.join(exactOptionalDir, 'test.ts'),
        code: `
          import { useSearch } from '@tanstack/react-router'
          declare const opts: {
            from: '/posts'
            select?: (s: { page: number }) => { page: number }
          }
          useSearch(opts)
        `,
      },
    ],
    invalid: [
      singleCallInvalid(
        'flags optional routerWithTrue under exactOptionalPropertyTypes: true when registered router has defaultStructuralSharing: false',
        path.join(exactOptionalDir, 'test.ts'),
        'useRouterState',
        `import { useRouterState } from '@tanstack/react-router'\nimport type { routerWithTrue } from './register'\ndeclare const opts: { router?: typeof routerWithTrue; select: (s: { location: { pathname: string } }) => { pathname: string } }\nuseRouterState(opts)`,
        null,
      ),
    ],
  },
)

// 2c. strictNullChecks: false edge cases
createTypeCheckedTester(nonStrictNullChecksDir).run(
  `${name} (strictNullChecks: false)`,
  rule,
  {
    valid: [
      {
        name: 'skips conditional, identifier, options-variable, and spread-overwritten select when strictNullChecks is off',
        filename: path.join(nonStrictNullChecksDir, 'test.ts'),
        code: `
          import { useSearch } from '@tanstack/react-router'
          declare const ready: boolean
          declare const maybeSelect: (s: { page: number }) => { page: number }
          declare const extra: { select: typeof maybeSelect }
          declare const opts: {
            from: '/posts'
            select: (s: { page: number }) => { page: number }
          }
          useSearch({
            from: '/posts',
            select: ready ? (s) => ({ page: s.page }) : undefined,
          })
          useSearch({
            from: '/posts',
            select: ready ? (s) => ({ page: s.page }) : null,
          })
          useSearch({
            from: '/posts',
            select: maybeSelect,
          })
          useSearch({
            from: '/posts',
            select: (s) => ({ page: s.page }),
            ...extra,
          })
          useSearch(opts)
        `,
      },
      {
        name: 'skips explicit routerWithTrue override, nullish-coalesced routerWithTrue, and unconditional routerWithTrue spreads when strictNullChecks is off',
        filename: path.join(nonStrictNullChecksDir, 'test.ts'),
        code: `
          import { useRouterState } from '@tanstack/react-router'
          import { routerWithTrue } from './register'
          declare const ready: boolean
          const tail = { router: routerWithTrue }
          useRouterState({
            router: routerWithTrue,
            select: (s) => ({ pathname: s.location.pathname }),
          })
          useRouterState({
            router: (ready ? routerWithTrue : undefined) ?? routerWithTrue,
            select: (s) => ({ pathname: s.location.pathname }),
          })
          useRouterState({
            router: ready ? routerWithTrue : null,
            ...{ router: routerWithTrue },
            select: (s) => ({ pathname: s.location.pathname }),
          })
          useRouterState({
            router: ready ? routerWithTrue : null,
            ...tail,
            select: (s) => ({ pathname: s.location.pathname }),
          })
          useRouterState({
            router: routerWithTrue,
            ...(ready ? { router: routerWithTrue } : undefined),
            select: (s) => ({ pathname: s.location.pathname }),
          })
        `,
      },
    ],
    invalid: [
      singleCallInvalid(
        'flags inline arrow select when strictNullChecks is off',
        path.join(nonStrictNullChecksDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select: (s) => ({ page: s.page }) })`,
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select: (s) => ({ page: s.page }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'flags inline function expression select when strictNullChecks is off',
        path.join(nonStrictNullChecksDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select: function (s) { return { page: s.page } } })`,
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select: function (s) { return { page: s.page } }, structuralSharing: true })`,
      ),
      singleCallInvalid(
        'flags method shorthand select when strictNullChecks is off',
        path.join(nonStrictNullChecksDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select(s) { return { page: s.page } } })`,
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select(s) { return { page: s.page } }, structuralSharing: true })`,
      ),
      singleCallInvalid(
        'flags spread followed by inline select when strictNullChecks is off',
        path.join(nonStrictNullChecksDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\ndeclare const base: { from: '/posts' }\nuseSearch({ ...base, select: (s) => ({ page: s.page }) })`,
        `import { useSearch } from '@tanstack/react-router'\ndeclare const base: { from: '/posts' }\nuseSearch({ ...base, select: (s) => ({ page: s.page }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'flags router: undefined falling back to false context router when strictNullChecks is off',
        path.join(nonStrictNullChecksDir, 'test.ts'),
        'useRouterState',
        `import { useRouterState } from '@tanstack/react-router'\nuseRouterState({ router: undefined, select: (s) => ({ pathname: s.location.pathname }) })`,
        `import { useRouterState } from '@tanstack/react-router'\nuseRouterState({ router: undefined, select: (s) => ({ pathname: s.location.pathname }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'flags router: null falling back to false context router when strictNullChecks is off',
        path.join(nonStrictNullChecksDir, 'test.ts'),
        'useRouterState',
        `import { useRouterState } from '@tanstack/react-router'\nuseRouterState({ router: null, select: (s) => ({ pathname: s.location.pathname }) })`,
        `import { useRouterState } from '@tanstack/react-router'\nuseRouterState({ router: null, select: (s) => ({ pathname: s.location.pathname }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'flags conditional routerWithTrue : undefined falling back to false context router when strictNullChecks is off',
        path.join(nonStrictNullChecksDir, 'test.ts'),
        'useRouterState',
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\ndeclare const ready: boolean\nuseRouterState({ router: ready ? routerWithTrue : undefined, select: (s) => ({ pathname: s.location.pathname }) })`,
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\ndeclare const ready: boolean\nuseRouterState({ router: ready ? routerWithTrue : undefined, select: (s) => ({ pathname: s.location.pathname }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'flags conditional routerWithTrue : null falling back to false context router when strictNullChecks is off',
        path.join(nonStrictNullChecksDir, 'test.ts'),
        'useRouterState',
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\ndeclare const ready: boolean\nuseRouterState({ router: ready ? routerWithTrue : null, select: (s) => ({ pathname: s.location.pathname }) })`,
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\ndeclare const ready: boolean\nuseRouterState({ router: ready ? routerWithTrue : null, select: (s) => ({ pathname: s.location.pathname }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'flags logical-AND routerWithTrue falling back to false context router when strictNullChecks is off',
        path.join(nonStrictNullChecksDir, 'test.ts'),
        'useRouterState',
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\ndeclare const ready: boolean\nuseRouterState({ router: ready && routerWithTrue, select: (s) => ({ pathname: s.location.pathname }) })`,
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\ndeclare const ready: boolean\nuseRouterState({ router: ready && routerWithTrue, select: (s) => ({ pathname: s.location.pathname }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'flags nullish-coalesced logical-AND routerWithTrue falling back to false context router when strictNullChecks is off',
        path.join(nonStrictNullChecksDir, 'test.ts'),
        'useRouterState',
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\ndeclare const ready: boolean\nuseRouterState({ router: (ready && routerWithTrue) ?? routerWithTrue, select: (s) => ({ pathname: s.location.pathname }) })`,
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\ndeclare const ready: boolean\nuseRouterState({ router: (ready && routerWithTrue) ?? routerWithTrue, select: (s) => ({ pathname: s.location.pathname }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'flags fallback router followed by conditionally undefined spread when strictNullChecks is off',
        path.join(nonStrictNullChecksDir, 'test.ts'),
        'useRouterState',
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\ndeclare const ready: boolean\nuseRouterState({ router: ready ? routerWithTrue : null, ...(ready ? { router: routerWithTrue } : undefined), select: (s) => ({ pathname: s.location.pathname }) })`,
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\ndeclare const ready: boolean\nuseRouterState({ router: ready ? routerWithTrue : null, ...(ready ? { router: routerWithTrue } : undefined), select: (s) => ({ pathname: s.location.pathname }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'flags fallback router followed by logical-AND spread when strictNullChecks is off',
        path.join(nonStrictNullChecksDir, 'test.ts'),
        'useRouterState',
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\ndeclare const ready: boolean\nuseRouterState({ router: ready ? routerWithTrue : null, ...(ready && { router: routerWithTrue }), select: (s) => ({ pathname: s.location.pathname }) })`,
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\ndeclare const ready: boolean\nuseRouterState({ router: ready ? routerWithTrue : null, ...(ready && { router: routerWithTrue }), select: (s) => ({ pathname: s.location.pathname }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'flags routerWithTrue overwritten by inline spread with fallback router when strictNullChecks is off',
        path.join(nonStrictNullChecksDir, 'test.ts'),
        'useRouterState',
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\ndeclare const ready: boolean\nuseRouterState({ router: routerWithTrue, ...{ router: ready ? routerWithTrue : undefined }, select: (s) => ({ pathname: s.location.pathname }) })`,
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithTrue } from './register'\ndeclare const ready: boolean\nuseRouterState({ router: routerWithTrue, ...{ router: ready ? routerWithTrue : undefined }, select: (s) => ({ pathname: s.location.pathname }), structuralSharing: true })`,
      ),
    ],
  },
)

// 2d. strictNullChecks: false with registered router defaultStructuralSharing: true
createTypeCheckedTester(nonStrictNullChecksTrueDir).run(
  `${name} (strictNullChecks: false, defaultStructuralSharing: true)`,
  rule,
  {
    valid: [
      {
        name: 'falls back to enabled context router for omitted, undefined, null, conditional, and logical-AND opts.router when strictNullChecks is off',
        filename: path.join(nonStrictNullChecksTrueDir, 'test.ts'),
        code: `
          import { useRouterState } from '@tanstack/react-router'
          import { router } from './register'
          declare const ready: boolean
          useRouterState({ select: (s) => ({ pathname: s.location.pathname }) })
          useRouterState({ router: undefined, select: (s) => ({ pathname: s.location.pathname }) })
          useRouterState({ router: null, select: (s) => ({ pathname: s.location.pathname }) })
          useRouterState({ router: ready ? router : undefined, select: (s) => ({ pathname: s.location.pathname }) })
          useRouterState({ router: ready && router, select: (s) => ({ pathname: s.location.pathname }) })
          useRouterState({ router, select: (s) => ({ pathname: s.location.pathname }) })
        `,
      },
    ],
    invalid: [
      singleCallInvalid(
        'flags explicit routerWithFalse override when strictNullChecks is off and context router is enabled',
        path.join(nonStrictNullChecksTrueDir, 'test.ts'),
        'useRouterState',
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithFalse } from './register'\nuseRouterState({ router: routerWithFalse, select: (s) => ({ pathname: s.location.pathname }) })`,
        `import { useRouterState } from '@tanstack/react-router'\nimport { routerWithFalse } from './register'\nuseRouterState({ router: routerWithFalse, select: (s) => ({ pathname: s.location.pathname }), structuralSharing: true })`,
      ),
    ],
  },
)

// 2e. Older @tanstack/react-router where useRouteContext does not accept structuralSharing
createTypeCheckedTester(legacyRouteContextDir).run(
  `${name} (legacy useRouteContext without structuralSharing)`,
  rule,
  {
    valid: [
      {
        name: 'skips useRouteContext and route-bound useRouteContext when options type lacks structuralSharing',
        filename: path.join(legacyRouteContextDir, 'test.ts'),
        code: `
          import { createRoute, getRouteApi, useRouteContext } from '@tanstack/react-router'
          const Route = createRoute({ path: '/posts' })
          const api = getRouteApi('/posts')
          useRouteContext({ from: '/posts', select: (c) => ({ id: c.user.id, name: c.user.name }) })
          Route.useRouteContext({ select: (c) => ({ id: c.user.id, name: c.user.name }) })
          api.useRouteContext({ select: (c) => ({ id: c.user.id, name: c.user.name }) })
        `,
      },
    ],
    invalid: [
      singleCallInvalid(
        'still flags hooks that support structuralSharing in the same older installation',
        path.join(legacyRouteContextDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select: (s) => ({ page: s.page }) })`,
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select: (s) => ({ page: s.page }), structuralSharing: true })`,
      ),
    ],
  },
)

// 3. Registered router with defaultStructuralSharing omitted
createTypeCheckedTester(registeredOmittedDir).run(
  `${name} (defaultStructuralSharing omitted)`,
  rule,
  {
    valid: [
      {
        name: 'skips primitives and non-JSON values',
        filename: path.join(registeredOmittedDir, 'test.ts'),
        code: `
          import { useLoaderData, useSearch } from '@tanstack/react-router'
          useSearch({ from: '/posts', select: (s) => s.page })
          useLoaderData({ from: '/posts', select: (d) => d.createdAt })
        `,
      },
    ],
    invalid: [
      singleCallInvalid(
        'flags eligible selectors when defaultStructuralSharing is omitted',
        path.join(registeredOmittedDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select: (s) => ({ page: s.page }) })`,
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select: (s) => ({ page: s.page }), structuralSharing: true })`,
      ),
    ],
  },
)

// 4. Registered router with dynamic boolean defaultStructuralSharing
createTypeCheckedTester(registeredBooleanDir).run(
  `${name} (defaultStructuralSharing: boolean)`,
  rule,
  {
    valid: [],
    invalid: [
      singleCallInvalid(
        'flags eligible selectors when defaultStructuralSharing is wide boolean',
        path.join(registeredBooleanDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select: (s) => ({ page: s.page }) })`,
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ from: '/posts', select: (s) => ({ page: s.page }), structuralSharing: true })`,
      ),
    ],
  },
)

// 5. Unregistered router (no interface Register augmentation)
createTypeCheckedTester(unregisteredDir).run(
  `${name} (unregistered router)`,
  rule,
  {
    valid: [
      {
        name: 'does not flag any, unknown, primitives, non-JSON, branded primitives, empty nested objects, or recursive union/array cycles even when StructuralSharingOption short-circuits',
        filename: path.join(unregisteredDir, 'test.ts'),
        code: `
          import { useRouterState, useSearch } from '@tanstack/react-router'
          type BrandedId = string & { readonly __brand: 'Id' }
          type OpenTheme = 'light' | 'dark' | (string & {})
          enum NumEnum { A, B }
          const enum ConstNumEnum { A, B }
          enum ComputedNumEnum { A = Math.random() }
          type JsonValue =
            | string
            | number
            | boolean
            | null
            | Array<JsonValue>
            | { [k: string]: JsonValue }
          type JsonObj = { [k: string]: JsonValue }
          type RecArray = Array<RecArray>
          declare const id: BrandedId
          declare const theme: OpenTheme
          declare const emptyNested: { empty: {} }
          declare const nameWithOptCount: { name: string; count?: number }
          declare const numEnum: NumEnum
          declare const numEnumMember: NumEnum.A
          declare const constNumEnum: ConstNumEnum
          declare const computedNumEnum: ComputedNumEnum
          declare const jsonVal: JsonValue
          declare const jsonObj: JsonObj
          declare const recArr: RecArray

          useSearch({ strict: false, select: (s) => s.anything })
          useSearch({ strict: false, select: (s) => String(s.page) })
          useSearch({ strict: false, select: () => new Date() })
          useSearch({ strict: false, select: () => ({ fn: () => {} }) })
          useSearch({ strict: false, select: () => ({ id }) })
          useSearch({ strict: false, select: () => [id] })
          useSearch({ strict: false, select: () => ({ theme }) })
          useSearch({ strict: false, select: () => emptyNested })
          useSearch({ strict: false, select: () => ({ name: 'x' as string }) })
          useSearch({ strict: false, select: () => ({ length: 1 as number }) })
          useSearch({ strict: false, select: () => ({ length: numEnum }) })
          useSearch({ strict: false, select: () => ({ length: numEnumMember }) })
          useSearch({ strict: false, select: () => ({ length: constNumEnum }) })
          useSearch({ strict: false, select: () => ({ length: computedNumEnum }) })
          useSearch({ strict: false, select: () => nameWithOptCount })
          useSearch({ strict: false, select: () => ({ prototype: { a: 'x' } }) })
          useSearch({ strict: false, select: () => jsonVal })
          useSearch({ strict: false, select: () => jsonObj })
          useSearch({ strict: false, select: () => recArr })
          useRouterState({ select: (s) => s.matches.length })
          useRouterState({ select: (s) => s })
        `,
      },
    ],
    invalid: [
      singleCallInvalid(
        'flags concrete JSON object selector on unregistered router',
        path.join(unregisteredDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ strict: false, select: (s) => ({ page: Number(s.page) }) })`,
        `import { useSearch } from '@tanstack/react-router'\nuseSearch({ strict: false, select: (s) => ({ page: Number(s.page) }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'flags useRouterState JSON selector on unregistered router',
        path.join(unregisteredDir, 'test.ts'),
        'useRouterState',
        `import { useRouterState } from '@tanstack/react-router'\nuseRouterState({ select: (s) => ({ pathname: s.location.pathname, isLoading: s.isLoading }) })`,
        `import { useRouterState } from '@tanstack/react-router'\nuseRouterState({ select: (s) => ({ pathname: s.location.pathname, isLoading: s.isLoading }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'flags recursive TreeNode interface on unregistered router',
        path.join(unregisteredDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\ninterface TreeNode { id: string; children: Array<TreeNode> }\ndeclare const tree: TreeNode\nuseSearch({ strict: false, select: () => tree })`,
        `import { useSearch } from '@tanstack/react-router'\ninterface TreeNode { id: string; children: Array<TreeNode> }\ndeclare const tree: TreeNode\nuseSearch({ strict: false, select: () => tree, structuralSharing: true })`,
      ),
      singleCallInvalid(
        'flags string enum name and literal number length on unregistered router',
        path.join(unregisteredDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\nenum StrEnum { A = 'a', B = 'b' }\ndeclare const strEnum: StrEnum\ndeclare const litLen: 0 | 1\nuseSearch({ strict: false, select: () => ({ name: strEnum }) })\nuseSearch({ strict: false, select: () => ({ length: litLen }), structuralSharing: true })`,
        `import { useSearch } from '@tanstack/react-router'\nenum StrEnum { A = 'a', B = 'b' }\ndeclare const strEnum: StrEnum\ndeclare const litLen: 0 | 1\nuseSearch({ strict: false, select: () => ({ name: strEnum }), structuralSharing: true })\nuseSearch({ strict: false, select: () => ({ length: litLen }), structuralSharing: true })`,
      ),
      singleCallInvalid(
        'flags numeric literal union length on unregistered router',
        path.join(unregisteredDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\ndeclare const litLen: 0 | 1\nuseSearch({ strict: false, select: () => ({ length: litLen }) })`,
        `import { useSearch } from '@tanstack/react-router'\ndeclare const litLen: 0 | 1\nuseSearch({ strict: false, select: () => ({ length: litLen }), structuralSharing: true })`,
      ),
    ],
  },
)

describe(`${name} suggestion type-check verification`, () => {
  it('every suggested output compiles with zero TypeScript diagnostics under ValidateSelected', () => {
    const byDir = new Map<
      string,
      Array<{ name: string; ext: string; output: string }>
    >()
    for (const item of suggestedOutputs) {
      const list = byDir.get(item.dir) ?? []
      list.push({ name: item.name, ext: item.ext, output: item.output })
      byDir.set(item.dir, list)
    }

    expect(suggestedOutputs.length).toBeGreaterThan(25)

    for (const [dir, items] of byDir) {
      const checkFiles: Array<string> = []
      for (const [idx, item] of items.entries()) {
        const filePath = path.join(dir, `__check_${idx}${item.ext}`)
        fs.writeFileSync(filePath, item.output)
        checkFiles.push(filePath)
      }

      const configPath = path.join(dir, 'tsconfig.json')
      const configFile = ts.readConfigFile(configPath, ts.sys.readFile)
      const parsed = ts.parseJsonConfigFileContent(
        configFile.config,
        ts.sys,
        dir,
      )
      const program = ts.createProgram({
        rootNames: [...parsed.fileNames, ...checkFiles],
        options: parsed.options,
      })
      const diagnostics = checkFiles.flatMap((filePath) => {
        const sourceFile = program.getSourceFile(filePath)
        expect(sourceFile).toBeDefined()
        return ts.getPreEmitDiagnostics(program, sourceFile)
      })

      expect(
        diagnostics.map((d) => ({
          file: d.file?.fileName,
          code: d.code,
          message: ts.flattenDiagnosticMessageText(d.messageText, '\n'),
        })),
      ).toEqual([])
    }
  }, 30_000)

  it('bails out cleanly when parser program TypeFlags or SyntaxKind do not match any loaded TypeScript module', () => {
    const cases = [
      { flags: 999_999, kind: ts.SyntaxKind.SourceFile },
      { flags: ts.TypeFlags.String, kind: 999_999 },
    ]

    for (const { flags, kind } of cases) {
      const fakeProgram = {
        getTypeChecker: () => ({
          getStringType: () => ({ flags }),
        }),
        getCurrentDirectory: () => unregisteredDir,
      }
      const fakeAst = { type: 'Program' }
      const fakeContext = {
        filename: path.join(unregisteredDir, 'test.ts'),
        cwd: unregisteredDir,
        languageOptions: {
          parser: { meta: { name: '@typescript-eslint/parser' } },
        },
        sourceCode: {
          ast: fakeAst,
          parserServices: {
            program: fakeProgram,
            esTreeNodeToTSNodeMap: new Map([[fakeAst, { kind }]]),
            tsNodeToESTreeNodeMap: new Map(),
          },
        },
      }

      const listeners = rule.create(fakeContext as never)
      expect(listeners).toEqual({})
    }
  })

  it('skips files without TypeScript type information without throwing (default JS parser)', () => {
    const linter = new Linter({ configType: 'flat' })
    const jsCode = `export default [{ rules: {} }]\n`

    // Default JS parser (espree, no parserServices.program or AST maps)
    const jsMessages = linter.verify(
      jsCode,
      plugin.configs['flat/react-recommended-type-checked'],
      'eslint.config.js',
    )
    expect(jsMessages).toEqual([])
  })
})

// 6. Workspace packages/react-router/ collision and monorepo fallback
createTypeCheckedTester(workspaceCollisionDir).run(
  `${name} (non-TanStack Router workspace package collision)`,
  rule,
  {
    valid: [
      {
        name: 'does not flag hooks exported by an unrelated packages/react-router workspace package',
        filename: path.join(workspaceCollisionDir, 'test.ts'),
        code: `
          import { useLocation, useSearch } from './packages/react-router/src/index'
          useLocation({ select: (l) => ({ pathname: l.pathname }) })
          useSearch({ from: '/posts', select: (s) => ({ page: s.page }) })
        `,
      },
      {
        name: 'does not flag hooks from nested node_modules inside @tanstack/react-router',
        filename: path.join(workspaceCollisionDir, 'test.ts'),
        code: `
          import { useLocation } from './node_modules/@tanstack/react-router/node_modules/other-lib/index'
          useLocation({ select: (l) => ({ pathname: l.pathname }) })
        `,
      },
      {
        name: 'does not flag non-router arrow-function hooks or object methods with select',
        filename: path.join(workspaceCollisionDir, 'test.ts'),
        code: `
          const useArrow = <T,>(opts: { select?: (s: { page: number }) => T; structuralSharing?: boolean }) => opts.select?.({ page: 1 })
          const helper = {
            useSearch<T>(opts: { select?: (s: { page: number }) => T; structuralSharing?: boolean }) {
              return opts.select?.({ page: 1 })
            },
          }
          useArrow({ select: (s) => ({ page: s.page }) })
          helper.useSearch({ select: (s) => ({ page: s.page }) })
        `,
      },
    ],
    invalid: [],
  },
)

createTypeCheckedTester(monorepoReactRouterDir).run(
  `${name} (monorepo react-router package fallback)`,
  rule,
  {
    valid: [],
    invalid: [
      singleCallInvalid(
        'flags hooks from packages/react-router when package.json name is @tanstack/react-router',
        path.join(monorepoReactRouterDir, 'test.ts'),
        'useLocation',
        `import { useLocation } from './packages/react-router/src/index'\nuseLocation({ select: (l) => ({ pathname: l.pathname }) })`,
        `import { useLocation } from './packages/react-router/src/index'\nuseLocation({ select: (l) => ({ pathname: l.pathname }), structuralSharing: true })`,
      ),
    ],
  },
)

createTypeCheckedTester(jsdocDir).run(`${name} (checkJs JSDoc @type)`, rule, {
  valid: [],
  invalid: [
    singleCallInvalid(
      'flags JSDoc @type-annotated arrow wrapper in JS file',
      path.join(jsdocDir, 'test.js'),
      'useLocation',
      `import { useLocation } from '@tanstack/react-router'\n/** @type {typeof useLocation} */\nconst useAppLocation = (opts) => useLocation(opts)\nuseAppLocation({ select: (l) => ({ pathname: l.pathname }) })`,
      `import { useLocation } from '@tanstack/react-router'\n/** @type {typeof useLocation} */\nconst useAppLocation = (opts) => useLocation(opts)\nuseAppLocation({ select: (l) => ({ pathname: l.pathname }), structuralSharing: true })`,
    ),
    singleCallInvalid(
      'flags JSDoc @type-annotated function wrapper in JS file',
      path.join(jsdocDir, 'test.js'),
      'useLocation',
      `import { useLocation } from '@tanstack/react-router'\n/** @type {typeof useLocation} */\nfunction useAppLocation(opts) { return useLocation(opts) }\nuseAppLocation({ select: (l) => ({ pathname: l.pathname }) })`,
      `import { useLocation } from '@tanstack/react-router'\n/** @type {typeof useLocation} */\nfunction useAppLocation(opts) { return useLocation(opts) }\nuseAppLocation({ select: (l) => ({ pathname: l.pathname }), structuralSharing: true })`,
    ),
    singleCallInvalid(
      'flags JSDoc @type cast arrow wrapper in JS file',
      path.join(jsdocDir, 'test.js'),
      'useLocation',
      `import { useLocation } from '@tanstack/react-router'\nconst useCast = /** @type {typeof useLocation} */ ((opts) => useLocation(opts))\nuseCast({ select: (l) => ({ pathname: l.pathname }) })`,
      `import { useLocation } from '@tanstack/react-router'\nconst useCast = /** @type {typeof useLocation} */ ((opts) => useLocation(opts))\nuseCast({ select: (l) => ({ pathname: l.pathname }), structuralSharing: true })`,
    ),
  ],
})

// 7. Fast-path invariant: non-router hooks and non-1-arg calls skip getResolvedSignature
{
  let resolvedSignatureCalls = 0
  const spyRule: typeof rule = {
    ...rule,
    create(context) {
      resolvedSignatureCalls = 0
      const listeners = rule.create(context)
      const program = context.sourceCode.parserServices?.program
      if (!program || !listeners.CallExpression) {
        return listeners
      }
      const checker = program.getTypeChecker()
      const origCall = listeners.CallExpression
      return {
        ...listeners,
        CallExpression(node) {
          const origGetResolvedSignature = checker.getResolvedSignature
          checker.getResolvedSignature = (...args) => {
            resolvedSignatureCalls++
            return origGetResolvedSignature.apply(checker, args)
          }
          try {
            origCall(node)
          } finally {
            checker.getResolvedSignature = origGetResolvedSignature
          }
        },
        'Program:exit'() {
          const text = context.sourceCode.text
          const expectsRouterResolution =
            text.includes('useSearch(') &&
            !text.includes('structuralSharing: true')
          expect(resolvedSignatureCalls).toBe(expectsRouterResolution ? 1 : 0)
        },
      }
    },
  }

  createTypeCheckedTester(registeredFalseDir).run(
    `${name} (fast-path skips getResolvedSignature)`,
    spyRule,
    {
      valid: [
        {
          name: 'skips getResolvedSignature for non-router hooks and non-1-arg calls',
          filename: path.join(registeredFalseDir, 'test.ts'),
          code: `
function useState<S>(initial?: S): [S, (v: S) => void] { return [initial as S, () => {}] }
function useEffect(_fn: () => void, _deps: Array<unknown>) {}
function useCustomFn<T>(arg: T): T { return arg }
const useCustomArrow = <T,>(arg: T): T => arg
function useFakeQuery<T, S = T>(opts: { select?: (d: T) => S }): S { return opts.select as S }
declare const initial: { a: number }
useState()
useState(0)
useState(() => 1)
useState(initial)
useEffect(() => {}, [])
useCustomFn(initial)
useCustomArrow(initial)
useFakeQuery({ select: (d: { a: number }) => ({ a: d.a }) })`,
        },
      ],
      invalid: [
        singleCallInvalid(
          'only invokes getResolvedSignature for the actual TanStack Router hook call',
          path.join(registeredFalseDir, 'test.ts'),
          'useSearch',
          `import { useSearch } from '@tanstack/react-router'
function useState<S>(initial?: S): [S, (v: S) => void] { return [initial as S, () => {}] }
function useEffect(_fn: () => void, _deps: Array<unknown>) {}
function useCustomFn<T>(arg: T): T { return arg }
const useCustomArrow = <T,>(arg: T): T => arg
function useFakeQuery<T, S = T>(opts: { select?: (d: T) => S }): S { return opts.select as S }
declare const initial: { a: number }
useState()
useState(0)
useState(() => 1)
useState(initial)
useEffect(() => {}, [])
useCustomFn(initial)
useCustomArrow(initial)
useFakeQuery({ select: (d: { a: number }) => ({ a: d.a }) })
useSearch({ from: '/posts', select: (s) => ({ page: s.page }) })`,
          `import { useSearch } from '@tanstack/react-router'
function useState<S>(initial?: S): [S, (v: S) => void] { return [initial as S, () => {}] }
function useEffect(_fn: () => void, _deps: Array<unknown>) {}
function useCustomFn<T>(arg: T): T { return arg }
const useCustomArrow = <T,>(arg: T): T => arg
function useFakeQuery<T, S = T>(opts: { select?: (d: T) => S }): S { return opts.select as S }
declare const initial: { a: number }
useState()
useState(0)
useState(() => 1)
useState(initial)
useEffect(() => {}, [])
useCustomFn(initial)
useCustomArrow(initial)
useFakeQuery({ select: (d: { a: number }) => ({ a: d.a }) })
useSearch({ from: '/posts', select: (s) => ({ page: s.page }), structuralSharing: true })`,
        ),
      ],
    },
  )
}

// 8. Untyped @typescript-eslint/parser (e.g. files covered by disableTypeChecked)
new RuleTester({
  languageOptions: {
    parserOptions: {
      project: false,
      projectService: false,
    },
  },
}).run(`${name} (untyped parser, disableTypeChecked)`, rule, {
  valid: [
    {
      name: 'skips cleanly without throwing when projectService/project are disabled',
      filename: 'eslint.config.js',
      code: `
        import { useSearch } from '@tanstack/react-router'
        useSearch({ from: '/posts', select: (s) => ({ page: s.page }) })
      `,
    },
  ],
  invalid: [],
})

// 9. Integration test against real workspace @tanstack/react-router declarations
describe('workspace @tanstack/react-router integration', () => {
  const repoRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../../..',
  )
  const pkgRequire = createRequire(import.meta.url)
  const ruleTesterRequire = createRequire(
    pkgRequire.resolve('@typescript-eslint/rule-tester'),
  )
  const tsParser = ruleTesterRequire(
    '@typescript-eslint/parser',
  ) as Linter.Parser

  function createRealRouterFixture(fixtureName: string, code: string) {
    const dir = path.join(tmpRoot, fixtureName)
    fs.mkdirSync(dir, { recursive: true })
    const tsconfig = {
      compilerOptions: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'Bundler',
        jsx: 'react-jsx',
        strict: true,
        noEmit: true,
        skipLibCheck: true,
        paths: {
          '@tanstack/react-router': [
            path.join(repoRoot, 'packages/react-router/src/index.tsx'),
          ],
          '@tanstack/router-core': [
            path.join(repoRoot, 'packages/router-core/src/index.ts'),
          ],
          '@tanstack/router-core/isServer': [
            path.join(repoRoot, 'packages/router-core/src/isServer/client.ts'),
          ],
          '@tanstack/router-core/scroll-restoration-script': [
            path.join(
              repoRoot,
              'packages/router-core/src/scroll-restoration-script/client.ts',
            ),
          ],
          '@tanstack/router-core/scroll-restoration-script/server': [
            path.join(
              repoRoot,
              'packages/router-core/src/scroll-restoration-script/server.ts',
            ),
          ],
          '@tanstack/history': [
            path.join(repoRoot, 'packages/history/src/index.ts'),
          ],
        },
      },
      include: ['*.ts'],
    }
    fs.writeFileSync(
      path.join(dir, 'tsconfig.json'),
      JSON.stringify(tsconfig, null, 2),
    )
    const testFile = path.join(dir, 'test.ts')
    fs.writeFileSync(testFile, code)
    return { dir, testFile, tsconfig }
  }

  function lintWithRealRouter(dir: string, testFile: string, code: string) {
    const linter = new Linter({ configType: 'flat', cwd: dir })
    return linter.verify(
      code,
      [
        {
          files: ['**/*.ts'],
          languageOptions: {
            parser: tsParser,
            parserOptions: {
              projectService: true,
              tsconfigRootDir: dir,
            },
          },
          plugins: {
            '@tanstack/router': plugin as never,
          },
          rules: {
            '@tanstack/router/prefer-structural-sharing': 'warn',
          },
        },
      ],
      testFile,
    )
  }

  function applySuggestions(
    code: string,
    messages: Array<Linter.LintMessage>,
  ): string {
    const edits = messages
      .map((m) => m.suggestions?.[0]?.fix)
      .filter((fix): fix is NonNullable<typeof fix> => Boolean(fix))
      .sort((a, b) => b.range[0] - a.range[0])
    let next = code
    for (const edit of edits) {
      next =
        next.slice(0, edit.range[0]) + edit.text + next.slice(edit.range[1])
    }
    return next
  }

  function checkFileDiagnostics(
    dir: string,
    testFile: string,
    tsconfig: Record<string, unknown>,
    oldProgram?: ts.Program,
  ) {
    const parsed = ts.parseJsonConfigFileContent(tsconfig, ts.sys, dir)
    const program = ts.createProgram({
      rootNames: parsed.fileNames,
      options: parsed.options,
      oldProgram,
    })
    const sourceFile = program.getSourceFile(testFile)
    expect(sourceFile).toBeDefined()
    const diagnostics = ts
      .getPreEmitDiagnostics(program, sourceFile)
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'))
    return { program, diagnostics }
  }

  it('reports eligible hooks and produces zero TypeScript diagnostics after applying suggestions', () => {
    const code = `import {
  createRootRoute,
  createRoute,
  createRouter,
  getRouteApi,
  useLoaderData,
  useLocation,
  useRouterState,
  useSearch,
} from '@tanstack/react-router'

const rootRoute = createRootRoute()
const postsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/posts/$postId',
  validateSearch: (search: Record<string, unknown>) => ({
    page: Number(search.page ?? 1),
    tag: String(search.tag ?? ''),
  }),
  loader: () => ({
    title: 'Hello',
    createdAt: new Date(),
  }),
})
const routeTree = rootRoute.addChildren([postsRoute])
export const router = createRouter({ routeTree })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

export function Component(cond: boolean) {
  // Flagged
  const a = useSearch({
    from: '/posts/$postId',
    select: (s) => ({ page: s.page, tag: s.tag }),
  })
  const b = useRouterState({
    select: (s) => ({ pathname: s.location.pathname }),
  })
  const c = useLocation({
    select: (l) => ({ pathname: l.pathname }),
  })
  const d = getRouteApi('/posts/$postId').useSearch({
    select: (s) => ({ page: s.page }),
  })
  const e = postsRoute.useLoaderData({
    select: (data) => ({ title: data.title }),
  })

  // Not flagged
  const f = useSearch({
    from: '/posts/$postId',
    select: (s) => s.page,
  })
  const g = useLoaderData({
    from: '/posts/$postId',
    select: (data) => ({ createdAt: data.createdAt }),
  })
  const h = useSearch({
    from: '/posts/$postId',
    select: cond ? (s) => ({ page: s.page }) : undefined,
  })
  const i = useSearch({
    from: '/posts/$postId',
    select: (s) => ({ page: s.page }),
    structuralSharing: true,
  })

  return { a, b, c, d, e, f, g, h, i }
}
`
    const { dir, testFile, tsconfig } = createRealRouterFixture(
      'real-router-false',
      code,
    )

    const initialCheck = checkFileDiagnostics(dir, testFile, tsconfig)
    expect(initialCheck.diagnostics).toEqual([])

    const messages = lintWithRealRouter(dir, testFile, code)
    const lines = code.split('\n')
    expect(
      messages.map((m) => ({
        line: lines[m.line - 1]?.trim(),
        messageId: m.messageId,
        suggestions: m.suggestions?.length,
      })),
    ).toEqual([
      {
        line: 'const a = useSearch({',
        messageId: 'preferStructuralSharing',
        suggestions: 1,
      },
      {
        line: 'const b = useRouterState({',
        messageId: 'preferStructuralSharing',
        suggestions: 1,
      },
      {
        line: 'const c = useLocation({',
        messageId: 'preferStructuralSharing',
        suggestions: 1,
      },
      {
        line: "const d = getRouteApi('/posts/$postId').useSearch({",
        messageId: 'preferStructuralSharing',
        suggestions: 1,
      },
      {
        line: 'const e = postsRoute.useLoaderData({',
        messageId: 'preferStructuralSharing',
        suggestions: 1,
      },
    ])

    const patched = applySuggestions(code, messages)
    expect(patched).not.toBe(code)
    fs.writeFileSync(testFile, patched)

    expect(
      checkFileDiagnostics(dir, testFile, tsconfig, initialCheck.program)
        .diagnostics,
    ).toEqual([])
    expect(lintWithRealRouter(dir, testFile, patched)).toEqual([])
  }, 30_000)

  it('respects real createRouter defaultStructuralSharing: true and flags runtime false override', () => {
    const code = `import {
  createRootRoute,
  createRoute,
  createRouter,
  getRouteApi,
  useLocation,
  useRouterState,
  useSearch,
} from '@tanstack/react-router'

const rootRoute = createRootRoute()
const postsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/posts/$postId',
  validateSearch: (search: Record<string, unknown>) => ({
    page: Number(search.page ?? 1),
  }),
})
const routeTree = rootRoute.addChildren([postsRoute])
export const router = createRouter({
  routeTree,
  defaultStructuralSharing: true,
})
export const falseRouter = createRouter({
  routeTree,
  defaultStructuralSharing: false,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

export function Component() {
  const a = useSearch({
    from: '/posts/$postId',
    select: (s) => ({ page: s.page }),
  })
  const b = useRouterState({
    select: (s) => ({ pathname: s.location.pathname }),
  })
  const c = useLocation({
    select: (l) => ({ pathname: l.pathname }),
  })
  const d = getRouteApi('/posts/$postId').useSearch({
    select: (s) => ({ page: s.page }),
  })
  const e = useRouterState({
    router: falseRouter,
    select: (s) => ({ pathname: s.location.pathname }),
  })

  return { a, b, c, d, e }
}
`
    const { dir, testFile, tsconfig } = createRealRouterFixture(
      'real-router-true',
      code,
    )

    const initialCheck = checkFileDiagnostics(dir, testFile, tsconfig)
    expect(initialCheck.diagnostics).toEqual([])

    const messages = lintWithRealRouter(dir, testFile, code)
    const lines = code.split('\n')
    expect(
      messages.map((m) => ({
        line: lines[m.line - 1]?.trim(),
        messageId: m.messageId,
        suggestions: m.suggestions?.length,
      })),
    ).toEqual([
      {
        line: 'const e = useRouterState({',
        messageId: 'preferStructuralSharing',
        suggestions: 1,
      },
    ])

    const patched = applySuggestions(code, messages)
    fs.writeFileSync(testFile, patched)

    expect(
      checkFileDiagnostics(dir, testFile, tsconfig, initialCheck.program)
        .diagnostics,
    ).toEqual([])
    expect(lintWithRealRouter(dir, testFile, patched)).toEqual([])
  }, 30_000)

  it('skips workspace useRouteContext calls when their declarations do not declare structuralSharing', () => {
    const code = `import {
  createRootRoute,
  createRoute,
  createRouter,
  getRouteApi,
  useRouteContext,
} from '@tanstack/react-router'

const rootRoute = createRootRoute({
  beforeLoad: () => ({
    user: { id: '1', name: 'Alice' },
  }),
})
const postsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/posts/$postId',
})
const routeTree = rootRoute.addChildren([postsRoute])
export const router = createRouter({ routeTree })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

export function Component() {
  const a = useRouteContext({
    from: '/posts/$postId',
    select: (c) => ({ id: c.user.id, name: c.user.name }),
  })
  const b = postsRoute.useRouteContext({
    select: (c) => ({ id: c.user.id, name: c.user.name }),
  })
  const c = getRouteApi('/posts/$postId').useRouteContext({
    select: (c) => ({ id: c.user.id, name: c.user.name }),
  })

  return { a, b, c }
}
`
    const { dir, testFile, tsconfig } = createRealRouterFixture(
      'real-router-route-context',
      code,
    )

    const initialCheck = checkFileDiagnostics(dir, testFile, tsconfig)
    expect(initialCheck.diagnostics).toEqual([])
    expect(lintWithRealRouter(dir, testFile, code)).toEqual([])
  }, 30_000)
})
