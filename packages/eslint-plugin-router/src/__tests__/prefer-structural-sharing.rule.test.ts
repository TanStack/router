import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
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

type ResolveSearch<TRouter extends AnyRouter> =
  unknown extends TRouter['routeTree'] ? Record<string, any> : TestSearch

type ResolveParams<TRouter extends AnyRouter> =
  unknown extends TRouter['routeTree'] ? Record<string, any> : TestParams

type ResolveLoaderDeps<TRouter extends AnyRouter> =
  unknown extends TRouter['routeTree'] ? any : TestLoaderDeps

type ResolveLoaderData<TRouter extends AnyRouter> =
  unknown extends TRouter['routeTree'] ? any : TestLoaderData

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
>(opts: {
  from?: TFrom
  strict?: TStrict
  select?: (context: { user: { id: string; name: string } }) => TSelected
}): unknown extends TSelected ? { user: { id: string; name: string } } : TSelected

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
>(opts?: {
  select?: (context: { user: { id: string; name: string } }) => TSelected
}) => unknown extends TSelected ? { user: { id: string; name: string } } : TSelected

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
    },
    include: ['*.js'],
  }),
  'test.js': 'export {}\n',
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
          Route.useSearch()
          Route.useParams()
          Route.useLoaderData()
          Route.useLoaderDeps()
          Route.useMatch()
          api.useSearch()
        `,
      },
      {
        name: 'useRouteContext and Route.useRouteContext do not support structuralSharing',
        filename: path.join(registeredFalseDir, 'test.ts'),
        code: `
          import { createRoute, getRouteApi, useRouteContext } from '@tanstack/react-router'
          const Route = createRoute({ path: '/posts' })
          const api = getRouteApi('/posts')
          useRouteContext({ from: '/posts', select: (c) => ({ name: c.user.name }) })
          Route.useRouteContext({ select: (c) => ({ name: c.user.name }) })
          api.useRouteContext({ select: (c) => ({ name: c.user.name }) })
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
        name: 'useRouterState with explicit router having defaultStructuralSharing: true and explicit TRouter type arg',
        filename: path.join(registeredFalseDir, 'test.ts'),
        code: `
          import { useRouterState, useSearch } from '@tanstack/react-router'
          import { routerWithTrue } from './register'
          useRouterState({
            router: routerWithTrue,
            select: (s) => ({ pathname: s.location.pathname }),
          })
          useSearch<typeof routerWithTrue, '/posts'>({
            from: '/posts',
            select: (s) => ({ page: s.page }),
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
        'getRouteApi().useSearch',
        path.join(registeredFalseDir, 'test.ts'),
        'useSearch',
        `import { getRouteApi } from '@tanstack/react-router'\nconst api = getRouteApi('/posts')\napi.useSearch({ select: (s) => ({ page: s.page }) })`,
        `import { getRouteApi } from '@tanstack/react-router'\nconst api = getRouteApi('/posts')\napi.useSearch({ select: (s) => ({ page: s.page }), structuralSharing: true })`,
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
            useMatches,
            useRouterState,
            useSearch,
          } from '@tanstack/react-router'
          import { router } from './register'

          const Route = createRoute({ path: '/posts' })
          const api = getRouteApi('/posts')
          declare const maybeRouter: typeof router | undefined

          useRouterState({ select: (s) => ({ pathname: s.location.pathname }) })
          useRouterState({ router: maybeRouter, select: (s) => ({ pathname: s.location.pathname }) })
          useMatches({ select: (ms) => ms.map((m) => m.routeId) })
          useLoaderData({ from: '/posts', select: (d) => ({ title: d.title }) })
          useSearch({ from: '/posts', select: (s) => ({ page: s.page }) })
          Route.useSearch({ select: (s) => ({ page: s.page }) })
          api.useSearch({ select: (s) => ({ page: s.page }) })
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
        'flags explicit TRouter type argument with defaultStructuralSharing: false',
        path.join(registeredTrueDir, 'test.ts'),
        'useSearch',
        `import { useSearch } from '@tanstack/react-router'\nimport { routerWithFalse } from './register'\nuseSearch<typeof routerWithFalse, '/posts'>({ from: '/posts', select: (s) => ({ page: s.page }) })`,
        `import { useSearch } from '@tanstack/react-router'\nimport { routerWithFalse } from './register'\nuseSearch<typeof routerWithFalse, '/posts'>({ from: '/posts', select: (s) => ({ page: s.page }), structuralSharing: true })`,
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
      const diagnostics = ts
        .getPreEmitDiagnostics(program)
        .filter((d) => d.file && checkFiles.includes(d.file.fileName))

      expect(
        diagnostics.map((d) => ({
          file: d.file?.fileName,
          code: d.code,
          message: ts.flattenDiagnosticMessageText(d.messageText, '\n'),
        })),
      ).toEqual([])
    }
  })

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
